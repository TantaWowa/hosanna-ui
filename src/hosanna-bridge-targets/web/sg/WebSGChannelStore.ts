/*!
 * ChannelStore command dispatch, incremental deltaOrder updates, partner-order
 * handshake, user-data filtering and requestStatus validation adapted from
 * src/extensions/scenegraph/nodes/ChannelStore.ts and
 * src/core/brsTypes/components/RoChannelStore.ts in
 * https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158
 *
 * MIT License
 *
 * Copyright (c) 2019-2026, Marcelo Lv Cabral
 * Copyright (c) 2018-2021, Sean Barag for original BRS parser/interpreter code
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { IDeviceRegistry } from '@hs-src/hosanna-bridge-core/api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import {
  type IROSGNodeEvent,
  type IRokuChannelStoreRequestStatus,
  type ISGNChannelStore,
  type ISGNChannelStoreChannelCred,
  type ISGNChannelStoreDeviceAttestationToken,
  type ISGNChannelStoreRequest,
  type ISGNChannelStoreRequestPartnerOrder,
  type ISGNChannelStoreRequestedUserDataInfo,
  type ISGNChannelStoreStoreChannelCredDataStatus,
  type ISGNChannelStoreUserData,
  type ISGNContentNode,
  SGNChannelStoreCommands,
  SGNChannelStoreV2Commands,
  SGRequestForInformationContextType,
} from '../../common/sg-api';
import { WebSGContentNode } from './WebSGContentNode';
import { WebSGNode } from './WebSGNode';

const CHANNEL_CRED_MAX_BYTES = 4096;
const SIMULATED_CUSTOMER_ID = '00000000000000000000000000000001';
const SIMULATED_PUCID = '00000000-0000-5000-8000-000000000000';
const SIMULATED_PUBLISHER_DEVICE_ID = 'simulated-device-id';

const SYNTHETIC_USER_DATA: ReadonlyArray<readonly [string, Record<string, string>]> = [
  ['firstname', { firstName: 'Simulated' }],
  ['lastname', { lastName: 'User' }],
  ['email', { email: 'simulated.user@example.invalid' }],
  ['street', { street1: '100 Simulated Way', street2: '' }],
  ['city', { city: 'Offline City' }],
  ['state', { state: 'CA' }],
  ['zip', { zip: '95110' }],
  ['country', { country: 'US' }],
  ['phone', { phone: '0005550100' }],
  ['birth', { birth: '1970-01' }],
  ['gender', { gender: 'Unspecified' }],
];

type DeveloperUtilsLike = Pick<IDeveloperUtils, 'getMockResponse'> & {
  getFlag?: <T>(path: string, defaultValue?: unknown) => T;
};

export type ChannelStoreSimulationOutcome = 'success' | 'cancelled' | 'unavailable' | 'error';

export interface ChannelStoreOfflineResponse {
  outcome?: ChannelStoreSimulationOutcome;
  status?: number;
  statusMessage?: string;
  message?: string;
  items?: Array<Record<string, unknown>>;
  fields?: Record<string, unknown>;
  result?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
  requestId?: number;
  simulated?: boolean;
}

export type ChannelStoreOfflineEntry = ChannelStoreOfflineResponse | ChannelStoreOfflineResponse[];

export interface ChannelStoreOfflineFixtures {
  catalog?: ChannelStoreOfflineEntry;
  storeCatalog?: ChannelStoreOfflineEntry;
  purchases?: ChannelStoreOfflineEntry;
  order?: ChannelStoreOfflineEntry;
  queryPurchaseOptions?: ChannelStoreOfflineEntry;
  userData?: ChannelStoreOfflineEntry;
  userRegionData?: ChannelStoreOfflineEntry;
  channelCred?: ChannelStoreOfflineEntry;
  storeChannelCredData?: ChannelStoreOfflineEntry;
  deviceAttestationToken?: ChannelStoreOfflineEntry;
  requestPartnerOrder?: ChannelStoreOfflineEntry;
  confirmPartnerOrder?: ChannelStoreOfflineEntry;
  rokuCustomerId?: string;
}

export interface ChannelStoreHostServices {
  developerUtils?: DeveloperUtilsLike;
  deviceRegistry?: Pick<IDeviceRegistry, 'read'>;
  readStorePackages?: () => Array<Record<string, unknown>>;
  readPersistentPurchases?: () => Array<Record<string, unknown>>;
  readPackageFile?: (uri: string) => string | undefined;
}

// Detached ChannelStore nodes still belong to the scene/host that created them.
// Track active instances per owner so teardown cancels pending timers cleanly.
const active = new WeakMap<object, Set<WebSGChannelStore>>();

function storesFor(owner: object): Set<WebSGChannelStore> {
  let stores = active.get(owner);
  if (!stores) {
    stores = new Set();
    active.set(owner, stores);
  }
  return stores;
}

export function isChannelStoreTestOutcomeEnabled(
  configured: boolean,
  search: string,
  globalTestMode: unknown,
  isProduction?: boolean,
): boolean {
  if (isProduction === undefined) {
    isProduction = false;
    if (__PROD__) {
      isProduction = true;
    }
  }
  if (isProduction || configured !== true) return false;
  if (globalTestMode === true || globalTestMode === 'true') return true;
  return /(?:^|[?&])hsTestMode=true(?:&|$)/.test(search);
}

function readWebTestLaunchSearch(): string {
  try {
    const globals = globalThis as unknown as Record<string, unknown>;
    const stored = globals.__HS_WEB_LAUNCH_SEARCH;
    if (typeof stored === 'string') return stored;
    const location = globals.location as { search?: unknown } | undefined;
    return typeof location?.search === 'string' ? location.search : '';
  } catch {
    return '';
  }
}

function isSGNodeHandle(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { isSameNode?: unknown; issamenode?: unknown };
  return typeof candidate.isSameNode === 'function' || typeof candidate.issamenode === 'function';
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || isSGNodeHandle(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

function cloneRecord(value: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const entry = value[key];
    if (Array.isArray(entry)) {
      out[key] = entry.map(item => (isPlainRecord(item) ? cloneRecord(item) : item));
    } else if (isPlainRecord(entry)) {
      out[key] = cloneRecord(entry);
    } else {
      out[key] = entry;
    }
  }
  return out;
}

function readRecordString(record: Record<string, unknown> | undefined, key: string): string {
  if (!record) return '';
  const target = key.toLowerCase();
  for (const k of Object.keys(record)) {
    if (k.toLowerCase() === target) {
      const val = record[k];
      if (typeof val === 'string') return val.trim();
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
      return '';
    }
  }
  return '';
}

function readRecordNumber(record: Record<string, unknown> | undefined, key: string): number | undefined {
  if (!record) return undefined;
  const target = key.toLowerCase();
  for (const k of Object.keys(record)) {
    if (k.toLowerCase() === target) {
      const val = record[k];
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'string' && val.trim() !== '') {
        const parsed = Number(val);
        if (Number.isFinite(parsed)) return parsed;
      }
      return undefined;
    }
  }
  return undefined;
}

interface ContentNodeLike {
  getField?: (name: string) => unknown;
  getfield?: (name: string) => unknown;
  setField?: (name: string, value: unknown) => unknown;
  setfield?: (name: string, value: unknown) => unknown;
  getChildCount?: () => number;
  getchildcount?: () => number;
  getChild?: (index: number) => unknown;
  getchild?: (index: number) => unknown;
  createChild?: (type: string) => unknown;
  createchild?: (type: string) => unknown;
  removeChildIndex?: (index: number) => unknown;
  removechildindex?: (index: number) => unknown;
  update?: (fields: Record<string, unknown>, addFields?: boolean) => unknown;
  [key: string]: unknown;
}

function readNodeField(node: unknown, name: string): unknown {
  if (!node || typeof node !== 'object') return undefined;
  const target = node as ContentNodeLike;
  if (typeof target.getField === 'function') {
    const value = target.getField(name);
    if (value !== undefined) return value;
  }
  if (typeof target.getfield === 'function') {
    const value = target.getfield(name);
    if (value !== undefined) return value;
  }
  const lower = name.toLowerCase();
  for (const key of Object.keys(target)) {
    if (key.toLowerCase() === lower) return target[key];
  }
  return target[name] ?? target[lower];
}

function readNodeString(node: unknown, name: string): string {
  const value = readNodeField(node, name);
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function readNodeNumber(node: unknown, name: string): number {
  const value = readNodeField(node, name);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function writeNodeField(node: unknown, name: string, value: unknown): void {
  if (!node || typeof node !== 'object') return;
  const target = node as ContentNodeLike;
  if (typeof target.setfield === 'function') {
    target.setfield(name, value);
    return;
  }
  if (typeof target.setField === 'function') {
    target.setField(name, value);
    return;
  }
  target[name] = value;
}

function getNodeChildCount(node: unknown): number {
  if (!node || typeof node !== 'object') return 0;
  const target = node as ContentNodeLike;
  if (typeof target.getChildCount === 'function') return target.getChildCount();
  if (typeof target.getchildcount === 'function') return target.getchildcount();
  return 0;
}

function getNodeChild(node: unknown, index: number): unknown {
  if (!node || typeof node !== 'object') return undefined;
  const target = node as ContentNodeLike;
  if (typeof target.getChild === 'function') return target.getChild(index);
  if (typeof target.getchild === 'function') return target.getchild(index);
  return undefined;
}

function removeNodeChildAt(node: unknown, index: number): void {
  if (!node || typeof node !== 'object') return;
  const target = node as ContentNodeLike;
  if (typeof target.removeChildIndex === 'function') {
    target.removeChildIndex(index);
    return;
  }
  if (typeof target.removechildindex === 'function') {
    target.removechildindex(index);
  }
}

interface XmlElementNode {
  name: string;
  children: XmlElementNode[];
  text: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function coerceXmlScalar(text: string): string | number {
  const trimmed = decodeXmlEntities(text).trim();
  if (!trimmed) return '';
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
    const asNumber = Number(trimmed);
    if (Number.isFinite(asNumber)) return asNumber;
  }
  return trimmed;
}

/**
 * Minimal linear-time XML parser for synthetic local `pkg:/csfake/*.xml`
 * fixtures. Rejects malformed/unclosed tags loudly so error paths can be tested.
 */
