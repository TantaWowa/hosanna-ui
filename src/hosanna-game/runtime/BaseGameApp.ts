import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import type { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { GameAssetBundleManager } from '../assets/GameAssetBundleManager';
import { GameTextToSpeechManager } from './GameTextToSpeechManager';

export interface BaseGameAppOptions {
  assetBaseUrl: string;
  createSystemService: () => ISystemService;
  createTextToSpeechManager?: () => GameTextToSpeechManager;
  createAssetBundleManager?: (assetBaseUrl: string) => GameAssetBundleManager;
}

class GameServiceContainer {
  private services: Record<string, unknown> = {};

  constructor() {
    const hsGlobal = GetGlobalAA() as { __hs_container?: Record<string, unknown>; __hs_ioc?: unknown };
    hsGlobal.__hs_container = this.services;
    hsGlobal.__hs_ioc = this;
  }

  register(key: string, service: unknown): void {
    this.services[key] = service;
  }

  resolve<T>(key: string): T {
    const service = this.services[key] as T | undefined;
    if (!service) {
      throw new Error(`Service not found: ${key}`);
    }
    return service;
  }
}

export class BaseGameApp {
  systemService!: ISystemService;
  timerService!: TimerService;
  textToSpeechManager!: GameTextToSpeechManager;
  assetBundleManager!: GameAssetBundleManager;

  private container!: GameServiceContainer;

  constructor(private readonly options: BaseGameAppOptions) {
    this.begin();
  }

  begin(): void {
    console.info('[BaseGameApp] begin');
    this.configureCoreServices();
    this.resolveIOCDependencies();
    console.info('[BaseGameApp] ready');
  }

  private configureCoreServices(): void {
    this.container = new GameServiceContainer();

    const systemService = this.options.createSystemService();
    this.container.register('systemService', systemService);
    console.info('[BaseGameApp] registered systemService');

    const timerService = new TimerService();
    this.container.register('timerService', timerService);
    console.info('[BaseGameApp] registered timerService');

    const textToSpeechManager = this.options.createTextToSpeechManager
      ? this.options.createTextToSpeechManager()
      : new GameTextToSpeechManager();
    this.container.register('textToSpeechManager', textToSpeechManager);
    console.info('[BaseGameApp] registered textToSpeechManager');

    const assetBundleManager = this.options.createAssetBundleManager
      ? this.options.createAssetBundleManager(this.options.assetBaseUrl)
      : new GameAssetBundleManager(this.options.assetBaseUrl);
    this.container.register('assetBundleManager', assetBundleManager);
    console.info('[BaseGameApp] registered assetBundleManager');
  }

  private resolveIOCDependencies(): void {
    this.systemService = AppUtils.resolve<ISystemService>('systemService');
    this.timerService = AppUtils.resolve<TimerService>('timerService');
    this.textToSpeechManager = AppUtils.resolve<GameTextToSpeechManager>('textToSpeechManager');
    this.assetBundleManager = AppUtils.resolve<GameAssetBundleManager>('assetBundleManager');
    AppUtils.register('app', this);
    GetGlobalAA().app = this;
  }
}
