import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Browser, Page } from 'playwright';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import sharp from 'sharp';
import { HosannaDebuggerClient, type AppLogEntry } from '../support-tools/mcp-server/client.js';
import { RokuDeviceClient } from '../support-tools/mcp-server/roku-device-client.js';
import { RemoteDebugCommand } from '../support-tools/mcp-server/types.js';
import { redactSecrets, resolveHosannaTestTimeoutMs, resolveSecrets } from './config.js';
import { isHosannaTestStatusReady, parseCommandResponse } from './launcher.js';
import { relaunchRokuTestApp } from './physical-tv.js';
import {
  buildLongPressTouchSequence,
  buildMovingTouchSequence,
  buildTapTouchSequence,
  type TouchPoint,
  type TouchSequencePayload,
} from '../touch/touch-sequence.js';
import type {
  HosannaControlState,
  HosannaCollectionState,
  HosannaImageAssertionOptions,
  HosannaImageState,
  HosannaProofRecord,
  HosannaTestConfig,
  HosannaTestSessionDescriptor,
  HosannaTestStatus,
  HosannaWaitOptions,
  ResolvedSecret,
  ResolvedSecrets,
  SecretDefinitions,
} from './types.js';

export interface ControlQuery {
  id?: string;
  testId?: string;
}

export interface ControlWaitState extends HosannaWaitOptions {
  visible?: boolean;
  enabled?: boolean;
  focused?: boolean;
}

export interface HosannaSwipeOptions {
  from: TouchPoint;
  to: TouchPoint;
  durationMs?: number;
  speedPxPerSecond?: number;
}

export interface HosannaScrollOptions extends HosannaSwipeOptions {
  repeat?: number;
  intervalMs?: number;
}

export interface HosannaScrollUntilOptions extends HosannaSwipeOptions {
  maxScrolls?: number;
  intervalMs?: number;
}

export interface LogQuery {
  since?: 'test-start' | number;
  levels?: string[];
  sources?: string[];
  message?: RegExp | string;
  limit?: number;
}

export interface ScreenshotMatchOptions {
  /** Maximum changed-pixel fraction, from 0 to 1. */
  threshold?: number;
  masks?: HosannaControlLocator[];
  capture?: ScreenshotCaptureOptions;
}

export interface ScreenshotMatchResult {
  pass: boolean;
  actualPath: string;
  baselinePath: string;
  diffPath?: string;
  diffFraction: number;
}

export interface ProofCaptureOptions {
  description?: string;
  controls?: Record<string, HosannaControlLocator>;
  images?: Record<string, HosannaImageLocator>;
  includeHierarchy?: boolean;
  includeLogs?: boolean;
  screenshot?: ScreenshotCaptureOptions;
}

export interface ScreenshotCaptureOptions extends HosannaWaitOptions {
  waitForStable?: boolean;
  settleMs?: number;
  minIntervalMs?: number;
}

export interface CollectionCellImageQuery {
  collectionId: string;
  rowId?: string;
  rowType?: string;
  rowSettingsKey?: string;
  cellIndex?: number;
  contentId?: string;
  imageId?: string;
}

export class HosannaImageLocator {
  constructor(
    private readonly client: HosannaTestClient,
    readonly description: string,
    private readonly read: () => Promise<HosannaImageState>,
  ) {}

  state(): Promise<HosannaImageState> {
    return this.read();
  }

  async waitForLoaded(
    options: HosannaImageAssertionOptions & HosannaWaitOptions = {},
  ): Promise<HosannaImageState> {
    return this.client.wait.until(
      () => this.state(),
      state => imageReadinessFailures(state, options).length === 0,
      {
        ...options,
        stableMs: options.stableMs ?? 200,
        description: options.description ?? `${this.description} to load successfully`,
      },
    );
  }
}

export class HosannaControlLocator {
  constructor(
    private readonly client: HosannaTestClient,
    readonly query: ControlQuery,
  ) {}

  async state(): Promise<HosannaControlState> {
    return this.client.resolveSingleControl(this.query);
  }

  async exists(): Promise<boolean> {
    try {
      await this.state();
      return true;
    } catch (error) {
      if (/No Hosanna control matched/.test(String(error))) return false;
      throw error;
    }
  }

  async waitFor(options: ControlWaitState = {}): Promise<HosannaControlState> {
    return this.client.wait.until(
      async () => {
        try {
          return await this.state();
        } catch (error) {
          if (/No Hosanna control matched/.test(String(error))) return undefined;
          throw error;
        }
      },
      (state): state is HosannaControlState => Boolean(
        state &&
        (options.visible === undefined || state.visible === options.visible) &&
        (options.enabled === undefined || controlEnabled(state) === options.enabled) &&
        (options.focused === undefined || state.isFocused === options.focused),
      ),
      { ...options, description: options.description ?? `control ${JSON.stringify(this.query)}` },
    );
  }

  async activate(): Promise<void> {
    await this.client.remote.press('Select');
  }
}

export class HosannaWaitApi {
  constructor(private readonly client: HosannaTestClient) {}

