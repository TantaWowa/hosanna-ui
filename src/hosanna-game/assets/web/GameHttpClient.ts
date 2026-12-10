import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { HsFetch } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { HttpMethod } from '@hs-src/hosanna-ui/async/http-commands-api';

export class GameHttpClient {
  private readonly hsFetch: HsFetch;

  constructor(hsFetch?: HsFetch) {
    this.hsFetch = hsFetch ?? resolveHsFetch();
  }

  getJson<T>(url: string): HsPromise<T> {
    return this.hsFetch.fetch(url, {
      method: HttpMethod.GET,
      forceText: true,
    }).then((response) => {
      const text = response.text ?? (response.json !== undefined ? JSON.stringify(response.json) : '');
      return JSON.parse(text) as T;
    });
  }
}

function resolveHsFetch(): HsFetch {
  try {
    return AppUtils.resolve<HsFetch>('hsFetch', false) ?? new HsFetch();
  } catch {
    return new HsFetch();
  }
}