function parseChannelStoreXml(xmlText: string): Record<string, unknown> {
  const cleaned = xmlText.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const stack: XmlElementNode[] = [];
  let root: XmlElementNode | undefined;
  let pos = 0;
  const len = cleaned.length;

  while (pos < len) {
    const lt = cleaned.indexOf('<', pos);
    if (lt < 0) {
      const tail = cleaned.slice(pos);
      if (stack.length > 0) stack[stack.length - 1].text += tail;
      else if (tail.trim()) throw new Error('Unexpected trailing text in ChannelStore XML');
      break;
    }
    if (lt > pos) {
      const text = cleaned.slice(pos, lt);
      if (stack.length > 0) stack[stack.length - 1].text += text;
      else if (text.trim()) throw new Error('Unexpected text outside root element');
    }
    const gt = cleaned.indexOf('>', lt + 1);
    if (gt < 0) throw new Error('Unterminated XML tag');
    const rawTag = cleaned.slice(lt + 1, gt).trim();
    if (!rawTag) throw new Error('Empty XML tag');

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim();
      const top = stack.pop();
      if (!top || top.name !== closeName) {
        throw new Error(`Mismatched closing tag </${closeName}>`);
      }
    } else {
      const selfClosing = rawTag.endsWith('/');
      const body = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
      const space = body.search(/\s/);
      const tagName = space >= 0 ? body.slice(0, space) : body;
      if (!/^[A-Za-z_][\w:.-]*$/.test(tagName)) {
        throw new Error(`Invalid XML tag name <${tagName}>`);
      }
      const element: XmlElementNode = { name: tagName, children: [], text: '' };
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(element);
      } else {
        if (root) throw new Error('Multiple root XML elements');
        root = element;
      }
      if (!selfClosing) {
        stack.push(element);
      }
    }
    pos = gt + 1;
  }

  if (stack.length > 0 || !root) {
    throw new Error('Incomplete ChannelStore XML document');
  }

  const toValue = (el: XmlElementNode): unknown => {
    if (el.children.length === 0) return coerceXmlScalar(el.text);
    const out: Record<string, unknown> = {};
    for (const child of el.children) {
      const value = toValue(child);
      if (out[child.name] === undefined) {
        out[child.name] = value;
      } else if (Array.isArray(out[child.name])) {
        (out[child.name] as unknown[]).push(value);
      } else {
        out[child.name] = [out[child.name], value];
      }
    }
    return out;
  };

  return { [root.name]: toValue(root) };
}

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function isProductRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Shared offline ChannelStore SceneGraph node for both direct JavaScript and
 * compiled BrightScript browser previews.
 *
 * Ultra 4850X (Roku OS 16.0.4, 1920x1080) exposes 34 fields total:
 * 4 inherited Node fields (`change`, `focusable`, `focusedChild`, `id`) plus
 * the 30 fields declared below, parentSubtype `SceneGraph::Node`, `focusable = false`.
 *
 * Strictly offline: synthetic local fixtures only. Never performs live store
 * transactions, network requests, credential access, or hardware store commands.
 */
export class WebSGChannelStore extends WebSGNode implements ISGNChannelStore {
  static resolveHostServices?: () => ChannelStoreHostServices;

  override focusable = false;

  // 30 ChannelStore fields matching Ultra 4850X OS 16.0.4 field inventory
  @sgField appContext = '';
  @sgField appContextEx: ISGNContentNode | undefined = undefined;
  @sgField appLogEvent = 0;
  @sgField catalog: ISGNContentNode | undefined = undefined;
  @sgField channelCred: ISGNChannelStoreChannelCred | undefined = undefined;
  @sgField channelCredData = '';
  @sgField command: SGNChannelStoreCommands | '' = '';
  @sgField confirmPartnerOrder: ISGNContentNode | undefined = undefined;
  @sgField confirmPartnerOrderStatus: ISGNContentNode | undefined = undefined;
  @sgField deltaOrder: object = undefined as unknown as object;
  @sgField deviceAttestationToken: ISGNChannelStoreDeviceAttestationToken | undefined = undefined;
  @sgField fakeServer = false;
  @sgField methodOfPaymentStatus: ISGNContentNode | undefined = undefined;
  @sgField nonce = '';
  @sgField order: ISGNContentNode | undefined = undefined;
  @sgField orderStatus: ISGNContentNode | undefined = undefined;
  @sgField purchases: ISGNContentNode | undefined = undefined;
  @sgField request: ISGNChannelStoreRequest | undefined = undefined;
  @sgField requestedUserData = 'all';
  @sgField requestedUserDataInfo: ISGNChannelStoreRequestedUserDataInfo | undefined = undefined;
  @sgField requestPartnerOrder: ISGNChannelStoreRequestPartnerOrder | undefined = undefined;
  @sgField requestPartnerOrderStatus: ISGNContentNode | undefined = undefined;
  @sgField requestStatus: IRokuChannelStoreRequestStatus | undefined = undefined;
  @sgField storeCatalog: ISGNContentNode | undefined = undefined;
  @sgField storeChannelCredDataStatus: ISGNChannelStoreStoreChannelCredDataStatus | undefined = undefined;
  @sgField upgrade: ISGNContentNode | undefined = undefined;
  @sgField userData: ISGNChannelStoreUserData | undefined = undefined;
  @sgField userPaymentConsent: ISGNContentNode | undefined = undefined;
  @sgField userRegionData: ISGNContentNode | undefined = undefined;
  @sgField validatePinStatus: ISGNContentNode | undefined = undefined;

  // Optional host-supplied hooks (wired by JS WebFactoryFunctions or BRS preview binding)
  developerUtils?: DeveloperUtilsLike;
  deviceRegistry?: Pick<IDeviceRegistry, 'read'>;
  readPackageFile?: (uri: string) => string | undefined;
  createContentNode?: () => ISGNContentNode;
  interactiveConfirm = true;
  responseDelayMs = 100;

  private readonly owner: object | undefined;
  private readonly ownerStores: Set<WebSGChannelStore> | undefined;
  private readonly pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private nextRequestId = 0;
  private partnerOrderSeq = 0;
  private activePartnerOrderId = '';
  private activePartnerPurchaseId = '';
  private storedChannelCredData = '';
  private offlineFixtures?: ChannelStoreOfflineFixtures;
  private packageFixturesLoaded = false;
  private readonly fixtureCursors = new Map<string, number>();

  override get _subType(): string {
    return 'ChannelStore';
  }

  constructor() {
    super();
    this.owner = this.resolveOwner();
    if (this.owner) {
      this.ownerStores = storesFor(this.owner);
      this.ownerStores.add(this);
    }
    this.observeFieldScoped('deltaOrder', this.onDeltaOrder.bind(this));
    this.observeFieldScoped('command', this.onCommand.bind(this));
    this.observeFieldScoped('request', this.onRequest.bind(this));
  }

