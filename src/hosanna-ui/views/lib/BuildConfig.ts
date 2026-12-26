import { IHosannaDevice, IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { getAppConfigCandidatePaths } from '@hs-src/hosanna-ui/lib/ConfigurationLoader';
import { JsonData } from '../../async/AsyncApi';
import { HttpMethod } from '../../async/http-commands-api';
import { getPath } from '../../lib/FragmentUtils';
import { IAppConfig } from './AppConfig';

type MockHttpResponse = Partial<Pick<IHsFetchResponse, 'ok' | 'status' | 'statusText' | 'json' | 'headers'>> & {
  enabled?: boolean;
};

export interface IRemoteAppConfigTargetOptions {
  expression?: string | null;
  platform?: string | null;
  appConfig?: string;
}

export interface IRemoteAppConfigTarget {
  fileName: string;
  url: string;
  fallbackUrls: string[];
  urls: string[];
}

export interface IBuildConfig {
  loadConfig(json: JsonData): void;
  /**
   * @deprecated Use loadConfig.
   */
  loadFlags(json: JsonData): void;
  notifyConfigurationChange(): void;
  getConfig<T>(path: string, defaultValue?: unknown): T;
  /**
   * @deprecated Use getConfig.
   */
  getFlag<T>(path: string, defaultValue?: unknown): T;
  getMockResponse<T>(path: string): T | undefined;
  getMockResponseForHttpRequest(method: HttpMethod, url: string): IHsFetchResponse | undefined;
  resolveRemoteAppConfigTarget(options: IRemoteAppConfigTargetOptions): IRemoteAppConfigTarget | undefined;
}

export interface IBuildConfigMockResponse {
  enabled: boolean;
  httpKey?: string;
  response: JsonData;
}

export class BuildConfig implements IBuildConfig {
  protected buildConfig: JsonData = {};
  protected mockHttpResponses: Record<string, { pattern: string; regex: RegExp; response: IHsFetchResponse }[]> = {};

  constructor() {
    console.info('Created BuildConfig');
  }

  loadConfig(json: JsonData): void {
    if (!json) {
      throw new Error('Build config JSON is null or undefined');
    }

    if (typeof json !== 'object') {
      throw new Error('Build config must be a valid JSON object');
    }

    if (Array.isArray(json)) {
      throw new Error('Build config must be a plain object, not an array');
    }

    if (Object.keys(this.buildConfig).length > 0) {
      console.warn('Build config already loaded, ignoring duplicate load attempt');
      return;
    }

    this.buildConfig = json;
    console.info(`✅ Build config loaded successfully with ${Object.keys(json).length} top-level keys`);

    try {
      this.parseMockHttpMethods();
    } catch (error) {
      console.error('❌ Failed to parse mock HTTP methods from build config:', error);
    }
  }

  loadFlags(json: JsonData): void {
    console.warn('[BuildConfig] loadFlags is deprecated; use loadConfig instead.');
    this.loadConfig(json);
  }

  notifyConfigurationChange() {
    AppUtils.resolve<IHosannaDevice>('hosannaDevice').configure();
    AppUtils.resolve<IAppConfig>('appConfig').configure();
  }

  getConfig<T>(path: string, defaultValue: unknown = undefined): T {
    return getPath<T>(this.buildConfig, path, defaultValue);
  }

  getFlag<T>(path: string, defaultValue: unknown = undefined): T {
    return this.getConfig<T>(path, defaultValue);
  }

  getMockResponseForHttpRequest(method: HttpMethod, url: string): IHsFetchResponse | undefined {
    const entries = this.mockHttpResponses[method] ?? [];
    for (const entry of entries) {
      if (entry.regex.test(url)) {
        console.info(`[HTTP MOCK] Using mock response for ${method} ${url} (pattern: ${entry.pattern})`);
        return entry.response;
      }
    }
  }

  getMockResponse<T>(path: string): T | undefined {
    const mockData = getPath<IBuildConfigMockResponse>(this.buildConfig, path);
    if (mockData?.enabled === true) {
      return mockData.response as T;
    }
  }

  parseMockHttpMethods() {
    this.mockHttpResponses = {};
    const mockResponses = this.getConfig<Record<string, MockHttpResponse | undefined>>('hsFetch.mockResponses', {});
    if (!mockResponses) return;

    let enabledCount = 0;
    for (const [key, entry] of Object.entries(mockResponses)) {
      const separatorIndex = key.indexOf(',');
      if (separatorIndex <= 0) continue;

      const method = key.slice(0, separatorIndex).trim();
      const pattern = key.slice(separatorIndex + 1).trim();

      if (entry?.enabled === true) {
        try {
          const regex = new RegExp(pattern);
          const response: IHsFetchResponse = {
            ok: entry.ok ?? true,
            status: entry.status ?? 200,
            statusText: entry.statusText ?? 'OK',
            json: entry.json,
            headers: entry.headers ?? {},
            ipAddress: '127.0.0.1'
          };

          if (!this.mockHttpResponses[method]) this.mockHttpResponses[method] = [];
          this.mockHttpResponses[method].push({ pattern, regex, response });
          enabledCount += 1;
        } catch (e) {
          console.error(`[HTTP MOCK] Invalid regex pattern for ${method}: ${pattern}`, e);
        }
      }
    }

    if (enabledCount > 0) {
      console.warn(`[HTTP MOCK] Loaded ${enabledCount} enabled HTTP mock responses. Using mock HTTP methods has a performance impact.`);
    }
  }

  resolveRemoteAppConfigTarget(options: IRemoteAppConfigTargetOptions): IRemoteAppConfigTarget | undefined {
    const baseUrl = this.getConfig<string>('config.baseUrl') ?? this.getConfig<string>('config.remoteAppConfigBaseUrl');
    if (!baseUrl) {
      return undefined;
    }

    const urls = getAppConfigCandidatePaths({
      appConfig: options.appConfig,
      expression: options.expression,
      platform: options.platform,
      basePath: baseUrl,
    });
    const [url, ...fallbackUrls] = urls;
    return {
      fileName: url.slice(url.lastIndexOf('/') + 1),
      url,
      fallbackUrls,
      urls,
    };
  }
}
