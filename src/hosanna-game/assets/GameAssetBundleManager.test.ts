import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAssetBundleManager } from './GameAssetBundleManager';

class FakeTimerService {
  private tickables: Array<{ _tick(delta: number): void }> = [];

  registerTickable(tickable: { _tick(delta: number): void }): void {
    this.tickables.push(tickable);
  }

  unregisterTickable(tickable: { _tick(delta: number): void }): void {
    this.tickables = this.tickables.filter((item) => item !== tickable);
  }

  reset(): void {
    this.tickables = [];
  }

  tickUntilIdle(): void {
    let guard = 0;
    while (this.tickables.length > 0 && guard < 20) {
      guard++;
      const tickables = [...this.tickables];
      for (const tickable of tickables) {
        tickable._tick(16);
      }
    }
  }
}

class FakeFileSystem {
  files = new Set<string>();
  renamed: Array<{ from: string; to: string }> = [];

  CreateDirectory(path: string): boolean {
    this.files.add(path);
    return true;
  }

  Delete(path: string): boolean {
    this.files.delete(path);
    return true;
  }

  Exists(path: string): boolean {
    return this.files.has(path);
  }

  Rename(fromPath: string, toPath: string): boolean {
    this.renamed.push({ from: fromPath, to: toPath });
    this.files.delete(fromPath);
    this.files.add(toPath);
    return true;
  }
}

class FakeMessagePort {
  message: unknown;

  GetMessage(): unknown {
    const message = this.message;
    this.message = undefined;
    return message;
  }
}

class FakeUrlTransfer {
  url = '';
  targetPath = '';
  private port: FakeMessagePort | undefined;

  constructor(private readonly descriptorJson: string) {}

  SetCertificatesFile(_path: string): boolean {
    return true;
  }

  SetUrl(url: string): unknown {
    this.url = url;
    return undefined;
  }

  AsyncGetToString(): boolean {
    if (this.port) {
      this.port.message = {
        GetResponseCode: () => 200,
        GetFailureReason: () => '',
        GetString: () => this.descriptorJson,
      };
    }
    return true;
  }

  SetMessagePort(port: unknown): unknown {
    this.port = port as FakeMessagePort;
    return undefined;
  }

  AddHeader(_name: string, _value: string): boolean {
    return true;
  }

  AsyncGetToFile(filename: string): boolean {
    this.targetPath = filename;
    if (this.port) {
      this.port.message = {
        GetResponseCode: () => 200,
        GetFailureReason: () => '',
        GetString: () => '',
      };
    }
    return true;
  }
}

const timerService = new FakeTimerService();

