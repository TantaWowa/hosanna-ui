import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { addWebGlobals } from './sg-global-functions-web';
import { registerWebComponentLibrary } from './WebComponentLibraryRegistry';
import { WebSGComponentLibrary } from './WebSGComponentLibrary';
import { WebSGNode } from './WebSGNode';

const archive = vi.hoisted(() => ({ load: vi.fn(), release: vi.fn() }));
vi.mock('../../web/sg/ComponentLibraryArchive', () => ({
  ComponentLibraryArchive: class { load = archive.load; release = archive.release; },
  getArchiveComponentLibraryNodeFactory: () => undefined,
}));

class Tracker extends WebSGNode {
  @sgField event = '';
  @sgField count = 0;

  override CallFunc(name: string, ...args: unknown[]): unknown {
    if (name !== 'track') return undefined;
    this.event = String(args[0]);
    return ++this.count;
  }
}

function terminal(library: WebSGComponentLibrary): Promise<string> {
  return new Promise(resolve => {
    library.observeFieldScoped('loadStatus', () => {
      if (library.loadStatus === 'ready' || library.loadStatus === 'failed') resolve(library.loadStatus);
    });
  });
}

describe('browser ComponentLibrary consumption', () => {
  let removeMock: (() => void) | undefined;

  beforeEach(() => {
    archive.load.mockReset().mockResolvedValue(undefined);
    archive.release.mockReset();
    addWebGlobals();
    const scope = {};
    vi.stubGlobal('GetGlobalAA', () => scope);
  });

  afterEach(() => {
    removeMock?.();
    removeMock = undefined;
    vi.unstubAllGlobals();
  });

  function register(load?: () => void | Promise<void>): void {
    removeMock = registerWebComponentLibrary('mock://analytics', { nodes: { Tracker }, load });
  }

  function create(id = 'Analytics'): WebSGComponentLibrary {
    const library = CreateObject<WebSGComponentLibrary>('roSGNode', 'ComponentLibrary');
    library.id = id;
    return library;
  }

  it('loads asynchronously and exposes fields, callFunc, observers and independent instances', async () => {
    register();
    const library = create();
    const states: string[] = [];
    library.observeFieldScoped('loadStatus', () => states.push(library.loadStatus));
    expect(library.subtype()).toBe('ComponentLibrary');
    expect(library.loadStatus).toBe('none');
    expect(library.getFields()).toEqual(expect.arrayContaining(['id', 'uri', 'loadStatus']));
    expect(library.getField('id')).toBe('Analytics');
    library.setField('uri', 'mock://analytics');
    expect(library.loadStatus).toBe('loading');
    expect(() => CreateObject('roSGNode', 'Analytics:Tracker')).toThrow('No constructor');
    expect(await terminal(library)).toBe('ready');

    const first = CreateObject<Tracker>('roSGNode', 'ANALYTICS:tracker');
    const second = CreateObject<Tracker>('roSGNode', 'Analytics:Tracker');
    const events: string[] = [];
    first.observeFieldScoped('event', () => events.push(first.event));
    expect(first.callFunc('track', 'screen_view')).toBe(1);
    expect(first.getField('event')).toBe('screen_view');
    expect(events).toEqual(['screen_view']);
    expect(second.count).toBe(0);
    expect(states).toEqual(['loading', 'ready']);
    expect(library.setField('loadStatus', 'failed')).toBe(false);
    expect(library.loadStatus).toBe('ready');
  });

  it('fails unknown URIs without downloading and can retry on the same loader', async () => {
    register();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const library = create();
    library.uri = 'mock://missing';
    expect(await terminal(library)).toBe('failed');
    expect(fetch).not.toHaveBeenCalled();
    library.uri = 'mock://analytics';
    expect(await terminal(library)).toBe('ready');
    expect(CreateObject('roSGNode', 'Analytics:Tracker')).toBeInstanceOf(Tracker);
  });

  it.each(['https://assets.test/library', 'pkg:/default-bundle'])('loads archive URI %s without requiring an extension', async uri => {
    const library = create();
    library.uri = uri;
    expect(await terminal(library)).toBe('ready');
    expect(archive.load).toHaveBeenCalledWith(uri, 'Analytics');
    library.unmount();
    expect(library.loadStatus).toBe('none');
    expect(archive.release).toHaveBeenCalled();
  });

  it('releases a mock namespace on unmount and ignores the pending completion', async () => {
    let complete!: () => void;
    register(() => new Promise<void>(resolve => { complete = resolve; }));
    const first = create();
    first.uri = 'mock://analytics';
    await Promise.resolve();
    first.unmount();
    complete();
    await Promise.resolve();
    expect(first.loadStatus).toBe('none');
    removeMock?.();
    register();
    const second = create();
    second.uri = 'mock://analytics';
    expect(await terminal(second)).toBe('ready');
  });

  it('turns synchronous throws and rejected setup into failed loads', async () => {
    let attempt = 0;
    register(() => {
      if (++attempt === 1) throw new Error('setup failed');
      return Promise.reject(new Error('download failed'));
    });
    const library = create();
    library.uri = 'mock://analytics';
    expect(await terminal(library)).toBe('failed');
    library.uri = 'mock://analytics';
    expect(await terminal(library)).toBe('failed');
    expect(() => CreateObject('roSGNode', 'Analytics:Tracker')).toThrow();
  });

  it('does not publish stale exports after a pending load is replaced or cleared', async () => {
    let resolveLoad: () => void = () => {};
    register(() => new Promise<void>(resolve => { resolveLoad = resolve; }));
    const library = create();
    library.uri = 'mock://analytics';
    await Promise.resolve();
    library.uri = 'mock://missing';
    expect(await terminal(library)).toBe('failed');
    resolveLoad();
    await Promise.resolve();
    await Promise.resolve();
    expect(library.loadStatus).toBe('failed');
    expect(() => CreateObject('roSGNode', 'Analytics:Tracker')).toThrow();

    library.uri = 'mock://analytics';
    await Promise.resolve();
    library.uri = '';
    resolveLoad();
    await Promise.resolve();
    await Promise.resolve();
    expect(library.loadStatus).toBe('none');
    expect(() => CreateObject('roSGNode', 'Analytics:Tracker')).toThrow();
  });

  it('protects a namespace from a second loader and releases only its own exports', async () => {
    register();
    const first = create();
    first.uri = 'mock://analytics';
    expect(await terminal(first)).toBe('ready');
    const duplicate = create('analytics');
    duplicate.uri = 'mock://analytics';
    expect(await terminal(duplicate)).toBe('failed');
    duplicate.uri = '';
    expect(CreateObject('roSGNode', 'Analytics:Tracker')).toBeInstanceOf(Tracker);
    first.uri = '';
    expect(() => CreateObject('roSGNode', 'Analytics:Tracker')).toThrow();
    duplicate.uri = 'mock://analytics';
    expect(await terminal(duplicate)).toBe('ready');
  });

  it('supports id assignment after uri and moves exports when the id changes', async () => {
    register();
    const library = create('');
    library.uri = 'mock://analytics';
    library.id = 'First';
    expect(await terminal(library)).toBe('ready');
    library.id = 'Second';
    expect(() => CreateObject('roSGNode', 'First:Tracker')).toThrow();
    expect(await terminal(library)).toBe('ready');
    expect(CreateObject('roSGNode', 'Second:Tracker')).toBeInstanceOf(Tracker);
  });

  it('keeps loaded namespaces local to the app scene', async () => {
    register();
    const scene = {};
    vi.stubGlobal('GetGlobalAA', () => ({ scene }));
    const library = create();
    library.uri = 'mock://analytics';
    expect(await terminal(library)).toBe('ready');
    vi.stubGlobal('GetGlobalAA', () => ({ scene }));
    expect(CreateObject('roSGNode', 'Analytics:Tracker')).toBeInstanceOf(Tracker);
    vi.stubGlobal('GetGlobalAA', () => ({ scene: {} }));
    expect(() => CreateObject('roSGNode', 'Analytics:Tracker')).toThrow();
  });

  it('allows one SDK under two namespaces and resolves createChild through the same registry', async () => {
    register();
    const first = create('First');
    const second = create('Second');
    first.uri = 'mock://analytics';
    second.uri = 'mock://analytics';
    expect(await Promise.all([terminal(first), terminal(second)])).toEqual(['ready', 'ready']);
    const parent = CreateObject<WebSGNode>('roSGNode', 'Node');
    const child = parent.createChild<Tracker>('Second:Tracker');
    expect(child).toBeInstanceOf(Tracker);
    expect(child.getParent()).toBe(parent);
    first.uri = '';
    expect(() => CreateObject('roSGNode', 'First:Tracker')).toThrow();
    expect(CreateObject('roSGNode', 'Second:Tracker')).toBeInstanceOf(Tracker);
    expect(() => CreateObject('roSGNode', 'Second:Missing')).toThrow();
  });

  it('rejects invalid and duplicate mock registrations and permits explicit replacement', () => {
    expect(() => registerWebComponentLibrary('', { nodes: { Tracker } })).toThrow();
    expect(() => registerWebComponentLibrary('bad', { nodes: { 'A:B': Tracker } })).toThrow();
    expect(() => registerWebComponentLibrary('bad', { nodes: { Tracker, tracker: Tracker } })).toThrow();
    register();
    expect(() => register()).toThrow();
    removeMock?.();
    register();
  });
});
