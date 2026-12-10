import { afterEach, describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { WebFileSystem } from '@hs-src/hosanna-bridge-targets/web/device/WebFileSystem';
import { addWebGlobals, createWebTaskGlobalAA, runWithGlobalAA } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { PlatformTaskAppInitializer } from './TaskAppInitializer.web';

vi.unmock('@hs-platform/PlatformTaskAppInitializer');

describe('web Task filesystem ownership', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__hosannaWebFileSystem;
  });

  it('shares files and version markers with the app when a Task starts before its lazy filesystem', () => {
    addWebGlobals();
    const appAA = GetGlobalAA();
    const app = new IoCContainer([{ key: 'fileSystem', clazz: WebFileSystem }]);
    const taskAA = createWebTaskGlobalAA('asset-task', appAA);
    const task = runWithGlobalAA(taskAA, () => new PlatformTaskAppInitializer().createIOCContainer());
    const appFiles = app.resolve<WebFileSystem>('fileSystem');
    const taskFiles = task.resolve<WebFileSystem>('fileSystem');
    expect(taskFiles).toBe(appFiles);
    taskFiles.writeFile('cachefs:/hosanna-assets/theme/_version', 'v1');
    expect(appFiles.readFile('cachefs:/hosanna-assets/theme/_version')).toBe('v1');
    appFiles.writeBytes('cachefs:/hosanna-assets/theme/font.ttf', new Uint8Array([1, 2, 3]));
    expect(taskFiles.readBytes('cachefs:/hosanna-assets/theme/font.ttf')).toEqual(new Uint8Array([1, 2, 3]));
  });
});
