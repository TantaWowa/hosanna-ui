import CryptoJS from 'crypto-js';
import { Buffer } from 'buffer';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoByteArray } from './WebRoByteArray'; // Assuming you have a Web version of RoByteArray
import { DeviceCryptoEncryptType, ISGRODeviceCrypto } from '@hs-src/hosanna-bridge-core/brs-api';

/**
 * Web implementation of the roDeviceCrypto component
 */
export class WebRoDeviceCrypto extends WebBrsComponent implements ISGRODeviceCrypto {
  private readonly algorithm = 'aes-256-ctr';

  constructor() {
    super('roDeviceCrypto');
  }

  private createKeys(): Map<string, Buffer> {
    const keys = new Map();
    const device = this.hosannaDevice;
    const developerId = device.deviceInfo.GetClientTrackingId();
    const deviceId = developerId.replace('-', '');
    keys.set('device', this.format256BitKey(deviceId));
    keys.set('channel', this.format256BitKey(developerId));
    const model = device.deviceInfo.GetModel();
    keys.set('model', this.format256BitKey(`${model}${developerId}`));
    return keys;
  }

  private format256BitKey(key: string): Buffer {
    if (key.length < 32) {
      key = key.padEnd(32, String.fromCharCode(13));
    } else if (key.length > 32) {
      key = key.slice(0, 32);
    }
    return Buffer.from(key);
  }

  private getRandomIV(): Uint8Array {
    try {
      return globalThis.crypto.getRandomValues(new Uint8Array(16));
    } catch {
      return Uint8Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
    }
  }

  /** Encrypts data using a key unique to the device, channel, or model */
  Encrypt(input: WebRoByteArray | null, encType: DeviceCryptoEncryptType): WebRoByteArray | null {
    if (!input || input.Count() === 0) {
      console.error('Invalid input data');
      return null;
    }
    try {
      const keys = this.createKeys();
      const key = keys.get(encType.toLowerCase());
      if (!key) {
        console.error(`Invalid encryption type: ${encType}`);
        return null;
      }

      // Generate per-call IV
      const iv = this.getRandomIV();
      const keyWA = uint8ArrayToWordArray(new Uint8Array(key));
      const ivWA = uint8ArrayToWordArray(iv);
      const plainU8 = new Uint8Array(input.getByteArray());
      const plainWA = uint8ArrayToWordArray(plainU8);

      const encrypted = CryptoJS.AES.encrypt(plainWA, keyWA, {
        iv: ivWA,
        mode: CryptoJS.mode.CTR,
        padding: CryptoJS.pad.NoPadding,
      });
      const ctU8 = wordArrayToUint8Array(encrypted.ciphertext);
      // Append IV to end (ciphertext + iv) as before
      return new WebRoByteArray(new Uint8Array([...ctU8, ...iv]));
    } catch (err) {
      console.error('Encryption error:', err);
      return null;
    }
  }

  /** Decrypts data that was previously encrypted */
  Decrypt(encryptedData: WebRoByteArray | null, encType: DeviceCryptoEncryptType): WebRoByteArray | null {
    if (!encryptedData || encryptedData.Count() === 0) {
      console.error('Invalid input data');
      return null;
    }
    const keys = this.createKeys();
    const key = keys.get(encType.toLowerCase());
    if (!key) {
      console.error(`Invalid encryption type: ${encType}`);
      return null;
    }

    try {
      // Do not rely on negative Slice semantics; extract manually
      const full = new Uint8Array(encryptedData.getByteArray());
      if (full.length < 17) {
        console.error('Encrypted payload too short');
        return null;
      }
      const iv = full.slice(full.length - 16);
      const data = full.slice(0, full.length - 16);

      const keyWA = uint8ArrayToWordArray(new Uint8Array(key));
      const ivWA = uint8ArrayToWordArray(iv);
      const dataWA = uint8ArrayToWordArray(data);

      const decryptedWA = CryptoJS.AES.decrypt(CryptoJS.lib.CipherParams.create({ ciphertext: dataWA }), keyWA, {
        iv: ivWA,
        mode: CryptoJS.mode.CTR,
        padding: CryptoJS.pad.NoPadding,
      });
      const outU8 = wordArrayToUint8Array(decryptedWA);
      return new WebRoByteArray(new Uint8Array(outU8));
    } catch (err) {
      console.error('Decryption error:', err);
      return null;
    }
  }
}

function wordArrayToUint8Array(wordArray: CryptoJS.lib.WordArray): Uint8Array {
  const words = wordArray.words;
  const sigBytes = wordArray.sigBytes;
  const u8 = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i++) {
    u8[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return u8;
}

function uint8ArrayToWordArray(u8: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  const len = u8.length;
  for (let i = 0; i < len; i += 4) {
    words.push(
      ((u8[i] || 0) << 24) |
      ((u8[i + 1] || 0) << 16) |
      ((u8[i + 2] || 0) << 8) |
      (u8[i + 3] || 0)
    );
  }
  return CryptoJS.lib.WordArray.create(words, len);
}