  setOfflineFixtures(fixtures: ChannelStoreOfflineFixtures | undefined): void {
    this.offlineFixtures = fixtures;
    this.packageFixturesLoaded = fixtures !== undefined;
    this.fixtureCursors.clear();
  }

  private resolveOwner(): object | undefined {
    const scene = this.getScene();
    if (scene) return scene;
    try {
      if (typeof GetGlobalAA === 'function') {
        const globalAA = GetGlobalAA();
        if (globalAA && typeof globalAA === 'object') return globalAA;
      }
    } catch {
      // Standalone unit test without initialized global AA.
    }
    return undefined;
  }

  private isAlive(): boolean {
    if (this.disposed) return false;
    if (this.owner && active.get(this.owner) !== this.ownerStores) return false;
    return true;
  }

  private getHostServices(): ChannelStoreHostServices {
    return WebSGChannelStore.resolveHostServices?.() ?? {};
  }

  private getDeveloperUtils(): DeveloperUtilsLike | undefined {
    return this.developerUtils ?? this.getHostServices().developerUtils;
  }

  private getDeviceRegistry(): Pick<IDeviceRegistry, 'read'> | undefined {
    return this.deviceRegistry ?? this.getHostServices().deviceRegistry;
  }

  private readPackageText(uri: string): string | undefined {
    const reader = this.readPackageFile ?? this.getHostServices().readPackageFile;
    return reader?.(uri);
  }

  private getFixtures(): ChannelStoreOfflineFixtures | undefined {
    if (this.offlineFixtures) return this.offlineFixtures;
    if (this.packageFixturesLoaded) return undefined;
    this.packageFixturesLoaded = true;
    const raw = this.readPackageText('pkg:/csfake/fixtures.json');
    if (!raw) return undefined;
    try {
      const parsed = JSON.parse(raw);
      if (isPlainRecord(parsed)) {
        this.offlineFixtures = parsed as unknown as ChannelStoreOfflineFixtures;
      }
    } catch {
      this.offlineFixtures = {
        catalog: { outcome: 'error', status: -1, statusMessage: 'Simulated offline ChannelStore fixture parse error' },
      };
    }
    return this.offlineFixtures;
  }

  private consumeFixture(key: keyof Omit<ChannelStoreOfflineFixtures, 'rokuCustomerId'>): ChannelStoreOfflineResponse | undefined {
    const fixtures = this.getFixtures();
    const entry = fixtures?.[key];
    if (!entry) return undefined;
    if (!Array.isArray(entry)) return entry;
    if (entry.length === 0) return undefined;
    const cursor = this.fixtureCursors.get(key) ?? 0;
    const selected = entry[Math.min(cursor, entry.length - 1)];
    this.fixtureCursors.set(key, cursor + 1);
    return selected;
  }

  private schedulePublish(apply: () => void): void {
    if (!this.isAlive()) return;
    const delay = Math.max(0, this.responseDelayMs);
    const timer = setTimeout(() => {
      this.pendingTimers.delete(timer);
      if (!this.isAlive()) return;
      apply();
    }, delay);
    this.pendingTimers.add(timer);
  }

  private onDeltaOrder(event: IROSGNodeEvent<unknown>): void {
    if (!this.isAlive()) return;
    const delta = event.getData();
    if (!delta || typeof delta !== 'object' || Array.isArray(delta)) return;
    const record = delta as Record<string, unknown>;
    const code = readRecordString(record, 'code') || readRecordString(record, 'delta');
    const qtyDelta = readRecordNumber(record, 'qty');
    if (!code || qtyDelta === undefined) return;
    this.applyDeltaToOrder(code, qtyDelta);
  }

  private applyDeltaToOrder(code: string, qtyDelta: number): void {
    const existingOrder = this.order;
    const orderNode = existingOrder ?? this.createEmptyContentNode();
    const childCount = getNodeChildCount(orderNode);
    let existingIndex = -1;
    let existingChild: unknown;
    for (let i = 0; i < childCount; i++) {
      const child = getNodeChild(orderNode, i);
      if (readNodeString(child, 'code') === code) {
        existingIndex = i;
        existingChild = child;
        break;
      }
    }

    if (existingChild) {
      const nextQty = readNodeNumber(existingChild, 'qty') + qtyDelta;
      if (nextQty <= 0) {
        removeNodeChildAt(orderNode, existingIndex);
      } else {
        writeNodeField(existingChild, 'qty', nextQty);
      }
    } else if (qtyDelta > 0) {
      this.addChildToContentNode(orderNode, [{ code, qty: qtyDelta }]);
    }

    if (existingOrder !== orderNode) {
      this.order = orderNode;
    } else {
      this.nodeFieldObserverManager.notifyChange('order', orderNode);
    }
  }

  private extractOrderItems(): Array<{ code: string; qty: number }> {
    const orderNode = this.order;
    if (!orderNode) return [];
    const items: Array<{ code: string; qty: number }> = [];
    const count = getNodeChildCount(orderNode);
    for (let i = 0; i < count; i++) {
      const child = getNodeChild(orderNode, i);
      const code = readNodeString(child, 'code');
      if (code) {
        items.push({ code, qty: Math.max(1, Math.floor(readNodeNumber(child, 'qty') || 1)) });
      }
    }
    if (items.length === 0) {
      const topCode = readNodeString(orderNode, 'code');
      if (topCode) {
        items.push({ code: topCode, qty: Math.max(1, Math.floor(readNodeNumber(orderNode, 'qty') || 1)) });
      }
    }
    return items;
  }

  onCommand(event: IROSGNodeEvent<SGNChannelStoreCommands | string>): void {
    if (!this.isAlive()) return;
    const raw = event.getData();
    if (typeof raw !== 'string' || raw.trim() === '') return;
    const normalized = raw.trim().toLowerCase();

    switch (normalized) {
      case 'getcatalog':
        this.handleCatalogCommand('catalog', 'GetCatalog');
        break;
      case 'getstorecatalog':
        this.handleCatalogCommand('storeCatalog', 'GetStoreCatalog');
        break;
      case 'getpurchases':
      case 'getallpurchases':
        this.handlePurchasesCommand();
        break;
      case 'doorder':
        this.handleDoOrder();
        break;
      case 'getuserdata':
        this.handleGetUserData();
        break;
      case 'getuserregiondata':
        this.handleGetUserRegionData();
        break;
      case 'getchannelcred':
        this.handleGetChannelCred();
        break;
      case 'storechannelcreddata':
        this.handleStoreChannelCredData();
        break;
      case 'getdeviceattestationtoken':
        this.handleGetDeviceAttestationToken();
        break;
      case 'requestpartnerorder':
        this.handleRequestPartnerOrder();
        break;
      case 'confirmpartnerorder':
        this.handleConfirmPartnerOrder();
        break;
      default:
        console.warn(`[ChannelStore] Unhandled offline command: ${raw}`);
        break;
    }
  }

  onRequest(event: IROSGNodeEvent<ISGNChannelStoreRequest>): void {
    if (!this.isAlive()) return;
    const request = event.getData();
    if (!request || typeof request !== 'object') {
      this.publishInvalidRequest('', {});
      return;
    }
    const rawCommand = (request as { command?: unknown }).command;
    const rawContext = (request as { context?: unknown }).context;
    const command = typeof rawCommand === 'string' ? rawCommand : '';
    const context = typeof rawCommand === 'string' && isPlainRecord(rawContext) ? cloneRecord(rawContext) : {};

    switch (command) {
      case SGNChannelStoreV2Commands.DoOrderV2:
        this.handleDoOrderV2(request, context);
        break;
      case SGNChannelStoreV2Commands.GetCatalogV2:
        this.handleV2CatalogOrPurchases(SGNChannelStoreV2Commands.GetCatalogV2, 'catalog', context);
        break;
      case SGNChannelStoreV2Commands.QueryPurchaseOptions:
        this.handleV2CatalogOrPurchases(SGNChannelStoreV2Commands.QueryPurchaseOptions, 'queryPurchaseOptions', context);
        break;
      case SGNChannelStoreV2Commands.GetPurchasesV2:
        this.handleV2CatalogOrPurchases(SGNChannelStoreV2Commands.GetPurchasesV2, 'purchases', context);
        break;
      case 'GetRokuCustomerId':
        this.handleGetRokuCustomerId(context);
        break;
      default:
        this.publishInvalidRequest(command, context);
        break;
    }
  }

  private publishInvalidRequest(command: string, context: Record<string, unknown>): void {
    const requestId = this.nextRequestId++;
    const status: IRokuChannelStoreRequestStatus & { simulated: boolean } = {
      command: command as SGNChannelStoreV2Commands | '',
      status: -4,
      statusMessage: 'Invalid request',
      context,
      result: {} as IRokuChannelStoreRequestStatus['result'],
      requestId,
      simulated: true,
    };
    this.schedulePublish(() => {
      this.requestStatus = status;
    });
  }

