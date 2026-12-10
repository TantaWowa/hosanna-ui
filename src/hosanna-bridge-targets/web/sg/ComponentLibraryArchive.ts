// hs:exclude-from-platform roku
import { unzipSync, strFromU8 } from 'fflate';
import crc32 from 'crc/calculators/crc32';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { createPortPromise } from '@hs-src/hosanna-bridge-core/Promises';
import type { IHosannaFileSystem } from '@hs-src/hosanna-bridge-core/api';
import type { ISGROMessagePort, ISGROURLEvent, ISGROUrlTransfer } from '@hs-src/hosanna-bridge-core/brs-api';
import type { AssetBundleExtractionRequest, AssetBundleExtractionResult } from '@hs-src/hosanna-bridge-core/assets/AssetBundleTypes';
import { VirtualSGNode } from './VirtualSGNode';

interface ArchiveDescriptor {
  schemaVersion: number;
  version: string;
  assets: Array<{ fileName: string; size: number; crc32: number }>;
}

const scopes = new WeakMap<object, Map<string, ComponentLibraryArchive>>();
let downloadId = 0;

function scope(): object {
  let current = GetGlobalAA();
  while (current.__hs_parent_aa) current = current.__hs_parent_aa;
  return current;
}
function safeRelative(path: string): boolean {
  return !!path && !path.includes('\\') && !path.includes(':') && path.split('/').every(part => !!part && part !== '.' && part !== '..');
}

/** Private mounted archive. Its files are visible only to its exported extraction Task. */
export class ComponentLibraryArchive {
  private files?: Record<string, Uint8Array>;
  private descriptor?: ArchiveDescriptor;
  private readonly fileSystem = AppUtils.resolve<IHosannaFileSystem>('fileSystem');
  private readonly libraryScope = scope();
  private id = '';
  private generation = 0;
  private cancelDownload?: () => void;

  async load(uri: string, id: string): Promise<void> {
    this.release();
    const generation = this.generation;
    if (!id || id.includes(':')) throw new Error('Invalid ComponentLibrary id');
    let libraries = scopes.get(this.libraryScope);
    if (!libraries) { libraries = new Map(); scopes.set(this.libraryScope, libraries); }
    const key = id.toLowerCase();
    if (libraries.has(key)) throw new Error('ComponentLibrary namespace occupied');
    this.id = key;
    libraries.set(key, this);
    const temporary = `tmp:/hosanna-component-library-${++downloadId}.zip`;
    let transfer: ISGROUrlTransfer | undefined;
    let cancelDownload: (() => void) | undefined;
    try {
      let bytes: Uint8Array | null | undefined;
      if (/^(pkg|tmp|cachefs):\//.test(uri)) {
        bytes = this.fileSystem.readBytes?.(uri);
      } else {
        transfer = CreateObject<ISGROUrlTransfer>('roUrlTransfer');
        const port = CreateObject<ISGROMessagePort>('roMessagePort');
        transfer.SetCertificatesFile('common:/certs/ca-bundle.crt');
        transfer.SetMessagePort(port);
        transfer.SetUrl(uri);
        if (!transfer.AsyncGetToFile(temporary)) throw new Error('ComponentLibrary download did not start');
        const event = await new Promise<ISGROURLEvent>((resolve, reject) => {
          cancelDownload = () => {
            transfer!.AsyncCancel();
            reject(new Error('ComponentLibrary load cancelled'));
          };
          this.cancelDownload = cancelDownload;
          createPortPromise<ISGROURLEvent>(port, 30000).then(resolve, reject);
        });
        if (event.GetResponseCode() < 200 || event.GetResponseCode() >= 300) throw new Error(`ComponentLibrary HTTP ${event.GetResponseCode()}: ${event.GetFailureReason()}`);
        bytes = this.fileSystem.readBytes?.(temporary);
      }
      if (generation !== this.generation) throw new Error('ComponentLibrary load cancelled');
      if (!bytes || bytes.length > 64 * 1024 * 1024) throw new Error('ComponentLibrary ZIP missing or exceeds 64 MiB');
      let expandedSize = 0;
      const files = unzipSync(bytes, { filter: entry => {
        if (entry.name.endsWith('/')) return false;
        expandedSize += entry.originalSize;
        if (!safeRelative(entry.name) || expandedSize > 128 * 1024 * 1024) throw new Error('Invalid ComponentLibrary ZIP entry or expanded size');
        return true;
      } });
      const descriptorBytes = files['hosanna-assets.json'];
      if (!descriptorBytes) throw new Error('ComponentLibrary has no hosanna-assets.json');
      const descriptor = JSON.parse(strFromU8(descriptorBytes)) as ArchiveDescriptor;
      if (descriptor.schemaVersion !== 1 || !descriptor.version || !Array.isArray(descriptor.assets)) throw new Error('Invalid ComponentLibrary asset descriptor');
      this.files = files;
      this.descriptor = descriptor;
    } catch (error) {
      if (generation === this.generation) this.release();
      throw error;
    } finally {
      transfer?.AsyncCancel();
      if (this.cancelDownload === cancelDownload) this.cancelDownload = undefined;
      this.fileSystem.deleteFile(temporary);
    }
  }

