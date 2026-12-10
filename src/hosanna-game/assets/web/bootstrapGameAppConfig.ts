import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { PlatformAppInitializer } from '@hs-src/hosanna-ui/targets/web/app/AppInitializer.web';
import { ConfigurationLoader } from '@hs-src/hosanna-ui/lib/ConfigurationLoader';
import { AppConfig, IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

export interface GameLaunchArgs {
  game?: string;
  appConfig?: string;
  targetProfile?: string;
}

export interface GameBootstrapConfig {
  appConfig: IAppConfig;
  appConfigPath?: string;
  buildConfig?: {
    remoteDebug?: {
      host?: string;
      isEnabled?: boolean;
      webAppServerPort?: number;
      deviceAppServerPort?: number;
      assignPortConnectionTimeoutMs?: number;
    };
    mcp?: {
      isEnabled?: boolean;
    };
  };
}

export function getGameLaunchArgs(search = globalThis.location?.search ?? ''): GameLaunchArgs {
  const params = new URLSearchParams(search);
  return {
    game: params.get('game') ?? undefined,
    appConfig: params.get('appConfig') ?? undefined,
    targetProfile: params.get('targetProfile') ?? undefined,
  };
}

export function bootstrapGameAppConfig(launchArgs: GameLaunchArgs): HsPromise<GameBootstrapConfig> {
  const initializer = new PlatformAppInitializer();
  initializer.createIOCContainer();

  const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice');
  device.configure();

  const appConfig = AppUtils.resolve<AppConfig>('appConfig');
  appConfig.configure();

  const loader = AppUtils.resolve<ConfigurationLoader>('configurationLoader');
  return loader.loadAppConfig(launchArgs).then((config) => {
    appConfig.setConfig(config);
    return {
      appConfig,
      appConfigPath: launchArgs.appConfig,
      buildConfig: loader.loadBuildConfig() as GameBootstrapConfig['buildConfig'],
    } as GameBootstrapConfig;
  });
}
