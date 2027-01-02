import { ISGROAppInfo } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';

export class WebRoAppInfo extends WebBrsComponent implements ISGROAppInfo {
  private readonly values: Record<string, string>;
  private readonly channelId: string;
  private readonly version: string;

  constructor(
    manifest: Record<string, string> | string = {},
    private readonly developerId = 'dev'
  ) {
    super('roAppInfo');
    if (typeof manifest === 'string') {
      // A sideloaded channel's id and version are distinct from custom
      // manifest entries with those names. Preserve the original values.
      this.values = Object.create(null);
      for (const line of manifest.split(/\r\n?|\n/)) {
        const at = line.indexOf('=');
        if (at > 0 && !line.startsWith('#') && !line.startsWith("'")) {
          this.values[line.slice(0, at)] = line.slice(at + 1);
        }
      }
      this.channelId = 'dev';
      this.version = ['major_version', 'minor_version', 'build_version']
        .map(key => parseInt(this.values[key], 10) || 0)
        .join('.');
    } else {
      // JS callers can supply already resolved channel metadata.
      this.values = manifest;
      this.channelId = manifest.id || 'dev';
      this.version = manifest.version || '1.0.0';
    }
  }

  /** Returns the app's channel ID. */
  GetID(): string {
    return this.channelId;
  }

  /** Returns true if the channel ID is "dev". */
  IsDev(): boolean {
    return this.GetID() === 'dev';
  }

  /** Returns the configured developer ID, or a synthetic ID in preview. */
  GetDevID(): string {
    return this.developerId;
  }

  /** Returns the numeric channel version in major.minor.build format. */
  GetVersion(): string {
    return this.version;
  }

  /** Returns the title value from the manifest. */
  GetTitle(): string {
    return this.values.title || 'No Title';
  }

  /** Returns the subtitle value from the manifest. */
  GetSubtitle(): string {
    return this.GetValue('subtitle');
  }

  /** Returns the named manifest value or an empty string if the entry does not exist. */
  GetValue(key: string): string {
    return Object.prototype.hasOwnProperty.call(this.values, key) ? this.values[key] : '';
  }
}