describe('GameAssetBundleManager', () => {
  beforeEach(() => {
    timerService.reset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads bundle assets into cachefs paths before returning ready state', () => {
    const descriptor = JSON.stringify({
      assets: [{
        key: 'tile.floor',
        url: '/asset-bundles/hosanario/images/tile-floor.png',
        fileName: 'tile-floor.png',
        required: false,
      }],
    });
    const fs = new FakeFileSystem();
    const globalAA = {
      __hs_container: { timerService },
      __hs_ioc: { resolve: (key: string) => (key === 'timerService' ? timerService : undefined) },
    };
    const transfers: FakeUrlTransfer[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roFileSystem') return fs;
      if (type === 'roMessagePort') return new FakeMessagePort();
      if (type === 'roTimespan') return { Mark: vi.fn(), TotalMilliseconds: () => 0 };
      if (type === 'roUrlTransfer') {
        const transfer = new FakeUrlTransfer(descriptor);
        transfers.push(transfer);
        return transfer;
      }
      throw new Error(`Unexpected CreateObject ${type}`);
    }));
    vi.stubGlobal('ReadAsciiFile', vi.fn(() => ''));
    vi.stubGlobal('WriteAsciiFile', vi.fn((path: string) => {
      fs.files.add(path);
      return true;
    }));
    vi.stubGlobal('GetGlobalAA', vi.fn(() => globalAA));
    vi.stubGlobal('SetGlobalAA', vi.fn());

    const promise = new GameAssetBundleManager('http://192.0.2.30:5170').loadBundleState('hosanario');
    timerService.tickUntilIdle();

    return promise.then((state) => {
      expect(state.state).toBe('ready');
      expect(state.manifest).toBeDefined();
      const manifest = state.manifest!;
      expect(manifest.assets['tile.floor'].path).toBe('cachefs:/hosanna-assets/hosanario/tile-floor.png');
      expect(manifest.readyKeys).toEqual(['tile.floor']);
      expect(transfers[0].url).toBe('http://192.0.2.30:5170/asset-bundles/hosanario/asset-bundle.json');
      expect(transfers[1].url).toBe('http://192.0.2.30:5170/asset-bundles/hosanario/images/tile-floor.png');
      expect(fs.renamed).toEqual([{
        from: 'cachefs:/hosanna-assets/hosanario/tile-floor.png.partial',
        to: 'cachefs:/hosanna-assets/hosanario/tile-floor.png',
      }]);
    });
  });

  it('persists remote descriptors next to downloaded bundle assets', () => {
    const descriptor = JSON.stringify({
      bundleId: 'hosanario',
      version: 'v1',
      assets: [{
        key: 'tile.floor',
        url: '/asset-bundles/hosanario/images/tile-floor.png',
        fileName: 'tile-floor.png',
      }],
    });
    const fs = new FakeFileSystem();
    const writtenFiles: Record<string, string> = {};
    const transfers: FakeUrlTransfer[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roFileSystem') return fs;
      if (type === 'roMessagePort') return new FakeMessagePort();
      if (type === 'roTimespan') return { Mark: vi.fn(), TotalMilliseconds: () => 0 };
      if (type === 'roUrlTransfer') {
        const transfer = new FakeUrlTransfer(descriptor);
        transfers.push(transfer);
        return transfer;
      }
      throw new Error(`Unexpected CreateObject ${type}`);
    }));
    vi.stubGlobal('ReadAsciiFile', vi.fn((path: string) => writtenFiles[path] ?? ''));
    vi.stubGlobal('WriteAsciiFile', vi.fn((path: string, text: string) => {
      writtenFiles[path] = text;
      fs.files.add(path);
      return true;
    }));
    vi.stubGlobal('GetGlobalAA', vi.fn(() => ({
      __hs_container: { timerService },
      __hs_ioc: { resolve: (key: string) => (key === 'timerService' ? timerService : undefined) },
    })));
    vi.stubGlobal('SetGlobalAA', vi.fn());

    const promise = new GameAssetBundleManager('http://192.0.2.30:5170').loadBundleState('hosanario', 'v1');
    timerService.tickUntilIdle();

    return promise.then((state) => {
      expect(state.state).toBe('ready');
      expect(writtenFiles['cachefs:/hosanna-assets/hosanario/_bundle.json']).toContain('"version":"v1"');
      expect(transfers.map((transfer) => transfer.url)).toEqual([
        'http://192.0.2.30:5170/asset-bundles/hosanario/asset-bundle.json',
        'http://192.0.2.30:5170/asset-bundles/hosanario/images/tile-floor.png',
      ]);
    });
  });

  it('uses a matching cached descriptor and existing files without a descriptor request', () => {
    const cachedDescriptor = JSON.stringify({
      bundleId: 'hosanario',
      version: 'v1',
      assets: [{
        key: 'tile.floor',
        url: '/asset-bundles/hosanario/images/tile-floor.png',
        fileName: 'tile-floor.png',
      }],
    });
    const fs = new FakeFileSystem();
    fs.files.add('cachefs:/hosanna-assets/hosanario/_bundle.json');
    fs.files.add('cachefs:/hosanna-assets/hosanario/tile-floor.png');
    const transfers: FakeUrlTransfer[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roFileSystem') return fs;
      if (type === 'roMessagePort') return new FakeMessagePort();
      if (type === 'roTimespan') return { Mark: vi.fn(), TotalMilliseconds: () => 0 };
      if (type === 'roUrlTransfer') {
        const transfer = new FakeUrlTransfer('{"assets":[]}');
        transfers.push(transfer);
        return transfer;
      }
      throw new Error(`Unexpected CreateObject ${type}`);
    }));
    vi.stubGlobal('ReadAsciiFile', vi.fn((path: string) => (
      path === 'cachefs:/hosanna-assets/hosanario/_bundle.json' ? cachedDescriptor : ''
    )));
    vi.stubGlobal('WriteAsciiFile', vi.fn(() => true));
    vi.stubGlobal('GetGlobalAA', vi.fn(() => ({
      __hs_container: { timerService },
      __hs_ioc: { resolve: (key: string) => (key === 'timerService' ? timerService : undefined) },
    })));
    vi.stubGlobal('SetGlobalAA', vi.fn());

    const promise = new GameAssetBundleManager('http://192.0.2.30:5170').loadBundleState('hosanario', 'v1');
    timerService.tickUntilIdle();

    return promise.then((state) => {
      expect(state.state).toBe('ready');
      expect(state.manifest?.readyKeys).toEqual(['tile.floor']);
      expect(state.manifest?.assets['tile.floor'].fromCache).toBe(true);
      expect(transfers).toEqual([]);
    });
  });

  it('fetches and downloads assets when cached descriptor version is stale', () => {
    const cachedDescriptor = JSON.stringify({
      bundleId: 'hosanario',
      version: 'v1',
      assets: [{
        key: 'tile.floor',
        url: '/asset-bundles/hosanario/images/tile-floor.png',
        fileName: 'tile-floor.png',
      }],
    });
    const remoteDescriptor = JSON.stringify({
      bundleId: 'hosanario',
      version: 'v2',
      assets: [{
        key: 'tile.floor',
        url: '/asset-bundles/hosanario/images/tile-floor.png',
        fileName: 'tile-floor.png',
      }],
    });
    const fs = new FakeFileSystem();
    const writtenFiles: Record<string, string> = {
      'cachefs:/hosanna-assets/hosanario/_bundle.json': cachedDescriptor,
    };
    fs.files.add('cachefs:/hosanna-assets/hosanario/_bundle.json');
    fs.files.add('cachefs:/hosanna-assets/hosanario/tile-floor.png');
    const transfers: FakeUrlTransfer[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roFileSystem') return fs;
      if (type === 'roMessagePort') return new FakeMessagePort();
      if (type === 'roTimespan') return { Mark: vi.fn(), TotalMilliseconds: () => 0 };
      if (type === 'roUrlTransfer') {
        const transfer = new FakeUrlTransfer(remoteDescriptor);
        transfers.push(transfer);
        return transfer;
      }
      throw new Error(`Unexpected CreateObject ${type}`);
    }));
    vi.stubGlobal('ReadAsciiFile', vi.fn((path: string) => writtenFiles[path] ?? ''));
    vi.stubGlobal('WriteAsciiFile', vi.fn((path: string, text: string) => {
      writtenFiles[path] = text;
      fs.files.add(path);
      return true;
    }));
    vi.stubGlobal('GetGlobalAA', vi.fn(() => ({
      __hs_container: { timerService },
      __hs_ioc: { resolve: (key: string) => (key === 'timerService' ? timerService : undefined) },
    })));
    vi.stubGlobal('SetGlobalAA', vi.fn());

    const promise = new GameAssetBundleManager('http://192.0.2.30:5170').loadBundleState('hosanario', 'v2');
    timerService.tickUntilIdle();

    return promise.then((state) => {
      expect(state.state).toBe('ready');
      expect(state.manifest?.version).toBe('v2');
      expect(state.manifest?.downloadedKeys).toEqual(['tile.floor']);
      expect(writtenFiles['cachefs:/hosanna-assets/hosanario/_bundle.json']).toContain('"version":"v2"');
      expect(transfers.map((transfer) => transfer.url)).toEqual([
        'http://192.0.2.30:5170/asset-bundles/hosanario/asset-bundle.json',
        'http://192.0.2.30:5170/asset-bundles/hosanario/images/tile-floor.png',
      ]);
    });
  });
});
