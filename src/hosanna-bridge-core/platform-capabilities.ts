import type { Expression } from './api';

export enum PlatformId {
  Web = 'web',
  Roku = 'roku',
}

export enum PlatformRuntime {
  WebDom = 'web-dom',
  RokuSceneGraph = 'roku-scenegraph',
}

export enum PlatformOS {
  Web = 'web',
  Roku = 'roku',
}

export enum FormFactor {
  TV = 'tv',
}

export enum PlatformExpression {
  TV = 'tv',
}

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PlatformCapabilities {
  platformId: PlatformId;
  runtime: PlatformRuntime;
  os: PlatformOS;
  formFactor: FormFactor;
  expression: PlatformExpression;

  video: {
    htmlElementPlayback: boolean;
  };

  input: {
    touch: boolean;
    mouse: boolean;
    keyboard: boolean;
    remote: boolean;
  };

  orientation: {
    canLockPortrait: boolean;
    canAllowLandscapeVideo: boolean;
  };

  storage: {
    offlineAssets: boolean;
    fileSystem: boolean;
    registry: boolean;
    fileTransfer: boolean;
  };

  network: {
    status: boolean;
    statusEvents: boolean;
  };

  appLifecycle: {
    state: boolean;
    launchUrl: boolean;
  };

  layout: {
    safeAreaInsets: SafeAreaInsets;
  };
}

export interface ResolvePlatformCapabilitiesOptions {
  search?: string | URLSearchParams;
  expression?: Expression | string;
}

export function resolvePlatformCapabilitiesForId(platformId: PlatformId): PlatformCapabilities {
  if (platformId === PlatformId.Roku) return createRokuPlatformCapabilities();
  return resolveWebPlatformCapabilities({ search: '' });
}

const ZERO_SAFE_AREA_INSETS: SafeAreaInsets = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

function createRokuPlatformCapabilities(): PlatformCapabilities {
  return {
    platformId: PlatformId.Roku,
    runtime: PlatformRuntime.RokuSceneGraph,
    os: PlatformOS.Roku,
    formFactor: FormFactor.TV,
    expression: PlatformExpression.TV,
    video: {
      htmlElementPlayback: false,
    },
    input: {
      touch: false,
      mouse: false,
      keyboard: false,
      remote: true,
    },
    orientation: {
      canLockPortrait: false,
      canAllowLandscapeVideo: false,
    },
    storage: {
      offlineAssets: true,
      fileSystem: true,
      registry: true,
      fileTransfer: true,
    },
    network: {
      status: true,
      statusEvents: false,
    },
    appLifecycle: {
      state: true,
      launchUrl: false,
    },
    layout: {
      safeAreaInsets: { ...ZERO_SAFE_AREA_INSETS },
    },
  };
}

export function resolveWebPlatformCapabilities(
  options: ResolvePlatformCapabilitiesOptions = {}
): PlatformCapabilities {
  const params = normalizeSearchParams(options.search);
  const platformId = PlatformId.Web;
  const runtime = PlatformRuntime.WebDom;
  const os = params.get('os') === PlatformOS.Roku ? PlatformOS.Roku : PlatformOS.Web;
  const formFactor = FormFactor.TV;
  const expression = PlatformExpression.TV;
  const hasTouchInput = params.get('adapters')?.split(',').some(adapter => adapter.trim().toLowerCase() === 'touch') ?? false;

  return {
    platformId,
    runtime,
    os,
    formFactor,
    expression,
    video: {
      htmlElementPlayback: true,
    },
    input: {
      touch: hasTouchInput,
      mouse: true,
      keyboard: true,
      remote: true,
    },
    orientation: {
      canLockPortrait: false,
      canAllowLandscapeVideo: false,
    },
    storage: {
      offlineAssets: false,
      fileSystem: true,
      registry: true,
      fileTransfer: true,
    },
    network: {
      status: true,
      statusEvents: true,
    },
    appLifecycle: {
      state: true,
      launchUrl: false,
    },
    layout: {
      safeAreaInsets: { ...ZERO_SAFE_AREA_INSETS },
    },
  };
}

function normalizeSearchParams(search: string | URLSearchParams | undefined): URLSearchParams {
  if (search instanceof URLSearchParams) {
    return search;
  }
  if (typeof search === 'string') {
    return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  }
  const launchSearch = (globalThis as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
  if (typeof launchSearch === 'string') {
    return new URLSearchParams(launchSearch);
  }
  if (typeof window !== 'undefined') {
    return new URLSearchParams(window.location.search);
  }
  return new URLSearchParams();
}
