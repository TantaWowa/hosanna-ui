import { LiveApp } from '@hs-src/live/LiveApp';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import type { IHosannaScene } from '@hs-src/hosanna-ui/hosanna-api';
import { LiveNode, type DirectTree } from './DirectTree';
import sky from '@hs-src/live/sky.json';

// Just the object factories and globals used by this screen. A missing object
// or a file other than the bundled configuration is a prototype error.
export function mount(tree: DirectTree, createTask: () => unknown) {
  const globals = {};
  const objects = (type: string, kind: string) => {
    switch (type.toLowerCase()) {
      case 'rosgnode':
        return kind === 'AsyncManagerTask' ? createTask() : new LiveNode(tree, kind);
      case 'rotimespan': {
        let mark = performance.now();
        return {
          Mark() { mark = performance.now(); },
          TotalMilliseconds() { return Math.floor(performance.now() - mark); },
        };
      }
      case 'rodatetime': {
        let seconds = Date.now() / 1000;
        return {
          Mark() { seconds = Date.now() / 1000; },
          AsSeconds() { return seconds; },
          FromSeconds(n: number) { seconds = n; },
          ToLocalTime() {},
        };
      }
      case 'roappinfo': case 'roaudioguide': return {};
      case 'rodeviceinfo': return { IsAudioGuideEnabled: () => false };
      default: throw new Error('Unsupported object ' + type);
    }
  };
  Object.assign(globalThis, {
    GetPlatform: () => 'Roku',
    GetGlobalAA: () => globals,
    CreateObject: objects,
    ReadAsciiFile: (path: string) => {
      if (path !== 'pkg:/sky.json') throw new Error('Unexpected synchronous read ' + path);
      return JSON.stringify(sky);
    },
    hs_native_roku: () => {},
    hs_getClassByName: (name: string) => {
      if (name === 'HorizontalRow') return HorizontalRow;
      throw new Error('Unregistered view ' + name);
    },
  });
  const app = new LiveApp(tree.scene as unknown as IHosannaScene);
  app.showScreen();
  return app;
}

export { DirectTree, intern } from './DirectTree';
export { TaskBridge } from '../task/TaskBridge';

export function remoteInput(key: string, held: boolean) {
  const adapter = GetGlobalAA().HS_RokuGlobalInputManager as { onKeyEvent(key: string, held: boolean): boolean };
  adapter.onKeyEvent(key, held);
}
