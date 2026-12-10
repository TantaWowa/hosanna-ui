/**
 * Roku Device Client
 *
 * Interacts with Roku device via ECP (External Control Protocol)
 * and Developer Application Installer for screenshots, media state, etc.
 */

import { createWriteStream } from 'fs';
import { mkdir } from 'fs/promises';
import { dirname } from 'path';
import { createHash, randomBytes } from 'crypto';

/** Node.js 24 / modern browsers — used so screenshot POST does not hang forever if Roku never responds. */
function abortAfterMs(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

function md5(data: string): string {
  return createHash('md5').update(data).digest('hex');
}

/**
 * Build a Digest Authorization header from a WWW-Authenticate challenge.
 * Matches the flow curl uses: empty challenge → parse nonce → compute response.
 */
function buildDigestAuthHeader(
  wwwAuth: string,
  method: string,
  uri: string,
  username: string,
  password: string
): string | null {
  const realm = wwwAuth.match(/realm="([^"]+)"/)?.[1];
  const nonce = wwwAuth.match(/nonce="([^"]+)"/)?.[1];
  const qop = wwwAuth.match(/qop="([^"]+)"/)?.[1];
  if (!realm || !nonce) return null;

  const cnonce = randomBytes(16).toString('hex');
  const nc = '00000001';
  const ha1 = md5(`${username}:${realm}:${password}`);
  const ha2 = md5(`${method}:${uri}`);

  let response: string;
  if (qop) {
    response = md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`);
  } else {
    response = md5(`${ha1}:${nonce}:${ha2}`);
  }

  let header = `Digest username="${username}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${response}"`;
  if (qop) {
    header += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
  }
  return header;
}

export interface MediaPlayerState {
  state: 'play' | 'pause' | 'stop' | 'buffer' | 'none' | string;
  position?: number;
  duration?: number;
  isLive?: boolean;
  runtime?: string;
  format?: {
    audio?: string;
    video?: string;
    captions?: string;
  };
  buffering?: {
    current?: number;
    max?: number;
    target?: number;
  };
  error?: string;
  plugin?: {
    id?: string;
    name?: string;
  };
}

export interface DeviceInfo {
  modelName?: string;
  modelNumber?: string;
  serialNumber?: string;
  softwareVersion?: string;
  buildNumber?: string;
  locale?: string;
  country?: string;
  userDeviceName?: string;
  developerEnabled?: boolean;
  headphonesConnected?: boolean;
  memoryLevel?: string;
  powerMode?: string;
  uptime?: number;
}

export interface DevicePerformance {
  memoryLevel: string;
  powerMode: string;
  uptime: number;
  systemTime: string;
  timezone: string;
}

export class RokuDeviceClient {
  private deviceIp: string | null = null;
  private devPassword: string | null = null;

  /**
   * Configure the device connection.
   */
  configure(deviceIp: string, devPassword?: string): void {
    this.deviceIp = deviceIp.trim();
    this.devPassword = devPassword != null && devPassword !== '' ? devPassword.trim() : null;
  }

  /**
   * Check if device is configured.
   */
  isConfigured(): boolean {
    return this.deviceIp !== null;
  }

  /**
   * Get the configured device IP, or null if not configured.
   */
  getDeviceIp(): string | null {
    return this.deviceIp;
  }

  /**
   * Get the configured developer password, or null if not set.
   */
  getDevPassword(): string | null {
    return this.devPassword;
  }

  /**
   * Get device info via ECP.
   */
  async getDeviceInfo(): Promise<DeviceInfo> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    const response = await fetch(`http://${this.deviceIp}:8060/query/device-info`);
    if (!response.ok) {
      throw new Error(`Failed to get device info: ${response.status}`);
    }

    const xml = await response.text();
    return this.parseDeviceInfo(xml);
  }

  /**
   * Parse device info XML to structured object.
   */
  private parseDeviceInfo(xml: string): DeviceInfo {
    const getValue = (tag: string): string | undefined => {
      const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
      return match ? match[1] : undefined;
    };

    return {
      modelName: getValue('model-name') || getValue('friendly-model-name'),
      modelNumber: getValue('model-number'),
      serialNumber: getValue('serial-number'),
      softwareVersion: getValue('software-version'),
      buildNumber: getValue('software-build'),
      locale: getValue('locale'),
      country: getValue('country'),
      userDeviceName: getValue('user-device-name'),
      developerEnabled: getValue('developer-enabled') === 'true',
      headphonesConnected: getValue('headphones-connected') === 'true',
      memoryLevel: getValue('memory-level'),
      powerMode: getValue('power-mode'),
      uptime: parseInt(getValue('uptime') || '0', 10),
    };
  }

  /**
   * Get media player state via ECP.
   */
  async getMediaPlayerState(): Promise<MediaPlayerState> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    const response = await fetch(`http://${this.deviceIp}:8060/query/media-player`);
    if (!response.ok) {
      throw new Error(`Failed to get media player state: ${response.status}`);
    }

    const xml = await response.text();
    return this.parseMediaPlayerState(xml);
  }

  /**
   * Parse media player XML to structured object.
   */
  private parseMediaPlayerState(xml: string): MediaPlayerState {
    const getValue = (tag: string): string | undefined => {
      const match = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
      return match ? match[1] : undefined;
    };

    const getAttr = (tag: string, attr: string): string | undefined => {
      const match = xml.match(new RegExp(`<${tag}[^>]*${attr}="([^"]*)"[^>]*>`));
      return match ? match[1] : undefined;
    };

    // Get player state from attribute
    const stateMatch = xml.match(/<player[^>]*state="([^"]*)"[^>]*>/);
    const state = stateMatch ? stateMatch[1] : 'none';

    // Get error if present
    const errorMatch = xml.match(/<player[^>]*error="true"[^>]*>/);
    const errorMsg = errorMatch ? getValue('error') : undefined;

    return {
      state: state as MediaPlayerState['state'],
      position: parseInt(getValue('position') || '0', 10),
      duration: parseInt(getValue('duration') || '0', 10),
      isLive: getValue('is_live') === 'true',
      runtime: getValue('runtime'),
      format: {
        audio: getAttr('format', 'audio'),
        video: getAttr('format', 'video'),
        captions: getAttr('format', 'captions'),
      },
      buffering: {
        current: parseInt(getAttr('buffering', 'current') || '0', 10),
        max: parseInt(getAttr('buffering', 'max') || '0', 10),
        target: parseInt(getAttr('buffering', 'target') || '0', 10),
      },
      error: errorMsg,
      plugin: {
        id: getValue('plugin') ? getAttr('plugin', 'id') : undefined,
        name: getValue('plugin') ? getAttr('plugin', 'name') : undefined,
      },
    };
  }

  /**
   * Get performance metrics.
   */
  async getPerformanceMetrics(): Promise<DevicePerformance> {
    const info = await this.getDeviceInfo();

    return {
      memoryLevel: info.memoryLevel || 'unknown',
      powerMode: info.powerMode || 'unknown',
      uptime: info.uptime || 0,
      systemTime: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }

  /**
   * Take a screenshot using Developer Application Installer.
   * Requires developer mode and password.
   *
   * **Slow response:** After the authenticated POST, the device may take **30–120+ seconds** to
   * capture before sending HTTP headers — curl with no `--max-time` looks “stuck”. Use a long limit
   * (e.g. `--max-time 120`) when testing.
   */
  async takeScreenshot(outputPath: string): Promise<string> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    if (!this.devPassword) {
      throw new Error('Developer password required for screenshots. Call configure(ip, password).');
    }

    // Create output directory if needed
    await mkdir(dirname(outputPath), { recursive: true });

    // Roku's plugin_inspect endpoint for screenshots
    const url = `http://${this.deviceIp}/plugin_inspect`;
    const uri = '/plugin_inspect';

    const pwd = this.devPassword;

    /** Roku often delays the HTTP response until framebuffer capture finishes (can exceed 60s). */
    const postTimeoutMs = 180000;
    const getTimeoutMs = 60000;
    // Manual Digest auth (matches curl -F --digest behavior exactly):
    //   1. Empty POST with no body → 401 + WWW-Authenticate (nonce)
    //   2. Compute Digest header from nonce
    //   3. Authenticated POST with multipart/form-data body
    // We avoid digest-fetch here because it consumes FormData on the challenge
    // request, leaving an empty body on the authenticated retry.

    // Phase 1: get the nonce via empty challenge
    const challengeSignal = abortAfterMs(10000);
    const challengeRes = await fetch(url, {
      method: 'POST',
      ...(challengeSignal ? { signal: challengeSignal } : {}),
    });

    let response: Response;

    if (challengeRes.status === 401) {
      const wwwAuth = challengeRes.headers.get('www-authenticate') ?? '';
      const authHeader = buildDigestAuthHeader(wwwAuth, 'POST', uri, 'rokudev', pwd);
      if (!authHeader) {
        throw new Error('Failed to parse Digest challenge from Roku device');
      }

      // Phase 2: authenticated POST with real multipart body
      const formBody = new FormData();
      formBody.append('mysubmit', 'Screenshot');
      formBody.append('archive', '');
      const postSignal = abortAfterMs(postTimeoutMs);
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Authorization': authHeader },
        body: formBody,
        ...(postSignal ? { signal: postSignal } : {}),
      });
    } else {
      response = challengeRes;
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new Error('Authentication failed. Check developer password.');
      }
      throw new Error(`Screenshot failed: ${response.status} ${response.statusText}`);
    }

    // The response contains the page with screenshot embedded
    // We need to fetch the actual screenshot image
    const html = await response.text();

    // Extract screenshot URL — Roku appends ?time=… to the src, so strip query params.
    const imgMatch = html.match(/src="(pkgs\/[^"?]+\.(?:png|jpg))(?:\?[^"]*)?"/i);
    const altMatch = !imgMatch ? html.match(/pkgs\/dev\.(?:png|jpg)/i) : null;
    if (!imgMatch && !altMatch) {
      throw new Error('Could not find screenshot in response');
    }

    const imgPath = imgMatch ? imgMatch[1] : (altMatch ? altMatch[0] : 'pkgs/dev.jpg');
    const imgUrl = `http://${this.deviceIp}/${imgPath}`;

    // Adjust output path extension to match the actual image format from the device
    const actualExt = imgPath.endsWith('.png') ? '.png' : '.jpg';
    const outExt = outputPath.endsWith('.png') ? '.png' : outputPath.endsWith('.jpg') ? '.jpg' : '';
    const finalOutputPath = outExt && outExt !== actualExt
      ? outputPath.replace(/\.[^.]+$/, actualExt)
      : outputPath;

    // Fetch image with Digest auth (same two-phase: challenge → authenticated GET)
    const imgUri = `/${imgPath}`;
    const imgChallengeSignal = abortAfterMs(10000);
    const imgChallengeRes = await fetch(imgUrl, {
      method: 'GET',
      ...(imgChallengeSignal ? { signal: imgChallengeSignal } : {}),
    });

    let imgResponse: Response;
    if (imgChallengeRes.status === 401) {
      const imgWwwAuth = imgChallengeRes.headers.get('www-authenticate') ?? '';
      const imgAuthHeader = buildDigestAuthHeader(imgWwwAuth, 'GET', imgUri, 'rokudev', pwd);
      if (!imgAuthHeader) {
        throw new Error('Failed to parse Digest challenge for image download');
      }
      const imgSignal = abortAfterMs(getTimeoutMs);
      imgResponse = await fetch(imgUrl, {
        method: 'GET',
        headers: { 'Authorization': imgAuthHeader },
        ...(imgSignal ? { signal: imgSignal } : {}),
      });
    } else {
      imgResponse = imgChallengeRes;
    }

    if (!imgResponse.ok) {
      throw new Error(`Failed to download screenshot: ${imgResponse.status}`);
    }

    // Save to file
    const buffer = await imgResponse.arrayBuffer();
    const writeStream = createWriteStream(finalOutputPath);

    return new Promise((resolve, reject) => {
      writeStream.write(Buffer.from(buffer), (err) => {
        if (err) {
          reject(err);
        } else {
          writeStream.end(() => {
            resolve(finalOutputPath);
          });
        }
      });
    });
  }

  /**
   * Send ECP key press.
   */
  async sendKey(key: string): Promise<void> {
    await this.sendKeyAction('keypress', key);
  }

  /**
   * Start holding an ECP key.
   */
  async keyDown(key: string): Promise<void> {
    await this.sendKeyAction('keydown', key);
  }

  /**
   * Release an ECP key.
   */
  async keyUp(key: string): Promise<void> {
    await this.sendKeyAction('keyup', key);
  }

  private async sendKeyAction(action: 'keypress' | 'keydown' | 'keyup', key: string): Promise<void> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    const response = await fetch(`http://${this.deviceIp}:8060/${action}/${encodeURIComponent(key)}`, {
      method: 'POST',
    });

    if (!response.ok) {
      throw new Error(`Failed to send ${action}: ${response.status}`);
    }
  }

  /**
   * Exit a running or suspended channel by ID via ECP.
   * Passing `/true` forces termination instead of Instant Resume backgrounding
   * (`sdk_instant_resume=1` / `run_as_process=1`), transitioning the channel to
   * `inactive` so the next launch performs a true cold start with fresh args.
   */
  async exitChannel(channelId: string): Promise<void> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    const encodedId = encodeURIComponent(channelId);
    let response = await fetch(
      `http://${this.deviceIp}:8060/exit-app/${encodedId}/true`,
      { method: 'POST' },
    );
    if (response.status === 400 || response.status === 405) {
      response = await fetch(
        `http://${this.deviceIp}:8060/exit-app/${encodedId}`,
        { method: 'POST' },
      );
    }
    if (!response.ok && response.status !== 404) {
      throw new Error(`Failed to exit channel: ${response.status}`);
    }
  }

  /**
   * Launch a channel by ID.
   */
  async launchChannel(channelId: string, params?: Record<string, string>): Promise<void> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    let url = `http://${this.deviceIp}:8060/launch/${channelId}`;
    if (params) {
      const queryString = new URLSearchParams(params).toString();
      url += `?${queryString}`;
    }

    const response = await fetch(url, { method: 'POST' });
    if (!response.ok) {
      throw new Error(`Failed to launch channel: ${response.status}`);
    }
  }

  /**
   * Get installed channels.
   */
  async getInstalledChannels(): Promise<Array<{ id: string; name: string; version: string }>> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    const response = await fetch(`http://${this.deviceIp}:8060/query/apps`);
    if (!response.ok) {
      throw new Error(`Failed to get channels: ${response.status}`);
    }

    const xml = await response.text();
    const channels: Array<{ id: string; name: string; version: string }> = [];

    const appRegex = /<app id="(\d+)"[^>]*version="([^"]*)"[^>]*>([^<]*)<\/app>/g;
    let match;
    while ((match = appRegex.exec(xml)) !== null) {
      channels.push({
        id: match[1],
        name: match[3],
        version: match[2],
      });
    }

    return channels;
  }

  /**
   * Get active channel info.
   */
  async getActiveChannel(): Promise<{ id: string; name: string; version: string } | null> {
    if (!this.deviceIp) {
      throw new Error('Device not configured. Call configure() first.');
    }

    const response = await fetch(`http://${this.deviceIp}:8060/query/active-app`);
    if (!response.ok) {
      throw new Error(`Failed to get active channel: ${response.status}`);
    }

    const xml = await response.text();
    const match = xml.match(/<app id="(\d+)"[^>]*version="([^"]*)"[^>]*>([^<]*)<\/app>/);

    if (match) {
      return {
        id: match[1],
        name: match[3],
        version: match[2],
      };
    }

    return null;
  }
}