  async until<T>(
    read: () => Promise<T>,
    predicate: (value: T) => boolean,
    options: HosannaWaitOptions = {},
  ): Promise<T> {
    const timeoutMs = options.timeoutMs ?? 10_000;
    const intervalMs = options.intervalMs ?? 100;
    const stableMs = options.stableMs ?? 0;
    const deadline = Date.now() + timeoutMs;
    let stableSince: number | undefined;
    let lastValue: T | undefined;
    let lastError: unknown;
    while (Date.now() <= deadline) {
      try {
        lastValue = await read();
        if (predicate(lastValue)) {
          stableSince ??= Date.now();
          if (Date.now() - stableSince >= stableMs) return lastValue;
        } else {
          stableSince = undefined;
        }
      } catch (error) {
        if (/Hosanna controls matched/.test(String(error))) throw error;
        lastError = error;
        stableSince = undefined;
      }
      await delay(intervalMs);
    }
    const context = await this.client.diagnosticContext().catch(() => ({}));
    const description = options.description ?? 'condition';
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for ${description}. ` +
      `Last value: ${safeStringify(lastValue)}${lastError ? `; last error: ${String(lastError)}` : ''}. ` +
      `Context: ${safeStringify(context)}`,
    );
  }

  async forScreen(screenId: string, options: HosannaWaitOptions = {}): Promise<string | undefined> {
    return this.until(
      () => this.client.screen.current(),
      (value) => value === screenId,
      { ...options, description: options.description ?? `screen "${screenId}"` },
    );
  }

  async forControl(query: ControlQuery & ControlWaitState): Promise<HosannaControlState> {
    const { id, testId, ...wait } = query;
    return new HosannaControlLocator(this.client, { id, testId }).waitFor(wait);
  }

  async forFocus(locator: HosannaControlLocator | ControlQuery, options: HosannaWaitOptions = {}): Promise<HosannaControlState> {
    const target = locator instanceof HosannaControlLocator ? locator : new HosannaControlLocator(this.client, locator);
    return this.until(
      () => this.client.resolveFocusedControl(target.query),
      (value) => value.isFocused === true,
      { ...options, description: options.description ?? `focus on ${JSON.stringify(target.query)}` },
    );
  }

  async forProperty(
    locator: HosannaControlLocator,
    propertyPath: string,
    expected: unknown,
    options: HosannaWaitOptions = {},
  ): Promise<HosannaControlState> {
    return this.until(
      () => locator.state(),
      (state) => readPath(state, propertyPath) === expected,
      { ...options, description: options.description ?? `${propertyPath} to equal ${safeStringify(expected)}` },
    );
  }

  async forLog(query: LogQuery, options: HosannaWaitOptions = {}): Promise<AppLogEntry[]> {
    return this.until(
      () => this.client.logs.find(query),
      (logs) => logs.length > 0,
      { ...options, description: options.description ?? 'matching log entry' },
    );
  }

  async forData<T>(
    read: () => Promise<T>,
    predicate: (value: T) => boolean,
    options: HosannaWaitOptions = {},
  ): Promise<T> {
    return this.until(read, predicate, { ...options, description: options.description ?? 'data condition' });
  }

  async forIdle(options: HosannaWaitOptions = {}): Promise<HosannaTestStatus> {
    const requiredStableMs = options.stableMs ?? 100;
    let previousSignature: string | undefined;
    let unchangedSince = Date.now();
    const observation = await this.until(
      async () => {
        const [status, screen, focus, hierarchy] = await Promise.all([
          this.client.app.status(),
          this.client.screen.current(),
          this.client.focus.current(),
          this.client.views.hierarchy(),
        ]);
        const signature = safeStringify({ screen, focus, hierarchy });
        if (signature !== previousSignature) {
          previousSignature = signature;
          unchangedSince = Date.now();
        }
        return {
          status,
          screen,
          focus,
          unchangedForMs: Date.now() - unchangedSince,
        };
      },
      value =>
        (value.screen !== undefined || value.focus !== undefined) &&
        value.unchangedForMs >= requiredStableMs,
      { ...options, stableMs: 0, description: options.description ?? 'Hosanna screen, focus, and hierarchy to become idle' },
    );
    return observation.status;
  }

  async forImage(
    image: HosannaImageLocator,
    options: HosannaImageAssertionOptions & HosannaWaitOptions = {},
  ): Promise<HosannaImageState> {
    return image.waitForLoaded(options);
  }
}

export class HosannaTestClient<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly wait: HosannaWaitApi;
  readonly secrets: ResolvedSecrets<TSecrets>;
  readonly services: TServices;
  private readonly debuggerClient: HosannaDebuggerClient;
  private browser?: Browser;
  private page?: Page;
  private testStartedAt = Date.now();
  private currentTestName = 'unscoped-test';
  private commandLog: Array<Record<string, unknown>> = [];
  private suppressAutomaticScreenshot = false;
  private lastScreenshotAt = 0;

  constructor(
    readonly descriptor: HosannaTestSessionDescriptor,
    readonly config: HosannaTestConfig<TSecrets, TServices>,
  ) {
    this.debuggerClient = new HosannaDebuggerClient(
      descriptor.managementPort,
      descriptor.managementHost,
      descriptor.extensionPort,
    );
    this.wait = new HosannaWaitApi(this);
    this.secrets = resolveSecrets(config.secrets);
    this.services = (config.services ?? {}) as TServices;
  }

  readonly debug = {
    command: async <T = unknown>(command: RemoteDebugCommand, payload?: object, timeoutMs?: number): Promise<T> => {
      const startedAt = Date.now();
      try {
        const response = await this.debuggerClient.executeCommand(this.debuggerAppId(), command, payload, timeoutMs);
        const parsed = parseCommandResponse<T>(response);
        this.recordCommand({ command, payload, durationMs: Date.now() - startedAt, ok: true });
        return parsed as T;
      } catch (error) {
        this.recordCommand({ command, payload, durationMs: Date.now() - startedAt, ok: false, error: String(error) });
        throw error;
      }
    },
  };

  readonly app = {
    status: async (): Promise<HosannaTestStatus> =>
      this.debug.command<HosannaTestStatus>(RemoteDebugCommand.GetTestStatus),
    capabilities: (): HosannaTestSessionDescriptor['capabilities'] => this.descriptor.capabilities,
    reload: async (): Promise<void> => {
      if (this.descriptor.target === 'web') {
        await this.debug.command(RemoteDebugCommand.ReloadPage);
      } else {
        await this.app.relaunch();
      }
    },
    relaunch: async (): Promise<void> => {
      if (this.descriptor.target === 'web') {
        await this.debug.command(RemoteDebugCommand.ReloadPage, { url: this.descriptor.url });
      } else {
        await this.navigate({});
      }
    },
    deepLink: async (params: Record<string, string>): Promise<void> => {
      this.requireCapability('deepLink');
      await this.navigate(params);
    },
  };

  readonly remote = {
    press: async (key: string): Promise<void> => {
      this.requireCapability('remote');
      if (this.descriptor.platform === 'roku' && this.descriptor.target === 'device' && this.descriptor.rokuIp) {
        const roku = this.rokuClient(false);
        await roku.sendKey(key);
      } else {
        await this.debuggerClient.sendKeypress(this.debuggerAppId(), key);
      }
      this.recordCommand({ action: 'remote.press', key });
    },
    pressSequence: async (keys: string[], delayMs = 100): Promise<void> => {
      for (const key of keys) {
        await this.remote.press(key);
        if (delayMs > 0) await delay(delayMs);
      }
    },
    keyDown: async (key: string): Promise<void> => {
      this.requireCapability('remote');
      if (this.descriptor.platform === 'roku' && this.descriptor.target === 'device' && this.descriptor.rokuIp) {
        await this.rokuClient(false).keyDown(key);
      } else {
        await this.debuggerClient.sendKeydown(this.debuggerAppId(), key);
      }
      this.recordCommand({ action: 'remote.keyDown', key });
    },
    keyUp: async (key: string): Promise<void> => {
      this.requireCapability('remote');
      if (this.descriptor.platform === 'roku' && this.descriptor.target === 'device' && this.descriptor.rokuIp) {
        await this.rokuClient(false).keyUp(key);
      } else {
        await this.debuggerClient.sendKeyup(this.debuggerAppId(), key);
      }
      this.recordCommand({ action: 'remote.keyUp', key });
    },
  };

  readonly touch = {
    tap: async (locator: HosannaControlLocator): Promise<void> => {
      const state = await locator.state();
      const point = controlCenter(state);
      await this.touch.tapAt(point);
    },
    tapAt: async (point: { x: number; y: number }): Promise<void> => {
      this.requireCapability('touch');
      await this.sendTouchSequence(buildTapTouchSequence(point));
      this.recordCommand({ action: 'touch.tapAt', point });
    },
    longPress: async (locator: HosannaControlLocator, options: { holdMs?: number } = {}): Promise<void> => {
      const state = await locator.state();
      const point = controlCenter(state);
      await this.touch.longPressAt(point, options);
    },
    longPressAt: async (point: TouchPoint, options: { holdMs?: number } = {}): Promise<void> => {
      this.requireCapability('touch');
      await this.sendTouchSequence(buildLongPressTouchSequence(point, options));
      this.recordCommand({ action: 'touch.longPressAt', point, ...options });
    },
    swipe: async (options: HosannaSwipeOptions): Promise<void> => {
      this.requireCapability('touch');
      await this.sendTouchSequence(buildMovingTouchSequence(options.from, options.to, options));
      this.recordCommand({ action: 'touch.swipe', ...options });
    },
    scroll: async (options: HosannaScrollOptions): Promise<void> => {
      this.requireCapability('touch');
      const repeat = options.repeat ?? 1;
      const intervalMs = options.intervalMs ?? 100;
      if (!Number.isInteger(repeat) || repeat < 1 || repeat > 50) {
        throw new Error('touch.scroll repeat must be an integer between 1 and 50');
      }
      if (!Number.isFinite(intervalMs) || intervalMs < 0) {
        throw new Error('touch.scroll intervalMs must be a non-negative finite number');
      }
      const sequence = buildMovingTouchSequence(options.from, options.to, options);
      for (let index = 0; index < repeat; index++) {
        await this.sendTouchSequence(sequence);
        if (index < repeat - 1 && intervalMs > 0) await delay(intervalMs);
      }
      this.recordCommand({ action: 'touch.scroll', ...options, repeat, intervalMs });
    },
    scrollUntil: async (locator: HosannaControlLocator, options: HosannaScrollUntilOptions): Promise<HosannaControlState> => {
      this.requireCapability('touch');
      const maxScrolls = options.maxScrolls ?? 10;
      const intervalMs = options.intervalMs ?? 150;
      if (!Number.isInteger(maxScrolls) || maxScrolls < 1 || maxScrolls > 50) {
        throw new Error('touch.scrollUntil maxScrolls must be an integer between 1 and 50');
      }
      const readVisibleTarget = async (): Promise<HosannaControlState | undefined> => {
        try {
          const state = await locator.state();
          return state.visible === false ? undefined : state;
        } catch (error) {
          if (/No Hosanna control matched/.test(String(error))) return undefined;
          throw error;
        }
      };
      const initial = await readVisibleTarget();
      if (initial) return initial;

      const sequence = buildMovingTouchSequence(options.from, options.to, options);
      for (let index = 0; index < maxScrolls; index++) {
        await this.sendTouchSequence(sequence);
        if (intervalMs > 0) await delay(intervalMs);
        const state = await readVisibleTarget();
        if (state) {
          this.recordCommand({ action: 'touch.scrollUntil', control: locator.query, scrolls: index + 1, ...options });
          return state;
        }
      }
      throw new Error(`Control ${JSON.stringify(locator.query)} was not visible after ${maxScrolls} touch scrolls`);
    },
  };

  readonly text = {
    enter: async (locator: HosannaControlLocator, value: string | ResolvedSecret): Promise<void> => {
      this.requireCapability('text');
      const page = await this.browserPage();
      const state = await locator.state();
      const point = controlCenter(state);
      const actual = typeof value === 'string' ? value : value.reveal();
      if (typeof value !== 'string') this.suppressAutomaticScreenshot = true;
      // TV text controls can open their host keyboard before this call. Clicking
      // the underlying control's coordinates then hits the keyboard's buttons.
      const keyboardInputSelector =
        '.hsd-backdrop.is-visible input.hsd-form-control:visible, .hsd-backdrop.is-visible input.hsk-tv-input:visible';
      const keyboardInput = page.locator(keyboardInputSelector);
      if (!await keyboardInput.isVisible()) {
        await page.mouse.click(point.x, point.y);
      }
      const hostInput = page.locator(`input:focus, ${keyboardInputSelector}`);
      if (!await hostInput.isVisible().catch(() => false)) {
        await this.remote.press('Select');
        await hostInput.waitFor({ state: 'visible', timeout: 5_000 });
      }
      const usesKeyboardDialog = await keyboardInput.isVisible();
      await hostInput.fill(actual);
      await hostInput.press('Enter');
      if (usesKeyboardDialog) {
        await keyboardInput.waitFor({ state: 'hidden', timeout: 5_000 });
      }
      this.recordCommand({ action: 'text.enter', control: locator.query, value: typeof value === 'string' ? value : value.label });
    },
  };

  readonly control = {
    byId: (id: string): HosannaControlLocator => new HosannaControlLocator(this, { id }),
    byTestId: (testId: string): HosannaControlLocator => new HosannaControlLocator(this, { testId }),
    allById: (id: string): Promise<HosannaControlState[]> => this.resolveAllControls({ id }),
    allByTestId: (testId: string): Promise<HosannaControlState[]> => this.resolveAllControls({ testId }),
  };

  readonly image = {
    byId: (id: string): HosannaImageLocator =>
      new HosannaImageLocator(this, `image id "${id}"`, () => this.resolveSingleImage({ id })),
    byTestId: (testId: string): HosannaImageLocator =>
      new HosannaImageLocator(this, `image testId "${testId}"`, () => this.resolveSingleImage({ testId })),
    within: (control: HosannaControlLocator, query: ControlQuery = {}): HosannaImageLocator =>
      new HosannaImageLocator(
        this,
        `image ${JSON.stringify(query)} within control ${JSON.stringify(control.query)}`,
        async () => this.resolveSingleImageFromRoots([await control.state()], query),
      ),
    inCollectionCell: (query: CollectionCellImageQuery): HosannaImageLocator =>
      new HosannaImageLocator(
        this,
        `image "${query.imageId ?? '<any>'}" in collection cell ${JSON.stringify(query)}`,
        () => this.resolveCollectionCellImage(query),
      ),
    assertLoaded: async (
      image: HosannaImageLocator | HosannaImageState,
      options: HosannaImageAssertionOptions & HosannaWaitOptions = {},
    ): Promise<HosannaImageState> => {
      const state = image instanceof HosannaImageLocator
        ? await image.waitForLoaded(options)
        : image;
      const failures = imageReadinessFailures(state, options);
      if (failures.length > 0) {
        throw new Error(`Expected loaded Hosanna image; ${failures.join('; ')}. Received ${safeStringify(state)}.`);
      }
      return state;
    },
  };

  readonly views = {
    hierarchy: async (): Promise<HosannaControlState[]> => {
      const raw = await this.debug.command<unknown>(RemoteDebugCommand.GetHsViews);
      return normalizeHierarchy(raw);
    },
  };

  readonly focus = {
    current: async (): Promise<HosannaControlState | undefined> => {
      return this.debug.command<HosannaControlState>(
        RemoteDebugCommand.GetFocusedView,
        { highlight: false },
      );
    },
  };

  readonly screen = {
    current: async (): Promise<string | undefined> => {
      const raw = await this.debug.command<Record<string, unknown>>(RemoteDebugCommand.GetDebugContext);
      const root = unwrapData(raw);
      const navigation = readPath(root, 'navigation') as Record<string, unknown> | undefined;
      return stringValue(navigation?.activeTabNavCurrentScreenId) ??
        stringValue(navigation?.selectedTabId) ??
        stringValue(readPath(root, 'data.navigation.activeTabNavCurrentScreenId')) ??
        stringValue(readPath(root, 'data.navigation.selectedTabId'));
    },
  };

  readonly registry = {
    get: async (key?: string): Promise<unknown> => {
      const raw = await this.debug.command<unknown>(RemoteDebugCommand.GetRegistry);
      if (key === undefined) return raw;
      const normalizedKey = key.toLowerCase();
      const entries = arrayValue(unwrapData(raw));
      const match = entries.find((entry) => {
        const record = asRecord(entry);
        return String(record?.key ?? record?.id ?? '').toLowerCase() === normalizedKey;
      });
      return asRecord(match)?.value;
    },
    set: async (key: string, value: unknown): Promise<void> => {
      await this.debug.command(RemoteDebugCommand.UpdateRegistry, { key, value });
    },
    remove: async (key: string): Promise<void> => {
      await this.debug.command(RemoteDebugCommand.RemoveRegistry, { key });
    },
    clear: async (): Promise<void> => {
      await this.debug.command(RemoteDebugCommand.ClearRegistry);
    },
  };

  readonly mocks = {
    channelStore: {
      setPurchaseOutcome: async (outcome: 'success' | 'cancelled' | 'failed'): Promise<void> => {
        if (this.descriptor.target !== 'web') {
          throw new Error(
            'Channel Store purchase outcomes can only be mocked on a browser target. ' +
            'Physical Roku tests must use Roku Pay billing testing and a Roku test user.',
          );
        }
        await this.registry.set('hosannaTest.purchaseOutcome', outcome);
        this.recordCommand({ action: 'mocks.channelStore.setPurchaseOutcome', outcome });
      },
    },
  };

  readonly collection = {
    all: async (): Promise<unknown> => this.debug.command(RemoteDebugCommand.GetCollectionView),
    byId: (id: string) => ({
      state: async (): Promise<HosannaCollectionState> => {
        const all = await this.debug.command<unknown>(RemoteDebugCommand.GetCollectionView);
        const collections = arrayValue(unwrapData(all));
        const match = collections.find((entry) => {
          const record = asRecord(entry);
          return record?.id === id || record?._hid === id;
        });
        if (!match) throw new Error(`CollectionView "${id}" was not found.`);
        return match as HosannaCollectionState;
      },
      rows: async (): Promise<HosannaCollectionState['rows']> => {
        const state = await this.collection.byId(id).state();
        return state.rows;
      },
    }),
  };

  readonly logs = {
    mark: (): number => Date.now(),
    find: async (query: LogQuery = {}): Promise<AppLogEntry[]> => {
      const since = query.since === 'test-start' || query.since === undefined
        ? this.testStartedAt
        : query.since;
      const proxyLogs = await this.debuggerClient.getAllAppLogs({
        appId: this.debuggerAppId(),
        sinceMs: Math.max(0, Date.now() - since),
        limit: query.limit ?? 1_000,
      });
      const hostLogs = await this.readHostLogs();
      const logs = [...proxyLogs, ...hostLogs]
        .filter(log => log.timestamp >= since)
        .sort((left, right) => left.timestamp - right.timestamp)
        .slice(-(query.limit ?? 1_000))
        .map(log => redactLogEntry(log, this.config.secrets));
      return logs.filter((log) => {
        if (query.levels && !query.levels.includes(log.level)) return false;
        const source = stringValue(log.data?.source) ?? 'app';
        if (query.sources && !query.sources.includes(source)) return false;
        if (query.message instanceof RegExp) {
          query.message.lastIndex = 0;
          const messageMatches = query.message.test(log.message);
          query.message.lastIndex = 0;
          return messageMatches || query.message.test(log.raw);
        }
        if (typeof query.message === 'string') return log.message.includes(query.message) || log.raw.includes(query.message);
        return true;
      });
    },
    errors: async (): Promise<AppLogEntry[]> => this.logs.find({ levels: ['error'] }),
  };

  readonly screenshot = {
    capture: async (name: string, options: ScreenshotCaptureOptions = {}): Promise<string> => {
      this.requireCapability('screenshot');
      await this.prepareScreenshot(options);
      const directory = this.artifactDirectory();
      const safePath = name.split(/[\\/]+/).filter(Boolean).map(sanitizeFilename);
      const outputPath = path.join(directory, ...safePath.slice(0, -1), `${safePath.at(-1) ?? 'screenshot'}.png`);
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      if (this.descriptor.target === 'web') {
        await (await this.browserPage()).screenshot({ path: outputPath });
      } else if (this.descriptor.platform === 'roku') {
        const capturedPath = await this.rokuClient(true).takeScreenshot(outputPath);
        await normalizeRokuScreenshotToPng(capturedPath, outputPath);
      } else {
        throw new Error(`Screenshots are not implemented for ${this.descriptor.platform}/${this.descriptor.target}.`);
      }
      this.lastScreenshotAt = Date.now();
      return outputPath;
    },
    match: async (name: string, options: ScreenshotMatchOptions = {}): Promise<ScreenshotMatchResult> => {
      const safeName = sanitizeFilename(name);
      const actualPath = await this.screenshot.capture(path.join('actual', safeName), options.capture);
      const baselinePath = path.resolve(
        this.config.cwd,
        'integration/__screenshots__',
        `${this.descriptor.platform}-${this.descriptor.target}`,
        `${safeName}.png`,
      );
      const masks = await Promise.all((options.masks ?? []).map(async locator => controlBounds(await locator.state())));
      const update = process.env.HS_UPDATE_SCREENSHOTS === '1';
      const comparisonDiffPath = path.join(this.artifactDirectory(), 'actual', `${safeName}.diff.png`);
      if (update) {
        await readMaskedRgba(actualPath, masks);
        await replaceScreenshotBaseline(actualPath, baselinePath);
        await fs.rm(comparisonDiffPath, { force: true });
        return { pass: true, actualPath, baselinePath, diffFraction: 0 };
      }
      try {
        await fs.access(baselinePath);
      } catch {
        throw new Error(`Screenshot baseline is missing: ${baselinePath}. Set HS_UPDATE_SCREENSHOTS=1 to create it.`);
      }

      const [baseline, actual] = await Promise.all([
        readMaskedRgba(baselinePath, masks),
        readMaskedRgba(actualPath, masks),
      ]);
      if (baseline.width !== actual.width || baseline.height !== actual.height) {
        return { pass: false, actualPath, baselinePath, diffFraction: 1 };
      }
      const diff = Buffer.alloc(baseline.data.length);
      const changed = pixelmatch(
        baseline.data,
        actual.data,
        diff,
        actual.width,
        actual.height,
        { threshold: 0.1 },
      );
      const diffFraction = changed / (actual.width * actual.height);
      const pass = diffFraction <= (options.threshold ?? 0.01);
      let diffPath: string | undefined;
      if (!pass) {
        diffPath = comparisonDiffPath;
        await fs.mkdir(path.dirname(diffPath), { recursive: true });
        await sharp(diff, { raw: { width: actual.width, height: actual.height, channels: 4 } }).png().toFile(diffPath);
      }
      return { pass, actualPath, baselinePath, diffPath, diffFraction };
    },
  };

  readonly proof = {
    capture: async (name: string, options: ProofCaptureOptions = {}): Promise<HosannaProofRecord> => {
      const safeTestName = sanitizeFilename(this.currentTestName);
      const safeName = sanitizeFilename(name);
      const proofDirectory = path.join(this.artifactDirectory(), 'proofs', safeTestName, safeName);
      await fs.mkdir(proofDirectory, { recursive: true });

      const images = await resolveProofImages(options.images);
      const screenshotPath = await this.screenshot.capture(
        path.join('proofs', safeTestName, safeName, 'screenshot'),
        options.screenshot,
      );
      const [screen, focus, controls, hierarchy, logs] = await Promise.all([
        this.screen.current().catch(() => undefined),
        this.focus.current().catch(() => undefined),
        resolveProofControls(options.controls),
        options.includeHierarchy
          ? this.views.hierarchy().catch((error) => ({ error: String(error) }))
          : undefined,
        options.includeLogs
          ? this.logs.find({ since: 'test-start', limit: 1_000 }).catch((error) => [{ error: String(error) }])
          : undefined,
      ]);

      const hierarchyPath = hierarchy === undefined ? undefined : path.join(proofDirectory, 'hierarchy.json');
      const logsPath = logs === undefined ? undefined : path.join(proofDirectory, 'logs.txt');
      if (hierarchyPath) await fs.writeFile(hierarchyPath, this.serializeArtifact(hierarchy));
      if (logsPath) {
        await fs.writeFile(logsPath, (logs as unknown[]).map(entry => safeStringify(entry)).join('\n'));
      }

      const record: HosannaProofRecord = {
        version: 1,
        testRunId: this.descriptor.testRunId,
        testName: this.currentTestName,
        name,
        description: options.description,
        platform: this.descriptor.platform,
        target: this.descriptor.target,
        appConfig: this.descriptor.appConfig,
        capturedAt: Date.now(),
        screenshotPath: path.relative(this.runArtifactDirectory(), screenshotPath),
        screen,
        focus,
        controls,
        images,
        hierarchyPath: hierarchyPath ? path.relative(this.runArtifactDirectory(), hierarchyPath) : undefined,
        logsPath: logsPath ? path.relative(this.runArtifactDirectory(), logsPath) : undefined,
      };
      await fs.writeFile(path.join(proofDirectory, 'proof.json'), this.serializeArtifact(record));
      return record;
    },
  };

  readonly state = {
    apply: async (name: string): Promise<void> => {
      const precondition = this.config.preconditions?.[name];
      if (!precondition) throw new Error(`Unknown Hosanna test precondition "${name}".`);
      await precondition({ hs: this, secrets: this.secrets, services: this.services });
    },
  };

  async pause(milliseconds: number, reason: string): Promise<void> {
    if (!reason.trim()) throw new Error('hs.pause requires a reason.');
    this.recordCommand({ action: 'pause', milliseconds, reason });
    await delay(milliseconds);
  }

  setTestContext(testName: string): void {
    this.currentTestName = testName || 'unnamed-test';
    this.testStartedAt = Date.now();
  }

  async resolveSingleControl(query: ControlQuery): Promise<HosannaControlState> {
    const controls = await this.resolveAllControls(query);
    if (controls.length === 0) throw new Error(`No Hosanna control matched ${JSON.stringify(query)}.`);
    if (controls.length > 1) throw new Error(`${controls.length} Hosanna controls matched ${JSON.stringify(query)}; use a unique id/testId.`);
    const focus = await this.focus.current().catch(() => undefined);
    return {
      ...controls[0],
      isFocused: focus?.id === controls[0].id || focus?._hid === controls[0]._hid,
    };
  }

  async resolveFocusedControl(query: ControlQuery): Promise<HosannaControlState> {
    const [controls, focus] = await Promise.all([
      this.resolveAllControls(query),
      this.focus.current(),
    ]);
    const focused = controls.filter(control =>
      focus?._hid
        ? control._hid === focus._hid
        : control.id === focus?.id,
    );
    if (focused.length === 0) throw new Error(`No focused Hosanna control matched ${JSON.stringify(query)}.`);
    if (focused.length > 1) throw new Error(`${focused.length} focused Hosanna controls matched ${JSON.stringify(query)}; use a unique id/testId.`);
    return { ...focused[0], isFocused: true };
  }

  async resolveAllControls(query: ControlQuery): Promise<HosannaControlState[]> {
    return flattenControls(await this.views.hierarchy()).filter((control) =>
      (query.id === undefined || control.id === query.id) &&
      (query.testId === undefined || control.testId === query.testId || readPath(control, 'state.testId') === query.testId),
    );
  }

  async resolveSingleImage(query: ControlQuery): Promise<HosannaImageState> {
    return this.resolveSingleImageFromRoots(await this.views.hierarchy(), query);
  }

  async diagnosticContext(): Promise<Record<string, unknown>> {
    const [screen, focus, logs] = await Promise.all([
      this.screen.current().catch(() => undefined),
      this.focus.current().catch(() => undefined),
      this.logs.find({ levels: ['warn', 'error'], limit: 20 }).catch(() => []),
    ]);
    return { screen, focus, logs };
  }

  async captureFailureArtifacts(testName: string): Promise<void> {
    const directory = path.join(this.artifactDirectory(), 'failures', sanitizeFilename(testName));
    await fs.mkdir(directory, { recursive: true });
    const [hierarchy, focus, context, logs] = await Promise.all([
      this.views.hierarchy().catch((error) => ({ error: String(error) })),
      this.focus.current().catch((error) => ({ error: String(error) })),
      this.debug.command(RemoteDebugCommand.GetDebugContext).catch((error) => ({ error: String(error) })),
      this.logs.find({ limit: 1_000 }).catch((error) => [{ error: String(error) }]),
    ]);
    await Promise.all([
      fs.writeFile(path.join(directory, 'hierarchy.json'), this.serializeArtifact(hierarchy)),
      fs.writeFile(path.join(directory, 'focus.json'), this.serializeArtifact(focus)),
      fs.writeFile(path.join(directory, 'debug-context.json'), this.serializeArtifact(context)),
      fs.writeFile(path.join(directory, 'logs.txt'), logs.map((entry) => safeStringify(entry)).join('\n')),
      fs.writeFile(path.join(directory, 'commands.jsonl'), this.commandLog.map((entry) => JSON.stringify(entry)).join('\n')),
    ]);
    if (!this.suppressAutomaticScreenshot) {
      await this.screenshot.capture(
        path.join('failures', sanitizeFilename(testName), 'screenshot'),
        { waitForStable: false, settleMs: 0, minIntervalMs: 0 },
      ).catch(() => undefined);
    }
  }

  async close(): Promise<void> {
    this.debuggerClient.close();
    await this.browser?.close();
  }

  private recordCommand(entry: Record<string, unknown>): void {
    const serialized = redactSecrets(safeStringify({ timestamp: Date.now(), ...entry }), this.config.secrets);
    this.commandLog.push(JSON.parse(serialized) as Record<string, unknown>);
  }

  private serializeArtifact(value: unknown): string {
    return redactSecrets(JSON.stringify(value, null, 2), this.config.secrets);
  }

  private requireCapability(capability: keyof HosannaTestSessionDescriptor['capabilities']): void {
    if (!this.descriptor.capabilities[capability]) {
      throw new Error(`Target ${this.descriptor.platform}/${this.descriptor.target} does not support ${capability}.`);
    }
  }

  private async sendTouchSequence(sequence: TouchSequencePayload): Promise<void> {
    const durationMs = sequence.events[sequence.events.length - 1]?.atMs ?? 0;
    const response = await this.debug.command<unknown>(
      RemoteDebugCommand.SendTouchSequence,
      sequence,
      durationMs + 5_000,
    );
    if (
      !response ||
      typeof response !== 'object' ||
      (response as { success?: unknown }).success !== true
    ) {
      const error = response && typeof response === 'object' &&
        typeof (response as { error?: unknown }).error === 'string'
        ? (response as { error: string }).error
        : typeof response === 'string'
          ? response
          : 'Touch sequence did not return a positive acknowledgement';
      throw new Error(error);
    }
  }

  private async browserPage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) return this.page;
    if (!this.descriptor.browserCdpEndpoint) throw new Error('This test session has no owned browser transport.');
    this.browser = await chromium.connectOverCDP(this.descriptor.browserCdpEndpoint);
    const contexts = this.browser.contexts();
    const pages = contexts.flatMap((context) => context.pages());
    const page = pages.find((candidate) => !this.descriptor.url || candidate.url().startsWith(new URL(this.descriptor.url).origin));
    if (!page) throw new Error('The Hosanna test browser page is not available.');
    // The launcher owns native dialog decisions. Without an observer here,
    // Playwright auto-dismisses through this second CDP connection too, racing
    // the launcher and rejecting with "No dialog is showing".
    page.on('dialog', () => {});
    this.page = page;
    return page;
  }

  private async readHostLogs(): Promise<AppLogEntry[]> {
    const paths = [this.descriptor.browserLogPath, this.descriptor.rokuLogPath].filter(
      (value): value is string => Boolean(value),
    );
    const contents = await Promise.all(paths.map(async logPath => {
      try { return await fs.readFile(logPath, 'utf8'); } catch { return ''; }
    }));
    return contents.flatMap(content => content
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try { return [JSON.parse(line) as AppLogEntry]; } catch { return []; }
      }));
  }

  private async prepareScreenshot(options: ScreenshotCaptureOptions): Promise<void> {
    const config = this.config.screenshot;
    const waitForStable = options.waitForStable ?? config?.waitForStable ?? true;
    if (waitForStable) {
      await this.wait.forIdle({
        timeoutMs: options.timeoutMs ?? config?.timeoutMs ?? 10_000,
        intervalMs: options.intervalMs,
        stableMs: options.stableMs ?? config?.stableMs ?? 300,
        description: options.description ?? 'stable app state before screenshot',
      });
    }

    const defaultSettleMs = this.descriptor.target === 'web' ? 150 : 500;
    const defaultMinIntervalMs = this.descriptor.target === 'web' ? 250 : 750;
    const minIntervalMs = options.minIntervalMs ?? config?.minIntervalMs ?? defaultMinIntervalMs;
    const remainingInterval = this.lastScreenshotAt + minIntervalMs - Date.now();
    if (remainingInterval > 0) await delay(remainingInterval);

    const settleMs = options.settleMs ?? config?.settleMs ?? defaultSettleMs;
    if (settleMs > 0) await delay(settleMs);
  }

  private resolveSingleImageFromRoots(
    roots: HosannaControlState[],
    query: ControlQuery,
  ): HosannaImageState {
    const images = flattenControls(roots)
      .filter(control =>
        (query.id === undefined || control.id === query.id) &&
        (query.testId === undefined || control.testId === query.testId || readPath(control, 'state.testId') === query.testId),
      )
      .flatMap(control => {
        const image = imageStateFromControl(control);
        return image ? [image] : [];
      });
    if (images.length === 0) throw new Error(`No Hosanna image matched ${JSON.stringify(query)}.`);
    if (images.length > 1) throw new Error(`${images.length} Hosanna images matched ${JSON.stringify(query)}; use a unique scope/id/testId.`);
    return images[0];
  }

  private async resolveCollectionCellImage(query: CollectionCellImageQuery): Promise<HosannaImageState> {
    const collection = await this.collection.byId(query.collectionId).state();
    const rows = collection.rows.filter(row =>
      (query.rowId === undefined || row.dataSourceRowId === query.rowId) &&
      (query.rowType === undefined || row.dataSourceRowType === query.rowType) &&
      (query.rowSettingsKey === undefined || row.dataSourceSettingsKey === query.rowSettingsKey),
    );
    if (rows.length === 0) throw new Error(`No collection row matched ${JSON.stringify(query)}.`);
    if (rows.length > 1) throw new Error(`${rows.length} collection rows matched ${JSON.stringify(query)}.`);

    const cells = rows[0].cells.filter((cell, arrayIndex) =>
      (query.cellIndex === undefined || cell.index === query.cellIndex || arrayIndex === query.cellIndex) &&
      (query.contentId === undefined || cell.cellContentId === query.contentId || cell.item?.contentId === query.contentId),
    );
    if (cells.length === 0) throw new Error(`No collection cell matched ${JSON.stringify(query)}.`);
    if (cells.length > 1) throw new Error(`${cells.length} collection cells matched ${JSON.stringify(query)}.`);
    const image = this.resolveSingleImageFromRoots(
      [cells[0] as unknown as HosannaControlState],
      query.imageId ? { id: query.imageId } : {},
    );
    const [cellWidth, cellHeight] = Array.isArray(cells[0].cellSize)
      ? cells[0].cellSize
      : [undefined, undefined];
    return {
      ...image,
      width: image.width > 0 ? image.width : numberValue(cellWidth) ?? 0,
      height: image.height > 0 ? image.height : numberValue(cellHeight) ?? 0,
    };
  }

  private rokuClient(requirePassword: boolean): RokuDeviceClient {
    if (!this.descriptor.rokuIp) throw new Error('Roku target is missing its device IP.');
    const envName = this.config.roku?.developerPasswordEnvironmentVariable ?? 'HOSANNA_ROKU_DEV_PASSWORD';
    const password = process.env[envName] ?? process.env.ROKU_DEVPASSWORD ?? process.env.ROKU_DEV_PASSWORD;
    if (requirePassword && !password) throw new Error(`Roku screenshot requires ${envName}.`);
    const client = new RokuDeviceClient();
    client.configure(this.descriptor.rokuIp, password);
    return client;
  }

  private async navigate(params: Record<string, string>): Promise<void> {
    if (this.descriptor.target === 'web') {
      const page = await this.browserPage();
      const next = new URL(this.descriptor.url ?? page.url());
      for (const [key, value] of Object.entries(params)) next.searchParams.set(key, value);
      await page.goto(next.toString(), { timeout: resolveHosannaTestTimeoutMs(this.config) });
      return;
    }
    if (this.descriptor.platform === 'roku') {
      await relaunchRokuTestApp(this.rokuClient(false), this.descriptor.rokuChannelId ?? 'dev', {
        hsTestMode: 'true',
        hsTestRunId: this.descriptor.testRunId,
        hsTestPlatform: this.descriptor.platform,
        ...(this.descriptor.testDebugHost ? { hsTestDebugHost: this.descriptor.testDebugHost } : {}),
        ...(this.descriptor.webAppPort ? { hsTestWebAppPort: String(this.descriptor.webAppPort) } : {}),
        ...(this.descriptor.deviceAppPort ? { hsTestDeviceAppPort: String(this.descriptor.deviceAppPort) } : {}),
        hsTestManagementPort: String(this.descriptor.managementPort),
        ...params,
      });
      return;
    }
    throw new Error(`Deep links are not implemented for ${this.descriptor.platform}/${this.descriptor.target}.`);
  }

  private async waitForTestAppReadyAfterRelaunch(): Promise<void> {
    const deadline = Date.now() + resolveHosannaTestTimeoutMs(this.config);
    let lastStatus = 'not connected';
    while (Date.now() < deadline) {
      try {
        const status = await this.debug.command<HosannaTestStatus>(
          RemoteDebugCommand.GetTestStatus,
          undefined,
          2_000,
        );
        lastStatus = JSON.stringify(status);
        if (isHosannaTestStatusReady(
          status,
          this.descriptor.appId,
          this.descriptor.testRunId,
          this.config.startupReadyPhases,
        )) return;
      } catch (error) {
        lastStatus = String(error);
      }
      await delay(150);
    }
    throw new Error(
      `Timed out waiting for ${this.descriptor.platform} app ${this.descriptor.appId} ` +
      `to reconnect after relaunch. Last status: ${lastStatus}`,
    );
  }

  private debuggerAppId(): string {
    return this.descriptor.debuggerAppId ?? this.descriptor.appId;
  }

  private artifactDirectory(): string {
    return path.join(this.runArtifactDirectory(), `${this.descriptor.platform}-${this.descriptor.target}`);
  }

  private runArtifactDirectory(): string {
    return path.resolve(
      this.config.cwd,
      this.config.artifactDirectory ?? 'test-results',
      this.descriptor.testRunId,
    );
  }
}

async function resolveProofControls(
  controls: Record<string, HosannaControlLocator> | undefined,
): Promise<Record<string, HosannaControlState | { error: string }> | undefined> {
  if (!controls) return undefined;
  const entries = await Promise.all(Object.entries(controls).map(async ([label, locator]) => {
    try {
      return [label, await locator.state()] as const;
    } catch (error) {
      return [label, { error: String(error) }] as const;
    }
  }));
  return Object.fromEntries(entries);
}

async function resolveProofImages(
  images: Record<string, HosannaImageLocator> | undefined,
): Promise<Record<string, HosannaImageState | { error: string }> | undefined> {
  if (!images) return undefined;
  const entries = await Promise.all(Object.entries(images).map(async ([label, image]) => {
    try {
      return [label, await image.waitForLoaded()] as const;
    } catch (error) {
      throw new Error(`Proof image "${label}" was not ready: ${String(error)}`);
    }
  }));
  return Object.fromEntries(entries);
}

function normalizeHierarchy(value: unknown): HosannaControlState[] {
  const unwrapped = unwrapData(value);
  if (Array.isArray(unwrapped)) return unwrapped.filter(isRecord) as HosannaControlState[];
  if (isRecord(unwrapped)) {
    const nested = unwrapped.views ?? unwrapped.children ?? unwrapped.root;
    if (Array.isArray(nested)) return nested.filter(isRecord) as HosannaControlState[];
    return [unwrapped as HosannaControlState];
  }
  return [];
}

function flattenControls(roots: HosannaControlState[]): HosannaControlState[] {
  const result: HosannaControlState[] = [];
  const visit = (control: HosannaControlState): void => {
    result.push(control);
    const childCandidates = [control.children, control._children, readPath(control, 'state.children')];
    for (const candidate of childCandidates) {
      if (Array.isArray(candidate)) {
        for (const child of candidate) if (isRecord(child)) visit(child as HosannaControlState);
      }
    }
  };
  roots.forEach(visit);
  return result;
}

function controlCenter(state: HosannaControlState): { x: number; y: number } {
  const bounds = controlBounds(state);
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

function controlBounds(state: HosannaControlState): { x: number; y: number; width: number; height: number } {
  const x = numberValue(state.x ?? readPath(state, 'state.x') ?? readPath(state, 'state.screenX'));
  const y = numberValue(state.y ?? readPath(state, 'state.y') ?? readPath(state, 'state.screenY'));
  const width = numberValue(state.width ?? readPath(state, 'state.width'));
  const height = numberValue(state.height ?? readPath(state, 'state.height'));
  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    throw new Error(`Control ${state.id ?? state._hid ?? state.name ?? '<unknown>'} has no serializable bounds.`);
  }
  return { x, y, width, height };
}

async function readMaskedRgba(
  imagePath: string,
  masks: Array<{ x: number; y: number; width: number; height: number }>,
): Promise<{ data: Buffer; width: number; height: number }> {
  const result = await sharp(imagePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const data = Buffer.from(result.data);
  for (const mask of masks) {
    const left = Math.max(0, Math.floor(mask.x));
    const top = Math.max(0, Math.floor(mask.y));
    const right = Math.min(result.info.width, Math.ceil(mask.x + mask.width));
    const bottom = Math.min(result.info.height, Math.ceil(mask.y + mask.height));
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const offset = (y * result.info.width + x) * 4;
        data[offset] = 0;
        data[offset + 1] = 0;
        data[offset + 2] = 0;
        data[offset + 3] = 255;
      }
    }
  }
  return { data, width: result.info.width, height: result.info.height };
}

async function replaceScreenshotBaseline(actualPath: string, baselinePath: string): Promise<void> {
  const baselineDirectory = path.dirname(baselinePath);
  const replacementPath = path.join(
    baselineDirectory,
    `.${path.basename(baselinePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  await fs.mkdir(baselineDirectory, { recursive: true });
  try {
    await fs.copyFile(actualPath, replacementPath);
    await fs.rename(replacementPath, baselinePath);
  } finally {
    await fs.rm(replacementPath, { force: true });
  }
}

async function normalizeRokuScreenshotToPng(capturedPath: string, outputPath: string): Promise<void> {
  const replacementPath = path.join(
    path.dirname(outputPath),
    `.${path.basename(outputPath)}.${process.pid}.${randomUUID()}.tmp.png`,
  );
  try {
    await sharp(capturedPath).png().toFile(replacementPath);
    await fs.rename(replacementPath, outputPath);
  } finally {
    await fs.rm(replacementPath, { force: true });
  }
  if (path.resolve(capturedPath) !== path.resolve(outputPath)) {
    await fs.rm(capturedPath, { force: true });
  }
}

function controlEnabled(state: HosannaControlState): boolean | undefined {
  return state.enabled ?? state.canReceiveFocus ?? booleanValue(readPath(state, 'state.enabled'));
}

function imageStateFromControl(control: HosannaControlState): HosannaImageState | undefined {
  const image = asRecord(control.image);
  if (!image) return undefined;
  return {
    id: control.id,
    testId: control.testId ?? stringValue(readPath(control, 'state.testId')),
    uri: stringValue(image.uri) ?? '',
    loadStatus: stringValue(image.loadStatus) ?? 'none',
    visible: control.visible,
    width: numberValue(image.width) ?? numberValue(control.width) ?? 0,
    height: numberValue(image.height) ?? numberValue(control.height) ?? 0,
    loadWidth: numberValue(image.loadWidth) ?? 0,
    loadHeight: numberValue(image.loadHeight) ?? 0,
    bitmapWidth: numberValue(image.bitmapWidth),
    bitmapHeight: numberValue(image.bitmapHeight),
  };
}

export function imageReadinessFailures(
  image: HosannaImageState,
  options: HosannaImageAssertionOptions = {},
): string[] {
  const failures: string[] = [];
  if (!image.uri.trim()) failures.push('uri is empty');
  if (image.loadStatus !== 'ready') failures.push(`loadStatus is ${JSON.stringify(image.loadStatus)}, expected "ready"`);

  const minWidth = options.minWidth ?? 1;
  const minHeight = options.minHeight ?? 1;
  if (image.width < minWidth) failures.push(`rendered width ${image.width} is below ${minWidth}`);
  if (image.height < minHeight) failures.push(`rendered height ${image.height} is below ${minHeight}`);
  if (options.minLoadWidth !== undefined && image.loadWidth < options.minLoadWidth) {
    failures.push(`load width ${image.loadWidth} is below ${options.minLoadWidth}`);
  }
  if (options.minLoadHeight !== undefined && image.loadHeight < options.minLoadHeight) {
    failures.push(`load height ${image.loadHeight} is below ${options.minLoadHeight}`);
  }

  for (const [key, expected] of [
    ['width', options.width],
    ['height', options.height],
    ['loadWidth', options.loadWidth],
    ['loadHeight', options.loadHeight],
  ] as const) {
    if (expected !== undefined && image[key] !== expected) {
      failures.push(`${key} is ${image[key]}, expected ${expected}`);
    }
  }

  if (options.uri !== undefined) {
    let matches: boolean;
    if (options.uri instanceof RegExp) {
      options.uri.lastIndex = 0;
      matches = options.uri.test(image.uri);
    } else {
      matches = image.uri === options.uri;
    }
    if (!matches) failures.push(`uri ${JSON.stringify(image.uri)} does not match ${String(options.uri)}`);
  }
  if (options.requireBitmapSize !== false) {
    if ((image.bitmapWidth ?? 0) <= 0) failures.push(`bitmap width ${image.bitmapWidth ?? 0} is not positive`);
    if ((image.bitmapHeight ?? 0) <= 0) failures.push(`bitmap height ${image.bitmapHeight ?? 0} is not positive`);
  }
  return failures;
}

function unwrapData(value: unknown): unknown {
  if (!isRecord(value)) return value;
  if ('data' in value) return value.data;
  if ('message' in value) return value.message;
  return value;
}

function readPath(value: unknown, propertyPath: string): unknown {
  let current = value;
  for (const part of propertyPath.split('.').filter(Boolean)) {
    if (!isRecord(current)) return undefined;
    current = current[part];
  }
  return current;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function booleanValue(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function redactLogEntry(entry: AppLogEntry, secrets?: SecretDefinitions): AppLogEntry {
  const serialized = redactSecrets(safeStringify(entry), secrets);
  try {
    return JSON.parse(serialized) as AppLogEntry;
  } catch {
    return { ...entry, message: redactSecrets(entry.message, secrets), raw: redactSecrets(entry.raw, secrets) };
  }
}

function safeStringify(value: unknown): string {
  try { return JSON.stringify(value); } catch { return String(value); }
}

function sanitizeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'test';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { RemoteDebugCommand };
