import type { DirectTree } from './DirectTree.mts';
import { SceneNode } from './DirectTree.mts';
import { Task, type Send } from './Task.mts';
import { ByteArray } from './ByteArray.mts';
import type { AppInfo, DeviceInfo, FontMeasure, Registry } from '@hs-platform/RokuSdk';

class TimeSpan {
  private start = performance.now();
  Mark() { this.start = performance.now(); }
  TotalMilliseconds() { return Math.floor(performance.now() - this.start); }
  TotalMicroseconds() { return Math.floor((performance.now() - this.start) * 1000); }
}

class DateTime {
  private value = new Date();
  private local = false;
  Mark() { this.value = new Date(); this.local = false; }
  AsSeconds() { return Math.floor(this.value.getTime() / 1000); }
  FromSeconds(value: number) { this.value = new Date(value * 1000); this.local = false; }
  FromISO8601String(value: string) { this.value = new Date(value); this.local = false; }
  ToISOString() { return this.value.toISOString(); }
  ToLocalTime() { this.local = true; }
  GetYear() { return this.local ? this.value.getFullYear() : this.value.getUTCFullYear(); }
  GetMonth() { return 1 + (this.local ? this.value.getMonth() : this.value.getUTCMonth()); }
  GetDayOfMonth() { return this.local ? this.value.getDate() : this.value.getUTCDate(); }
  GetDayOfWeek() { return this.local ? this.value.getDay() : this.value.getUTCDay(); }
  GetHours() { return this.local ? this.value.getHours() : this.value.getUTCHours(); }
  GetMinutes() { return this.local ? this.value.getMinutes() : this.value.getUTCMinutes(); }
  GetSeconds() { return this.local ? this.value.getSeconds() : this.value.getUTCSeconds(); }
  GetMilliseconds() { return this.value.getMilliseconds(); }
  GetTimeZoneOffset() { return -this.value.getTimezoneOffset(); }
}

function registrySection(registry: Registry, name: string) {
  const section = registry.create(name);
  return {
    Read: (key: string) => section.read(key) ?? '',
    Write: (key: string, value: string) => section.write(key, value),
    Delete: (key: string) => section.delete(key),
    Exists: (key: string) => section.exists(key),
    GetKeyList: () => section.getKeyList(),
    Flush: () => registry.flush(),
  };
}

export interface Host {
  app: AppInfo;
  device: DeviceInfo;
  registry: Registry;
  metrics: FontMeasure;
}

export interface Launch {
  services?: string[];
  args: object;
  device: Record<string, unknown>;
  files: Record<string, string>;
}

export function objectFactory(tree: DirectTree, pool: Map<string, Task>, send: Send, launch: Launch, host: Host) {
  const { device, app, registry } = host;
  const caps = launch.device;
  const info = {
    GetModel: () => device.model,
    GetModelType: () => device.modelType,
    GetModelDisplayName: () => device.modelDisplayName,
    GetModelDetails: () => device.modelDetails,
    GetFriendlyName: () => caps.name,
    GetDisplaySize: () => caps.display,
    HasFeature: (feature: string) => caps[feature.toLowerCase()] === true,
    GetGraphicsPlatform: () => device.graphicsPlatform,
    GetCurrentLocale: () => device.currentLocale,
    GetUserCountryCode: () => device.userCountryCode,
    GetTimeZone: () => device.timezone,
    GetOSVersion: () => device.osVersion,
    GetVideoMode: () => device.videoMode,
    GetRandomUUID: () => device.getRandomUUID(),
    GetChannelClientId: () => device.channelClientId,
    GetRIDA: () => device.rida,
    IsRIDADisabled: () => device.isRidaDisabled,
    GetUIResolution: () => caps.resolution,
    GetSupportedGraphicsResolutions: () => caps.resolutions,
    GetLinkStatus: () => caps.link,
    GetDrmInfoEx: () => caps.drm,
    IsAudioGuideEnabled: () => caps.guide,
    CanDecodeVideo: ({ Codec }: { Codec: string }) => caps[Codec],
  };
  const appInfo = {
    GetID: () => app.id,
    GetTitle: () => app.title,
    GetVersion: () => app.version,
    GetDevID: () => app.devId,
    IsDev: () => app.isDev,
    GetValue: (key: string) => app.getManifestValue(key) ?? '',
  };
  return (type: string, kind: string) => {
    switch (type.toLowerCase()) {
      case 'rosgnode':
        if (kind === 'AsyncManagerTask') return new Task(pool, send);
        if (launch.services?.includes(kind)) return tree.services.create(kind);
        return new SceneNode(tree, kind);
      case 'rotimespan': return new TimeSpan();
      case 'rodatetime': return new DateTime();
      case 'roappinfo': return appInfo;
      case 'rodeviceinfo': return info;
      case 'rohdmistatus': return { IsHdcpActive: () => caps.hdcp };
      case 'roregistry': return {
        GetSectionList: () => registry.getSectionList().map(section => section.name),
        Delete: (name: string) => registry.delete(name),
        Flush: () => registry.flush(),
      };
      case 'roregistrysection': return registrySection(registry, kind);
      case 'robytearray': return new ByteArray();
      case 'roevpdigest': {
        const digest = roku.EVPDigestHostFunc();
        return {
          Setup: digest.setup.bind(digest),
          Update: (data: ByteArray) => digest.update(data.buffer),
          Final: digest.final.bind(digest),
        };
      }
      case 'rodevicecrypto': {
        const crypto = roku.DeviceCryptoHostFunc();
        return {
          Encrypt: (data: ByteArray, type: string) => new ByteArray(crypto.encrypt(data.buffer, type)),
          Decrypt: (data: ByteArray, type: string) => new ByteArray(crypto.decrypt(data.buffer, type)),
        };
      }
      case 'roaudioguide': {
        const guide = roku.AudioGuideHostFunc();
        return { Say: guide.say.bind(guide), Flush: guide.flush.bind(guide), Silence: guide.silence.bind(guide) };
      }
      default: throw new Error('Unsupported Roku object ' + type);
    }
  };
}
