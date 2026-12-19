import { PlatformAppInitializer as RokuInitializer } from '@hs-src/hosanna-ui/targets/roku/app/AppInitializer.roku';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { RokuRemoteInputAdapter } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import type { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import type { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import type { IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { FrameClock } from './FrameClock.mts';
import type { IFontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { AppConfig, type IStyleDictionary, type ThemeFontValue } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { SceneNode } from './DirectTree.mts';
import { RendererViewManager } from './RendererViewManager.mts';

declare const hosannaPackagedFontKeys: readonly string[];

// The opt-in layer inherits the Roku service map. The host owns the one
// transaction clock and supplies it before the app constructs its widgets.
function attachClock() {
  const clock = GetGlobalAA().frameClock as FrameClock;
  const timers = AppUtils.resolve<TimerService>('timerService');
  timers.frameClock = clock;
  AppUtils.resolve<ViewManager>('viewManager').frameClock = clock;
  clock.timers = timers;
  return clock;
}

// A downloaded theme can replace the packaged fonts during launch. Give
// SceneGraph the resolved files in the config transaction, before the first
// view asks for synchronous label bounds. Never issue a network request here.
class RendererConfig extends AppConfig {
  private readonly themeFonts = new Set<SceneNode>();

  override setConfig(config: IStyleDictionary) {
    super.setConfig(config);
    for (const font of this.themeFonts) font.forgetFont();
    this.themeFonts.clear();
    if (!(config?.theme as IStyleDictionary | undefined)?.fonts) return;
    const fonts = AppUtils.resolve<IFontManager>('fontManager');
    const styles = this.get<Record<string, ThemeFontValue>>('theme.fonts');
    for (const [name, value] of Object.entries(styles ?? {})) {
      const uri = typeof value === 'string' ? value : value?.uri;
      if (!uri || !/^(cachefs|tmp):\//i.test(uri)) continue;
      const font = fonts.getFontWithKey('theme.fonts.' + name);
      if (font instanceof SceneNode) {
        this.themeFonts.add(font);
        font.rememberFont();
      }
    }
  }
}

export class PlatformAppInitializer extends RokuInitializer {
  protected override getPlatformSpecificServices() {
    return [
      ...super.getPlatformSpecificServices(),
      { key: 'appConfig', clazz: RendererConfig },
      { key: 'viewManager', func: () => new RendererViewManager((GetGlobalAA().scene as unknown as SceneNode).tree) },
    ];
  }

  override beforePlatformLaunch() {
    attachClock();
    const fonts = AppUtils.resolve<IFontManager>('fontManager');
    for (const key of hosannaPackagedFontKeys) {
      const font = fonts.getFontWithKey(key);
      if (font instanceof SceneNode) font.rememberFont();
    }
  }

  override registerInputAdapters(manager: IInputAdapterManager) {
    const remote = new RokuRemoteInputAdapter();
    remote.frameClock = attachClock();
    manager.registerAdapter(remote);
  }
}