  private handleGetRokuCustomerId(context: Record<string, unknown>): void {
    const requestId = this.nextRequestId++;
    const customerId = this.getFixtures()?.rokuCustomerId ?? SIMULATED_CUSTOMER_ID;
    const status: IRokuChannelStoreRequestStatus & { simulated: boolean } = {
      command: 'GetRokuCustomerId' as SGNChannelStoreV2Commands,
      status: 1,
      statusMessage: 'Success',
      context,
      result: { rokuCustomerId: customerId } as unknown as IRokuChannelStoreRequestStatus['result'],
      requestId,
      simulated: true,
    };
    this.schedulePublish(() => {
      this.requestStatus = status;
    });
  }

  private readXmlProducts(xmlName: string): { items?: Array<Record<string, unknown>>; status?: number; message?: string; error?: string } {
    const xmlText = this.readPackageText(`pkg:/csfake/${xmlName}.xml`);
    if (xmlText === undefined) return {};
    try {
      const parsed = parseChannelStoreXml(xmlText);
      const result = isPlainRecord(parsed.result) ? parsed.result : undefined;
      const productsWrap = result && isPlainRecord(result.products) ? result.products : undefined;
      const products = asArray(productsWrap?.product).filter(isProductRecord);
      const status = readRecordNumber(result, 'status');
      const message = readRecordString(result, 'statusMessage') || readRecordString(result, 'message') || undefined;
      return { items: products, status, message };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Malformed XML fixture' };
    }
  }

  private readXmlOrder(xmlName: string): {
    id?: string;
    items?: Array<Record<string, unknown>>;
    status?: number;
    message?: string;
    error?: string;
  } {
    const xmlText = this.readPackageText(`pkg:/csfake/${xmlName}.xml`);
    if (xmlText === undefined) return {};
    try {
      const parsed = parseChannelStoreXml(xmlText);
      const result = isPlainRecord(parsed.result) ? parsed.result : undefined;
      const orderWrap = result && isPlainRecord(result.order) ? result.order : undefined;
      const items = asArray(orderWrap?.item).filter(isProductRecord);
      const id = readRecordString(result, 'id') || undefined;
      const status = readRecordNumber(result, 'status');
      const message = readRecordString(result, 'statusMessage') || readRecordString(result, 'message') || undefined;
      return { id, items, status, message };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Malformed XML fixture' };
    }
  }

  private buildStatusNode(
    status: number,
    statusMessage: string,
    message: string,
    items?: Array<Record<string, unknown>>,
    extraFields?: Record<string, unknown>,
  ): ISGNContentNode {
    const node = this.getContentNodeWithFields({
      status,
      statusMessage,
      message,
      simulated: true,
      ...extraFields,
    });
    if (items && items.length > 0) {
      this.addChildToContentNode(node, items);
    }
    return node;
  }

  private buildFixtureNode(
    fixture: ChannelStoreOfflineResponse,
    defaultSuccessMessage: string,
  ): ISGNContentNode {
    const outcome = fixture.outcome ?? 'success';
    if (outcome === 'cancelled') {
      return this.buildStatusNode(
        fixture.status ?? 2,
        fixture.statusMessage ?? 'Simulated purchase cancelled (Interrupted)',
        fixture.message ?? 'Interrupted',
        undefined,
        { flag: false, ...fixture.fields },
      );
    }
    if (outcome === 'unavailable') {
      return this.buildStatusNode(
        fixture.status ?? -1,
        fixture.statusMessage ?? 'Simulated offline ChannelStore unavailable',
        fixture.message ?? 'Unavailable',
        undefined,
        fixture.fields,
      );
    }
    if (outcome === 'error') {
      return this.buildStatusNode(
        fixture.status ?? -1,
        fixture.statusMessage ?? 'Simulated offline ChannelStore error',
        fixture.message ?? 'Error',
        undefined,
        fixture.fields,
      );
    }
    return this.buildStatusNode(
      fixture.status ?? 1,
      fixture.statusMessage ?? defaultSuccessMessage,
      fixture.message ?? 'Items Received',
      fixture.items,
      fixture.fields,
    );
  }

