import { ComponentLibraryArchive } from '../../web/sg/ComponentLibraryArchive';
// hs:exclude-from-platform roku

import type { ISGNComponentLibrary } from '../../common/sg-api';
import { WebSGNode } from './WebSGNode';
import {
  claimWebComponentLibrary,
  getWebComponentLibraryDefinition,
  getWebComponentLibraryScope,
  publishWebComponentLibrary,
  releaseWebComponentLibrary,
} from './WebComponentLibraryRegistry';

/** Loads asset-library archives or explicitly registered browser SDK mocks. */
export class WebSGComponentLibrary extends WebSGNode implements ISGNComponentLibrary {
  private readonly libraryScope = getWebComponentLibraryScope();
  private generation = 0;
  private activeId = '';
  private initialized = false;
  private archive?: ComponentLibraryArchive;

  constructor() {
    super();
    this.customFields.id = '';
    this.customFields.uri = '';
    this.customFields.loadStatus = 'none';
    this.initialized = true;
  }

  override get _subType(): string {
    return 'ComponentLibrary';
  }

  override get id(): string {
    return this.customFields.id ?? '';
  }

  override set id(value: string) {
    this.customFields.id = value;
    if (this.initialized) {
      this.reload();
      this.nodeFieldObserverManager.notifyChange('id', value);
    }
  }

  get uri(): string {
    return this.customFields.uri;
  }

  set uri(value: string) {
    this.customFields.uri = value;
    this.reload();
    this.nodeFieldObserverManager.notifyChange('uri', value);
  }

  get loadStatus(): 'none' | 'loading' | 'ready' | 'failed' {
    return this.customFields.loadStatus;
  }

  override setField(fieldName: string, value: unknown): boolean {
    if (fieldName === 'loadStatus') return false;
    return super.setField(fieldName, value);
  }

  override unmount(): void {
    this.uri = '';
    super.unmount();
  }

  private reload(): void {
    const generation = ++this.generation;
    this.archive?.release();
    releaseWebComponentLibrary(this.libraryScope, this.activeId, this);
    this.activeId = '';
    if (!this.uri) {
      this.setLoadStatus('none');
      return;
    }

    const id = this.id;
    const definition = getWebComponentLibraryDefinition(this.uri);
    if (!definition && /^(https?|pkg|tmp|cachefs):\//i.test(this.uri)) {
      this.archive ??= new ComponentLibraryArchive();
      this.setLoadStatus('loading');
      void this.archive.load(this.uri, id).then(() => {
        if (generation === this.generation) this.setLoadStatus('ready');
      }, error => {
        if (generation !== this.generation) return;
        console.warn('[ComponentLibrary]', String(error));
        this.setLoadStatus('failed');
      });
      return;
    }
    const claimed = claimWebComponentLibrary(this.libraryScope, id, this);
    if (claimed) this.activeId = id;
    this.setLoadStatus('loading');

    // Both success and failure settle asynchronously, allowing consumers to
    // attach observers immediately after setting uri, as on Roku.
    const load = Promise.resolve().then(async () => {
      if (generation !== this.generation) return;
      if (!definition || !claimed) throw new Error('ComponentLibrary mock or namespace unavailable');
      await definition.load?.();
    });
    void load.then(() => {
      if (generation !== this.generation || !definition) return;
      publishWebComponentLibrary(this.libraryScope, id, this, definition.nodes);
      this.setLoadStatus('ready');
    }, () => {
      if (generation !== this.generation) return;
      releaseWebComponentLibrary(this.libraryScope, id, this);
      this.activeId = '';
      this.setLoadStatus('failed');
    });
  }

  private setLoadStatus(value: 'none' | 'loading' | 'ready' | 'failed'): void {
    if (this.loadStatus === value) return;
    this.customFields.loadStatus = value;
    this.nodeFieldObserverManager.notifyChange('loadStatus', value);
  }
}