  release(): void {
    this.generation++;
    const cancelDownload = this.cancelDownload;
    this.cancelDownload = undefined;
    cancelDownload?.();
    const libraries = scopes.get(this.libraryScope);
    if (libraries?.get(this.id) === this) libraries.delete(this.id);
    this.files = undefined;
    this.descriptor = undefined;
  }

  extract(request: AssetBundleExtractionRequest): AssetBundleExtractionResult {
    const partials: string[] = [];
    try {
      if (!this.files || !this.descriptor || request.version !== this.descriptor.version) throw new Error('ComponentLibrary version mismatch or unloaded');
      for (const file of request.files) {
        if (!safeRelative(file.source) || !/^(cachefs|tmp):\//.test(file.destination) || !safeRelative(file.destination.substring(file.destination.indexOf(':/') + 2))) throw new Error('Invalid extraction path');
        const entry = this.descriptor.assets.find(asset => asset.fileName === file.source);
        const bytes = this.files[file.source];
        if (!entry || entry.size !== file.size || entry.crc32 !== file.crc32 || !bytes || bytes.length !== file.size || (crc32(bytes) | 0) !== file.crc32) throw new Error(`ComponentLibrary integrity failed: ${file.source}`);
      }
      for (const file of request.files) {
        const partial = file.destination + '.partial';
        partials.push(partial);
        if (!this.fileSystem.writeBytes?.(partial, this.files[file.source], contentType(file.source))) throw new Error(`ComponentLibrary write failed: ${file.destination}`);
      }
      for (const file of request.files) {
        this.fileSystem.deleteFile(file.destination);
        if (!this.fileSystem.renameFile(file.destination + '.partial', file.destination)) throw new Error(`ComponentLibrary rename failed: ${file.destination}`);
      }
      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    } finally {
      for (const partial of partials) this.fileSystem.deleteFile(partial);
    }
  }
}

function contentType(path: string): string {
  const extension = path.split('.').pop()?.toLowerCase();
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', ttf: 'font/ttf', otf: 'font/otf', json: 'application/json' } as Record<string, string>)[extension ?? ''] ?? 'application/octet-stream';
}

export function getArchiveComponentLibraryNodeFactory(subtype: string): (new () => VirtualSGNode) | undefined {
  const [id, name, extra] = subtype.toLowerCase().split(':');
  if (extra || name !== 'extractassets') return undefined;
  const archive = scopes.get(scope())?.get(id);
  if (!archive) return undefined;
  return class extends VirtualSGNode {
    private runGeneration = 0;
    override get _subType(): string { return 'Task'; }
    override render(): void {}
    override mount(): void {}
    override unmount(): void { this.runGeneration++; }
    constructor() {
      super();
      this.customFields.request = undefined;
      this.customFields.result = undefined;
    }
    get control(): string { return this.customFields.control ?? 'stop'; }
    set control(value: string) {
      this.customFields.control = value;
      const generation = ++this.runGeneration;
      if (value.toLowerCase() !== 'run') return;
      void Promise.resolve().then(() => {
        if (generation !== this.runGeneration) return;
        const result = archive.extract(this.customFields.request);
        this.customFields.result = result;
        this.nodeFieldObserverManager.notifyChange('result', result);
      });
    }
    get request(): AssetBundleExtractionRequest { return this.customFields.request; }
    set request(value: AssetBundleExtractionRequest) { this.customFields.request = value; }
    get result(): AssetBundleExtractionResult { return this.customFields.result; }
  };
}