  private handleCatalogCommand(targetField: 'catalog' | 'storeCatalog', mockKey: 'GetCatalog' | 'GetStoreCatalog'): void {
    const fixture = this.consumeFixture(targetField === 'storeCatalog' ? 'storeCatalog' : 'catalog')
      ?? (targetField === 'storeCatalog' ? this.consumeFixture('catalog') : undefined);
    if (fixture) {
      const node = this.buildFixtureNode(fixture, 'Simulated offline catalog received');
      this.schedulePublish(() => {
        this[targetField] = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mockResponse = devUtils?.getMockResponse<Record<string, unknown>>(`channelStore.mockResponses.${mockKey}`);
    if (mockResponse) {
      const node = this.getContentNodeWithFields({ simulated: true, ...mockResponse });
      const children = targetField === 'storeCatalog'
        ? (Array.isArray(mockResponse.items) ? mockResponse.items : [])
        : (mockResponse.item_1 ? [mockResponse.item_1] : []);
      this.addChildToContentNode(node, children as Array<Record<string, unknown>>);
      this.schedulePublish(() => {
        this[targetField] = node;
      });
      return;
    }

    if (this.fakeServer) {
      const xml = this.readXmlProducts(mockKey);
      const fallbackXml = xml.items === undefined && !xml.error && mockKey === 'GetStoreCatalog'
        ? this.readXmlProducts('GetCatalog')
        : xml;
      if (fallbackXml.error) {
        const node = this.buildStatusNode(-1, `Simulated offline catalog error: ${fallbackXml.error}`, 'Fixture Error');
        this.schedulePublish(() => {
          this[targetField] = node;
        });
        return;
      }
      if (fallbackXml.items !== undefined) {
        const status = fallbackXml.status ?? 1;
        const message = fallbackXml.message ?? (status === 1 ? 'Items Received' : 'Simulated offline catalog error');
        const statusMessage = status === 1
          ? (fallbackXml.message ?? 'Simulated offline catalog received')
          : (fallbackXml.message ?? 'Simulated offline catalog error');
        const node = this.buildStatusNode(status, statusMessage, message, fallbackXml.items);
        this.schedulePublish(() => {
          this[targetField] = node;
        });
        return;
      }
    }

    const hostPackages = this.getHostServices().readStorePackages?.() ?? [];
    if (hostPackages.length > 0) {
      const mapped = hostPackages.map(item => ({
        code: item.productId,
        name: item.title,
        description: item.description,
        cost: item.emulatorPrice,
        productType: item.purchaseType,
      }));
      const node = this.buildStatusNode(1, 'Simulated offline catalog received', 'Items Received', mapped);
      this.schedulePublish(() => {
        this[targetField] = node;
      });
      return;
    }

    const unavailable = this.buildStatusNode(
      -4,
      'Simulated offline ChannelStore unavailable',
      'Empty List',
    );
    this.schedulePublish(() => {
      this[targetField] = unavailable;
    });
  }

  private handlePurchasesCommand(): void {
    const fixture = this.consumeFixture('purchases');
    if (fixture) {
      const node = this.buildFixtureNode(fixture, 'Simulated offline purchases received');
      this.schedulePublish(() => {
        this.purchases = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mockResponse = devUtils?.getMockResponse<Record<string, unknown>>('channelStore.mockResponses.GetAllPurchases');
    if (mockResponse) {
      const node = this.getContentNodeWithFields({ simulated: true, ...mockResponse });
      if (mockResponse.item_1) {
        this.addChildToContentNode(node, [mockResponse.item_1 as Record<string, unknown>]);
      }
      this.schedulePublish(() => {
        this.purchases = node;
      });
      return;
    }

    if (this.fakeServer) {
      const xml = this.readXmlProducts('GetPurchases');
      if (xml.error) {
        const node = this.buildStatusNode(-1, `Simulated offline purchases error: ${xml.error}`, 'Fixture Error');
        this.schedulePublish(() => {
          this.purchases = node;
        });
        return;
      }
      if (xml.items !== undefined) {
        const status = xml.status ?? 1;
        const node = this.buildStatusNode(
          status,
          xml.message ?? (status === 1 ? 'Simulated offline purchases received' : 'Simulated offline purchases error'),
          xml.message ?? (status === 1 ? 'Items Received' : 'Error'),
          xml.items,
        );
        this.schedulePublish(() => {
          this.purchases = node;
        });
        return;
      }
    }

    const persisted = this.getHostServices().readPersistentPurchases?.() ?? [];
    if (persisted.length > 0) {
      const node = this.buildStatusNode(1, 'Simulated offline purchases received', 'Items Received', persisted);
      this.schedulePublish(() => {
        this.purchases = node;
      });
      return;
    }

    const unavailable = this.buildStatusNode(
      -4,
      'Simulated offline ChannelStore unavailable',
      'Empty List',
    );
    this.schedulePublish(() => {
      this.purchases = unavailable;
    });
  }

  private handleDoOrder(): void {
    const orderItems = this.extractOrderItems();
    const fixture = this.consumeFixture('order');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      if (outcome === 'success' && orderItems.length === 0 && !fixture.items) {
        const invalid = this.buildStatusNode(-3, 'Simulated invalid order: empty cart', 'Invalid Order', undefined, { flag: false });
        this.schedulePublish(() => {
          this.orderStatus = invalid;
        });
        return;
      }
      const items = outcome === 'success'
        ? (fixture.items ?? orderItems.map((item, idx) => ({
            code: item.code,
            qty: item.qty,
            purchaseId: `sim-order-${idx + 1}`,
          })))
        : undefined;
      const node = this.buildFixtureNode(
        {
          ...fixture,
          items,
          message: fixture.message ?? (outcome === 'success' ? 'Order Succeeded' : undefined),
        },
        'Simulated offline order succeeded',
      );
      this.schedulePublish(() => {
        this.orderStatus = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mock = devUtils?.getMockResponse<{
      success?: Record<string, unknown> & { item_1?: Record<string, unknown> };
      cancelled?: Record<string, unknown>;
      failed?: Record<string, unknown>;
    }>('channelStore.mockResponses.DoOrder');

    if (mock || devUtils) {
      const outcome = this.resolveMockPurchaseOutcome();
      if (outcome !== 'success') {
        const payload = outcome === 'cancelled'
          ? mock?.cancelled ?? mock?.failed ?? { flag: false, status: 2, statusMessage: 'Interrupted', simulated: true }
          : mock?.failed ?? { flag: false, status: -1, statusMessage: 'Failed', simulated: true };
        const orderStatus = this.getContentNodeWithFields({ simulated: true, ...payload });
        this.schedulePublish(() => {
          this.orderStatus = orderStatus;
        });
        return;
      }
      if (mock?.success) {
        const orderStatus = this.getContentNodeWithFields({ simulated: true, ...mock.success });
        if (mock.success.item_1) {
          this.addChildToContentNode(orderStatus, [mock.success.item_1]);
        }
        this.schedulePublish(() => {
          this.orderStatus = orderStatus;
        });
        return;
      }
    }

    if (!this.fakeServer) {
      const unavailable = this.buildStatusNode(
        -1,
        'Simulated offline ChannelStore unavailable (fakeServer is false)',
        'Unavailable',
        undefined,
        { flag: false },
      );
      this.schedulePublish(() => {
        this.orderStatus = unavailable;
      });
      return;
    }

    if (orderItems.length === 0) {
      const invalid = this.buildStatusNode(-3, 'Simulated invalid order: empty cart', 'Invalid Order', undefined, { flag: false });
      this.schedulePublish(() => {
        this.orderStatus = invalid;
      });
      return;
    }

    const catalogXml = this.readXmlProducts('GetCatalog');
    if (catalogXml.error) {
      const err = this.buildStatusNode(-1, `Simulated offline order error: ${catalogXml.error}`, 'Fixture Error', undefined, { flag: false });
      this.schedulePublish(() => {
        this.orderStatus = err;
      });
      return;
    }
    if (catalogXml.items && catalogXml.items.length > 0) {
      const validCodes = new Set(catalogXml.items.map(item => readRecordString(item, 'code')).filter(Boolean));
      for (const item of orderItems) {
        if (!validCodes.has(item.code)) {
          const invalid = this.buildStatusNode(-3, `Simulated invalid product order: ${item.code}`, 'Invalid Product Order', undefined, { flag: false });
          this.schedulePublish(() => {
            this.orderStatus = invalid;
          });
          return;
        }
      }
    }

    const placeXml = this.readXmlOrder('PlaceOrder');
    if (placeXml.error) {
      const err = this.buildStatusNode(-1, `Simulated offline order error: ${placeXml.error}`, 'Fixture Error', undefined, { flag: false });
      this.schedulePublish(() => {
        this.orderStatus = err;
      });
      return;
    }
    if (placeXml.status !== undefined && placeXml.status !== 1) {
      const msg = placeXml.message ?? (placeXml.status === 2 ? 'Simulated purchase cancelled (Interrupted)' : 'Simulated offline order error');
      const node = this.buildStatusNode(
        placeXml.status,
        msg,
        placeXml.status === 2 ? 'Interrupted' : 'Order Error',
        undefined,
        { flag: false },
      );
      this.schedulePublish(() => {
        this.orderStatus = node;
      });
      return;
    }

    const checkXml = this.readXmlOrder('CheckOrder');
    if (checkXml.error) {
      const err = this.buildStatusNode(-1, `Simulated offline order error: ${checkXml.error}`, 'Fixture Error', undefined, { flag: false });
      this.schedulePublish(() => {
        this.orderStatus = err;
      });
      return;
    }
    if (placeXml.id && checkXml.id && placeXml.id !== checkXml.id) {
      const mismatch = this.buildStatusNode(-3, 'Simulated order mismatch', 'Order Mismatch', undefined, { flag: false });
      this.schedulePublish(() => {
        this.orderStatus = mismatch;
      });
      return;
    }

    const purchasedItems = placeXml.items && placeXml.items.length > 0
      ? placeXml.items
      : orderItems.map((item, idx) => ({
          code: item.code,
          qty: item.qty,
          purchaseId: `sim-order-${idx + 1}`,
        }));
    const success = this.buildStatusNode(1, 'Simulated offline order succeeded', 'Order Succeeded', purchasedItems, { flag: true });
    this.schedulePublish(() => {
      this.orderStatus = success;
    });
  }

  private handleDoOrderV2(request: ISGNChannelStoreRequest, context: Record<string, unknown>): void {
    const fixture = this.consumeFixture('order');
    if (fixture) {
      const response = this.buildV2FixtureStatus(SGNChannelStoreV2Commands.DoOrderV2, fixture, context);
      this.schedulePublish(() => {
        this.requestStatus = response;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    if (devUtils) {
      const outcome = this.resolveMockPurchaseOutcome();
      if (outcome === 'cancelled') {
        const interrupted = this.createInterruptedDoOrderV2Status(request);
        this.schedulePublish(() => {
          this.requestStatus = interrupted;
        });
        return;
      }

      const mock = devUtils.getMockResponse<{
        success?: { requestStatus: IRokuChannelStoreRequestStatus };
        failed?: { requestStatus: IRokuChannelStoreRequestStatus };
      }>('channelStore.mockResponses.DoOrderV2');
      const baseResponse = (outcome === 'failed'
        ? mock?.failed?.requestStatus
        : mock?.success?.requestStatus)
        ?? (outcome === 'failed'
          ? this.createFailedDoOrderV2Status(request)
          : this.createEmptyRequestStatus(SGNChannelStoreV2Commands.DoOrderV2));

      this.schedulePublish(() => {
        const response = { ...baseResponse };
        if (request.context) {
          response.context = cloneRecord(request.context);
        }
        this.requestStatus = response;
      });
      return;
    }

    if (!this.fakeServer) {
      const unavailable = this.buildV2FixtureStatus(
        SGNChannelStoreV2Commands.DoOrderV2,
        { outcome: 'unavailable' },
        context,
      );
      this.schedulePublish(() => {
        this.requestStatus = unavailable;
      });
      return;
    }

    const placeXml = this.readXmlOrder('PlaceOrder');
    if (placeXml.error) {
      const err = this.buildV2FixtureStatus(
        SGNChannelStoreV2Commands.DoOrderV2,
        { outcome: 'error', status: -1, statusMessage: `Simulated offline order error: ${placeXml.error}` },
        context,
      );
      this.schedulePublish(() => {
        this.requestStatus = err;
      });
      return;
    }
    if (placeXml.status === 2) {
      const cancelled = this.buildV2FixtureStatus(
        SGNChannelStoreV2Commands.DoOrderV2,
        { outcome: 'cancelled', status: 2, statusMessage: placeXml.message ?? 'Interrupted' },
        context,
      );
      this.schedulePublish(() => {
        this.requestStatus = cancelled;
      });
      return;
    }
    if (placeXml.status !== undefined && placeXml.status !== 1) {
      const err = this.buildV2FixtureStatus(
        SGNChannelStoreV2Commands.DoOrderV2,
        { outcome: 'error', status: placeXml.status, statusMessage: placeXml.message ?? 'Simulated offline order error' },
        context,
      );
      this.schedulePublish(() => {
        this.requestStatus = err;
      });
      return;
    }

    const params = isPlainRecord(request.params) ? request.params : {};
    const sku = readRecordString(params, 'sku') || readRecordString(params, 'code');
    const purchases = placeXml.items && placeXml.items.length > 0
      ? placeXml.items
      : sku
        ? [{ sku, qty: 1, purchaseId: `sim-v2-${this.nextRequestId + 1}`, purchaseStatus: 'Simulated' }]
        : [];
    const ok = this.buildV2FixtureStatus(
      SGNChannelStoreV2Commands.DoOrderV2,
      { outcome: 'success', status: 1, statusMessage: 'Simulated offline order succeeded', result: { purchases } },
      context,
    );
    this.schedulePublish(() => {
      this.requestStatus = ok;
    });
  }

  private handleV2CatalogOrPurchases(
    command: SGNChannelStoreV2Commands.GetCatalogV2 | SGNChannelStoreV2Commands.QueryPurchaseOptions | SGNChannelStoreV2Commands.GetPurchasesV2,
    fixtureKey: 'catalog' | 'queryPurchaseOptions' | 'purchases',
    context: Record<string, unknown>,
  ): void {
    const fixture = this.consumeFixture(fixtureKey);
    if (fixture) {
      const response = this.buildV2FixtureStatus(command, fixture, context);
      this.schedulePublish(() => {
        this.requestStatus = response;
      });
      return;
    }

    const mockKeyMap = {
      [SGNChannelStoreV2Commands.GetCatalogV2]: 'GetCatalogV2',
      [SGNChannelStoreV2Commands.QueryPurchaseOptions]: 'QueryPurchaseOptions',
      [SGNChannelStoreV2Commands.GetPurchasesV2]: 'GetPurchasesV2',
    } as const;
    const devUtils = this.getDeveloperUtils();
    if (devUtils) {
      const mockResponse = devUtils.getMockResponse<{
        success?: { requestStatus: IRokuChannelStoreRequestStatus };
      }>(`channelStore.mockResponses.${mockKeyMap[command]}`)?.success?.requestStatus
        ?? this.createEmptyRequestStatus(command);

      this.schedulePublish(() => {
        const response = { ...mockResponse };
        if (Object.keys(context).length > 0) {
          response.context = context;
        }
        this.requestStatus = response;
      });
      return;
    }

    if (this.fakeServer) {
      const xmlName = fixtureKey === 'purchases' ? 'GetPurchases' : 'GetCatalog';
      const xml = this.readXmlProducts(xmlName);
      if (xml.error) {
        const err = this.buildV2FixtureStatus(
          command,
          { outcome: 'error', status: -1, statusMessage: `Simulated offline fixture error: ${xml.error}` },
          context,
        );
        this.schedulePublish(() => {
          this.requestStatus = err;
        });
        return;
      }
      if (xml.items !== undefined) {
        const ok = this.buildV2FixtureStatus(
          command,
          {
            outcome: xml.status !== undefined && xml.status !== 1 ? 'error' : 'success',
            status: xml.status ?? 1,
            statusMessage: xml.message ?? 'Simulated offline response received',
            result: fixtureKey === 'purchases' ? { purchases: xml.items } : { products: xml.items },
          },
          context,
        );
        this.schedulePublish(() => {
          this.requestStatus = ok;
        });
        return;
      }
    }

    const unavailable = this.buildV2FixtureStatus(command, { outcome: 'unavailable' }, context);
    this.schedulePublish(() => {
      this.requestStatus = unavailable;
    });
  }

  private buildV2FixtureStatus(
    command: SGNChannelStoreV2Commands,
    fixture: ChannelStoreOfflineResponse,
    context: Record<string, unknown>,
  ): IRokuChannelStoreRequestStatus & { simulated: boolean } {
    const outcome = fixture.outcome ?? 'success';
    const requestId = fixture.requestId ?? this.nextRequestId++;
    let defaultStatus = 1;
    let defaultMessage = 'Simulated offline success';
    if (outcome === 'cancelled') {
      defaultStatus = 2;
      defaultMessage = 'Interrupted';
    } else if (outcome === 'unavailable') {
      defaultStatus = -1;
      defaultMessage = 'Simulated offline ChannelStore unavailable';
    } else if (outcome === 'error') {
      defaultStatus = -1;
      defaultMessage = 'Simulated offline ChannelStore error';
    }
    const status = fixture.status ?? defaultStatus;
    const statusMessage = fixture.statusMessage ?? defaultMessage;
    const innerResult = fixture.result ?? (fixture.items ? { items: fixture.items } : {});
    return {
      command,
      status,
      statusMessage,
      context,
      result: {
        result: innerResult,
        status,
        statusMessage,
      },
      requestId,
      simulated: fixture.simulated ?? true,
    };
  }

  private handleGetUserData(): void {
    const requested = (this.requestedUserData || 'all').trim();
    const rawContext = readNodeString(this.requestedUserDataInfo, 'context').toLowerCase();
    const signIn = rawContext === SGRequestForInformationContextType.SignIn;

    const fixture = this.consumeFixture('userData');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      if (outcome !== 'success') {
        this.schedulePublish(() => {
          this.userData = undefined;
        });
        return;
      }
      const filtered = this.filterUserData(fixture.fields ?? this.buildSyntheticUserMap(), requested, signIn);
      const node = this.getContentNodeWithFields<ISGNChannelStoreUserData>({ simulated: true, ...filtered });
      this.schedulePublish(() => {
        this.userData = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mockResponse = devUtils?.getMockResponse<Record<string, unknown>>('channelStore.mockResponses.GetUserData');
    if (mockResponse) {
      const filtered = this.filterUserData(mockResponse, requested, signIn);
      const node = this.getContentNodeWithFields<ISGNChannelStoreUserData>({ simulated: true, ...filtered });
      this.schedulePublish(() => {
        this.userData = node;
      });
      return;
    }

    if (!this.fakeServer) {
      this.schedulePublish(() => {
        this.userData = undefined;
      });
      return;
    }

    const filtered = this.filterUserData(this.buildSyntheticUserMap(), requested, signIn);
    const node = this.getContentNodeWithFields<ISGNChannelStoreUserData>({ simulated: true, ...filtered });
    this.schedulePublish(() => {
      this.userData = node;
    });
  }

  private buildSyntheticUserMap(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [, fields] of SYNTHETIC_USER_DATA) {
      Object.assign(out, fields);
    }
    return out;
  }

  private filterUserData(
    source: Record<string, unknown>,
    requested: string,
    signIn: boolean,
  ): Record<string, unknown> {
    const requestedLower = requested.toLowerCase();
    const keys = requestedLower === 'all' || requestedLower === ''
      ? SYNTHETIC_USER_DATA.map(([key]) => key)
      : requested.split(',').map(part => part.trim().toLowerCase()).filter(Boolean);
    const allowedKeys = signIn ? keys.filter(key => key === 'email' || key === 'phone') : keys;
    const out: Record<string, unknown> = {};

    for (const key of allowedKeys) {
      if (key === 'street') {
        const s1 = source.street1 ?? source.street;
        const s2 = source.street2;
        if (s1 !== undefined) out.street1 = s1;
        if (s2 !== undefined) out.street2 = s2;
        continue;
      }
      for (const sourceKey of Object.keys(source)) {
        if (sourceKey.toLowerCase() === key) {
          out[sourceKey] = source[sourceKey];
        }
      }
    }
    return out;
  }

  private handleGetUserRegionData(): void {
    const fixture = this.consumeFixture('userRegionData');
    if (fixture) {
      if ((fixture.outcome ?? 'success') !== 'success') {
        this.schedulePublish(() => {
          this.userRegionData = undefined;
        });
        return;
      }
      const node = this.getContentNodeWithFields({
        country: 'US',
        state: 'CA',
        zip: '95110',
        simulated: true,
        ...fixture.fields,
      });
      this.schedulePublish(() => {
        this.userRegionData = node;
      });
      return;
    }

    if (!this.fakeServer) {
      this.schedulePublish(() => {
        this.userRegionData = undefined;
      });
      return;
    }

    const node = this.getContentNodeWithFields({
      country: 'US',
      state: 'CA',
      zip: '95110',
      simulated: true,
    });
    this.schedulePublish(() => {
      this.userRegionData = node;
    });
  }

  private handleGetDeviceAttestationToken(): void {
    const challengeNonce = this.nonce;
    const fixture = this.consumeFixture('deviceAttestationToken');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      const payload = outcome === 'success'
        ? {
            status: fixture.status ?? 0,
            nonce: challengeNonce,
            token: typeof fixture.fields?.token === 'string' ? fixture.fields.token : 'simulated-offline-attestation-token',
            simulated: true,
            ...fixture.fields,
          }
        : {
            status: fixture.status ?? -1,
            nonce: challengeNonce,
            token: '',
            simulated: true,
            ...fixture.fields,
          };
      const value = this.createContentNode
        ? (this.getContentNodeWithFields(payload) as unknown as ISGNChannelStoreDeviceAttestationToken)
        : (payload as unknown as ISGNChannelStoreDeviceAttestationToken);
      this.schedulePublish(() => {
        this.deviceAttestationToken = value;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mock = devUtils?.getMockResponse<ISGNChannelStoreDeviceAttestationToken>('channelStore.mockResponses.GetDeviceAttestationToken');
    if (mock !== undefined) {
      this.schedulePublish(() => {
        this.deviceAttestationToken = mock;
      });
      return;
    }

    // Never manufacture a real device credential; report unavailable when unconfigured.
    const fallback: ISGNChannelStoreDeviceAttestationToken = { status: -1, token: '' };
    const value = this.createContentNode
      ? (this.getContentNodeWithFields({
          status: -1,
          nonce: challengeNonce,
          token: '',
          statusMessage: 'Simulated offline device attestation unavailable',
          simulated: true,
        }) as unknown as ISGNChannelStoreDeviceAttestationToken)
      : fallback;
    this.schedulePublish(() => {
      this.deviceAttestationToken = value;
    });
  }

  private handleGetChannelCred(): void {
    const fixture = this.consumeFixture('channelCred');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      const fields = outcome === 'success'
        ? {
            channelID: 'dev',
            errorCode: '',
            json: JSON.stringify({
              roku_pucid: SIMULATED_PUCID,
              token_type: 'urn:roku:pucid:token_type:pucid_token',
              simulated: true,
              ...(this.storedChannelCredData ? { channel_data: this.storedChannelCredData } : {}),
            }),
            publisherDeviceID: SIMULATED_PUBLISHER_DEVICE_ID,
            status: fixture.status ?? 0,
            simulated: true,
            ...fixture.fields,
          }
        : {
            channelID: 'dev',
            errorCode: fixture.errorCode ?? '-1',
            json: '',
            publisherDeviceID: SIMULATED_PUBLISHER_DEVICE_ID,
            status: fixture.status ?? -1,
            simulated: true,
            ...fixture.fields,
          };
      const node = this.getContentNodeWithFields<ISGNChannelStoreChannelCred>(fields);
      this.schedulePublish(() => {
        this.channelCred = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mockResponse = devUtils?.getMockResponse<{ success: ISGNChannelStoreChannelCred }>('channelStore.mockResponses.GetChannelCred')?.success;
    if (mockResponse) {
      const cloned = { ...mockResponse };
      if (typeof cloned.json === 'string' && cloned.json) {
        try {
          const parsed = JSON.parse(cloned.json) as Record<string, unknown>;
          parsed.channel_Data = JSON.stringify(parsed.channel_data);
          cloned.json = JSON.stringify(parsed);
        } catch {
          // Leave malformed mock JSON untouched.
        }
      }
      this.schedulePublish(() => {
        this.channelCred = this.getContentNodeWithFields<ISGNChannelStoreChannelCred>({ simulated: true, ...cloned });
      });
      return;
    }

    const payload: Record<string, unknown> = {
      roku_pucid: SIMULATED_PUCID,
      token_type: 'urn:roku:pucid:token_type:pucid_token',
      simulated: true,
    };
    if (this.storedChannelCredData) {
      payload.channel_data = this.storedChannelCredData;
    }
    const node = this.getContentNodeWithFields<ISGNChannelStoreChannelCred>({
      channelID: 'dev',
      errorCode: '',
      json: JSON.stringify(payload),
      publisherDeviceID: SIMULATED_PUBLISHER_DEVICE_ID,
      status: 0,
      simulated: true,
    });
    this.schedulePublish(() => {
      this.channelCred = node;
    });
  }

  private handleStoreChannelCredData(): void {
    const data = this.channelCredData ?? '';
    const fixture = this.consumeFixture('storeChannelCredData');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      const fields = outcome === 'success'
        ? {
            status: fixture.status ?? 0,
            response: JSON.stringify({ status: 'success', error: 'none', simulated: true }),
            simulated: true,
            ...fixture.fields,
          }
        : {
            status: fixture.status ?? -1,
            response: JSON.stringify({
              status: 'failure',
              error: fixture.errorCode ?? 'store_failed',
              error_detail: fixture.errorMessage ?? 'Simulated offline credential store error',
              simulated: true,
            }),
            simulated: true,
            ...fixture.fields,
          };
      if (outcome === 'success') this.storedChannelCredData = data;
      const node = this.getContentNodeWithFields<ISGNChannelStoreStoreChannelCredDataStatus>(fields);
      this.schedulePublish(() => {
        this.storeChannelCredDataStatus = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mockResponse = devUtils?.getMockResponse<Record<string, unknown>>('channelStore.mockResponses.StoreChannelCredData');
    if (mockResponse) {
      const node = this.getContentNodeWithFields<ISGNChannelStoreStoreChannelCredDataStatus>({ simulated: true, ...mockResponse });
      this.schedulePublish(() => {
        this.storeChannelCredDataStatus = node;
      });
      return;
    }

    const byteLength = new TextEncoder().encode(data).length;
    if (byteLength > CHANNEL_CRED_MAX_BYTES) {
      const node = this.getContentNodeWithFields<ISGNChannelStoreStoreChannelCredDataStatus>({
        status: -1,
        response: JSON.stringify({
          status: 'failure',
          error: 'invalid data',
          error_detail: `Simulated credential exceeds ${CHANNEL_CRED_MAX_BYTES}-byte limit`,
          simulated: true,
        }),
        simulated: true,
      });
      this.schedulePublish(() => {
        this.storeChannelCredDataStatus = node;
      });
      return;
    }

    this.storedChannelCredData = data;
    const node = this.getContentNodeWithFields<ISGNChannelStoreStoreChannelCredDataStatus>({
      status: 0,
      response: JSON.stringify({ status: 'success', error: 'none', simulated: true }),
      simulated: true,
    });
    this.schedulePublish(() => {
      this.storeChannelCredDataStatus = node;
    });
  }

  private handleRequestPartnerOrder(): void {
    const requestNode = this.requestPartnerOrder;
    const fixture = this.consumeFixture('requestPartnerOrder');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      const fields = outcome === 'success'
        ? (() => {
            this.partnerOrderSeq++;
            this.activePartnerOrderId = typeof fixture.fields?.orderId === 'string'
              ? fixture.fields.orderId
              : `sim-partner-order-${this.partnerOrderSeq}`;
            this.activePartnerPurchaseId = `${this.activePartnerOrderId}-1`;
            return {
              orderId: this.activePartnerOrderId,
              status: 'Success',
              tax: '0.00',
              total: readNodeString(requestNode, 'price') || '0.00',
              simulated: true,
              ...fixture.fields,
            };
          })()
        : {
            errorCode: fixture.errorCode ?? (outcome === 'cancelled' ? '2' : '-1'),
            errorMessage: fixture.errorMessage ?? (outcome === 'unavailable'
              ? 'Simulated offline ChannelStore unavailable'
              : 'Simulated partner order failure'),
            status: 'Failure',
            simulated: true,
            ...fixture.fields,
          };
      const node = this.getContentNodeWithFields(fields);
      this.schedulePublish(() => {
        this.requestPartnerOrderStatus = node;
      });
      return;
    }

    if (!this.fakeServer) {
      const node = this.getContentNodeWithFields({
        errorCode: '-1',
        errorMessage: 'Simulated offline ChannelStore unavailable (fakeServer is false)',
        status: 'Failure',
        simulated: true,
      });
      this.schedulePublish(() => {
        this.requestPartnerOrderStatus = node;
      });
      return;
    }

    const code = readNodeString(requestNode, 'code');
    const price = readNodeString(requestNode, 'price');
    if (!requestNode || !code || !price) {
      const node = this.getContentNodeWithFields({
        errorCode: '-4',
        errorMessage: !requestNode ? 'Invalid request' : !code ? 'Missing required order field: code' : 'Missing required order field: price',
        status: 'Failure',
        simulated: true,
      });
      this.schedulePublish(() => {
        this.requestPartnerOrderStatus = node;
      });
      return;
    }

    this.partnerOrderSeq++;
    this.activePartnerOrderId = `sim-partner-order-${this.partnerOrderSeq}`;
    this.activePartnerPurchaseId = `${this.activePartnerOrderId}-1`;
    const node = this.getContentNodeWithFields({
      orderId: this.activePartnerOrderId,
      status: 'Success',
      tax: '0.00',
      total: price,
      simulated: true,
    });
    this.schedulePublish(() => {
      this.requestPartnerOrderStatus = node;
    });
  }

  private handleConfirmPartnerOrder(): void {
    const confirmNode = this.confirmPartnerOrder;
    const fixture = this.consumeFixture('confirmPartnerOrder');
    if (fixture) {
      const outcome = fixture.outcome ?? 'success';
      const fields = outcome === 'success'
        ? {
            purchaseId: this.activePartnerPurchaseId || `sim-partner-purchase-${++this.partnerOrderSeq}`,
            status: 'Success',
            simulated: true,
            ...fixture.fields,
          }
        : {
            errorCode: fixture.errorCode ?? (outcome === 'cancelled' ? '2' : '-1'),
            errorMessage: fixture.errorMessage ?? (outcome === 'unavailable'
              ? 'Simulated offline ChannelStore unavailable'
              : 'Simulated partner order confirmation failure'),
            status: 'Failure',
            simulated: true,
            ...fixture.fields,
          };
      if (outcome === 'success') {
        this.activePartnerOrderId = '';
        this.activePartnerPurchaseId = '';
      }
      const node = this.getContentNodeWithFields(fields);
      this.schedulePublish(() => {
        this.confirmPartnerOrderStatus = node;
      });
      return;
    }

    const devUtils = this.getDeveloperUtils();
    const mock = devUtils?.getMockResponse<Record<string, unknown>>('channelStore.mockResponses.ConfirmPartnerOrder');
    if (mock) {
      const node = this.getContentNodeWithFields({ simulated: true, ...mock });
      this.schedulePublish(() => {
        this.confirmPartnerOrderStatus = node;
      });
      return;
    }

    if (!this.fakeServer) {
      const node = this.getContentNodeWithFields({
        errorCode: '-1',
        errorMessage: 'Simulated offline ChannelStore unavailable (fakeServer is false)',
        status: 'Failure',
        simulated: true,
      });
      this.schedulePublish(() => {
        this.confirmPartnerOrderStatus = node;
      });
      return;
    }

    if (!confirmNode) {
      const node = this.getContentNodeWithFields({
        errorCode: '-4',
        errorMessage: 'Invalid request',
        status: 'Failure',
        simulated: true,
      });
      this.schedulePublish(() => {
        this.confirmPartnerOrderStatus = node;
      });
      return;
    }

    if (!this.activePartnerOrderId) {
      const node = this.getContentNodeWithFields({
        errorCode: '-3',
        errorMessage: 'requestPartnerOrder must be called first',
        status: 'Failure',
        simulated: true,
      });
      this.schedulePublish(() => {
        this.confirmPartnerOrderStatus = node;
      });
      return;
    }

    const providedOrderId = readNodeString(confirmNode, 'orderId');
    if (providedOrderId !== this.activePartnerOrderId) {
      const node = this.getContentNodeWithFields({
        errorCode: '-3',
        errorMessage: 'Order ID mismatch',
        status: 'Failure',
        simulated: true,
      });
      this.schedulePublish(() => {
        this.confirmPartnerOrderStatus = node;
      });
      return;
    }

    const purchaseId = this.activePartnerPurchaseId;
    this.activePartnerOrderId = '';
    this.activePartnerPurchaseId = '';
    const node = this.getContentNodeWithFields({
      purchaseId,
      status: 'Success',
      simulated: true,
    });
    this.schedulePublish(() => {
      this.confirmPartnerOrderStatus = node;
    });
  }

  private createEmptyContentNode<T extends ISGNContentNode = ISGNContentNode>(): T {
    if (this.createContentNode) {
      return this.createContentNode() as T;
    }
    const globals = globalThis as unknown as {
      CreateObject?: <U>(type: string, kind: string) => U;
    };
    if (typeof globals.CreateObject === 'function') {
      return globals.CreateObject<T>('roSGNode', 'ContentNode');
    }
    return new WebSGContentNode() as unknown as T;
  }

  private getContentNodeWithFields<T extends ISGNContentNode = ISGNContentNode>(
    fields: Record<string, unknown> | undefined,
  ): T {
    const contentNode = this.createEmptyContentNode<T>();
    if (fields && typeof (contentNode as unknown as ContentNodeLike).update === 'function') {
      (contentNode as unknown as ContentNodeLike).update!(fields, true);
    }
    return contentNode;
  }

  private addChildToContentNode(
    parent: ISGNContentNode | undefined,
    children: Array<Record<string, unknown> | undefined> | undefined,
  ): void {
    if (!parent || !children) return;
    const parentLike = parent as unknown as ContentNodeLike;
    for (const child of children) {
      if (!child) continue;
      const childNode = typeof parentLike.createChild === 'function'
        ? parentLike.createChild('ContentNode')
        : typeof parentLike.createchild === 'function'
          ? parentLike.createchild('ContentNode')
          : undefined;
      if (childNode && typeof (childNode as ContentNodeLike).update === 'function') {
        (childNode as ContentNodeLike).update!(child, true);
      }
    }
  }

  override render(): void {}
  override mount(): void {}

  override unmount(): void {
    this.disposed = true;
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.ownerStores?.delete(this);
  }

  static close(owner: object): void {
    active.get(owner)?.forEach(store => store.unmount());
    active.delete(owner);
  }

  private createEmptyRequestStatus(command: SGNChannelStoreV2Commands): IRokuChannelStoreRequestStatus {
    return {
      command,
      status: 1,
      statusMessage: 'Ok',
      context: {},
      result: { result: {}, status: 1, statusMessage: 'Mocked response is undefined, returning empty response' },
      requestId: 0,
    };
  }

  /**
   * Web-only stand-in for the Roku system purchase UI in direct JS apps.
   * Disabled in offline BrightScript preview (`interactiveConfirm = false`).
   */
  private showMockPurchaseConfirmation(): boolean {
    if (!this.interactiveConfirm) return true;
    const g = globalThis as { confirm?: (message?: string) => boolean };
    if (typeof g.confirm === 'function') {
      return g.confirm(
        'Confirm this purchase? (web mock of Roku ChannelStore)\n\nOK = continue, Cancel = user cancelled (Interrupted)',
      );
    }
    return true;
  }

  private resolveMockPurchaseOutcome(): 'success' | 'cancelled' | 'failed' {
    const devUtils = this.getDeveloperUtils();
    let globalTestMode: unknown;
    try {
      const globals = globalThis as unknown as Record<string, unknown>;
      globalTestMode = globals.__VITE_HOSANNA_TEST_MODE;
    } catch {
      // Ordinary non-browser execution cannot enable this browser-only test control.
    }
    const testModeEnabled = isChannelStoreTestOutcomeEnabled(
      devUtils?.getFlag?.<boolean>('channelStore.testMode.enabled', false) === true,
      readWebTestLaunchSearch(),
      globalTestMode,
    );
    if (testModeEnabled) {
      const configuredOutcome = this.getDeviceRegistry()?.read<string>('hosannaTest', 'purchaseOutcome');
      if (configuredOutcome === 'success' || configuredOutcome === 'cancelled' || configuredOutcome === 'failed') {
        return configuredOutcome;
      }
    }
    return this.showMockPurchaseConfirmation() ? 'success' : 'cancelled';
  }

  private createInterruptedDoOrderV2Status(request: ISGNChannelStoreRequest): IRokuChannelStoreRequestStatus {
    return {
      command: SGNChannelStoreV2Commands.DoOrderV2,
      status: 2,
      statusMessage: 'Interrupted',
      context: cloneRecord(request.context),
      result: {
        result: {},
        status: 2,
        statusMessage: 'Interrupted',
      },
      requestId: 0,
    };
  }

  private createFailedDoOrderV2Status(request: ISGNChannelStoreRequest): IRokuChannelStoreRequestStatus {
    return {
      command: SGNChannelStoreV2Commands.DoOrderV2,
      status: -1,
      statusMessage: 'Failed',
      context: cloneRecord(request.context),
      result: {
        result: {},
        status: -1,
        statusMessage: 'Failed',
      },
      requestId: 0,
    };
  }
}
