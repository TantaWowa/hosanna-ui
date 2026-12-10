import {
  BuildConfig,
  IBuildConfigMockResponse,
} from './BuildConfig';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { JsonData } from '../../async/AsyncApi';
import { HttpMethod } from '../../async/http-commands-api';

export interface IDeveloperUtils {
  loadFlags(json: JsonData): void;
  notifyConfigurationChange(): void;
  getFlag<T>(path: string, defaultValue?: unknown): T;
  getMockResponse<T>(path: string): T | undefined;
  getMockResponseForHttpRequest(method: HttpMethod, url: string): IHsFetchResponse | undefined;
}

export type IDeveloperUtilsMockResponse = IBuildConfigMockResponse;

/**
 * @deprecated Use BuildConfig. DeveloperUtils remains as a compatibility alias
 * while apps migrate from debug-flags naming to build-config naming.
 */
export class DeveloperUtils extends BuildConfig implements IDeveloperUtils {
  constructor() {
    super();
    console.info('Created DeveloperUtils compatibility wrapper');
  }
}
