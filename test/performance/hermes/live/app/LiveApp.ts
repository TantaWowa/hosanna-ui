import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformAppInitializer } from '@hs-platform/PlatformAppInitializer';
import { InputAdapterManager } from '@hs-src/hosanna-ui/lib/input/InputAdapterManager';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import { AsyncCommandHandler } from '@hs-src/hosanna-ui/async/AsyncCommandHandler';
import { LiveScreenView } from './LiveScreen';

// The two hosts enter the same screen without launching the performance suite,
// remote debugger, splash, dialogs or media services.
export class LiveApp extends BaseApp {
  screen?: LiveScreenView;
  loaded = false;

  override begin(): void {
    this.renderer = this.scene;
    GetGlobalAA().scene = this.scene;
    const initializer = new PlatformAppInitializer();
    const container = initializer.createIOCContainer();
    container.register('app', this);
    container.register('rootView', this);
    GetGlobalAA().app = this;
    this.assignBaseIOCServices();
    this.systemService = AppUtils.resolve('systemService');
    this.timerService = AppUtils.resolve('timerService');
    this.appConfig.configure();
    this.appConfig.setConfig(JSON.parse(ReadAsciiFile('pkg:/sky.json')));
    const input = new InputAdapterManager();
    container.register('inputAdapterManager', input);
    initializer.registerInputAdapters(input, this);
    AppUtils.resolve<AsyncCommandHandler>('asyncCommandHandler').start({ default: 1 });
    this.isLoopRunning = true;
  }

  showScreen(): void {
    const screen = this.instancePool.get<LiveScreenView>('LiveScreenView', LiveScreenView);
    screen.recycle({ id: 'nightSky' });
    this.screen = screen;
    this.rootView = screen;
    this.addChild(screen, this);
    screen.isPresented = true;
    screen.onAppear();
    this.viewManager.forceInvalidateViewState(screen);
    this.focusManager.setFocus(screen, true);
    new FileManager().readFile({ path: 'pkg:/live-title.txt' }).then(result => {
      if (this.screen === screen) {
        this.loaded = result.success && !!result.text;
        screen.heading = result.text ?? 'Task read failed';
      }
    });
  }

  advance(delta: number): void {
    this.tick(delta);
  }

  closeScreen(): void {
    const screen = this.screen;
    if (!screen) return;
    this.screen = undefined;
    this.rootView = undefined;
    this.focusManager.focusedView = undefined;
    this.removeChild(screen);
    this.removeSubView(screen);
    screen.release();
    this.loaded = false;
  }
}
