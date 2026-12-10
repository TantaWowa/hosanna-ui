/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoDeviceCrypto } from './WebRoDeviceCrypto';
import { WebRoByteArray } from './WebRoByteArray';
import { DeviceCryptoEncryptType } from '@hs-src/hosanna-bridge-core/brs-api';

describe('WebRoDeviceCrypto', () => {
  let crypto: WebRoDeviceCrypto;
  let mockDevice: any;

  beforeEach(() => {
    crypto = new WebRoDeviceCrypto();

    mockDevice = {
      registry: {},
      appInfo: {},
      deviceInfo: {
        GetClientTrackingId: vi.fn(() => '1234-5678-90AB-CDEF'),
        GetModel: vi.fn(() => 'Roku 1234'),
      },
    };
    crypto['hosannaDevice'] = mockDevice;
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  const testCases = [
    { encType: DeviceCryptoEncryptType.Device, description: 'using device key' },
    { encType: DeviceCryptoEncryptType.Channel, description: 'using channel key' },
    { encType: DeviceCryptoEncryptType.Model, description: 'using model key' },
  ];

  describe('Encryption', () => {
    testCases.forEach(({ encType, description }) => {
      it(`should encrypt data correctly ${description}`, () => {
        const input = new WebRoByteArray(new Uint8Array([1, 2, 3, 4, 5]));
        const encrypted = crypto.Encrypt(input, encType);
        expect(encrypted).not.toBeNull();
      });
    });

    it('should return null when encrypting with invalid input', () => {
      const encType = DeviceCryptoEncryptType.Device;
      const encrypted = crypto.Encrypt(null, encType);
      expect(encrypted).toBeNull();
    });

    it('should return null when encrypting with invalid encryption type', () => {
      const input = new WebRoByteArray(new Uint8Array([1, 2, 3, 4, 5]));
      const encType = 'invalidType';
      const encrypted = crypto.Encrypt(input, encType as DeviceCryptoEncryptType);
      expect(encrypted).toBeNull();
    });

    it('should return null when encrypting with empty (0-length) byte array', () => {
      const empty = new WebRoByteArray(new Uint8Array([]));
      const encrypted = crypto.Encrypt(empty, DeviceCryptoEncryptType.Device);
      expect(encrypted).toBeNull();
    });
  });

  describe('Decryption', () => {
    testCases.forEach(({ encType, description }) => {
      it(`should decrypt data correctly ${description}`, () => {
        const input = new WebRoByteArray(new Uint8Array([1, 2, 3, 4, 5]));
        const encrypted = crypto.Encrypt(input, encType);
        const decrypted = crypto.Decrypt(encrypted, encType);
        expect(decrypted).not.toBeNull();
        expect(decrypted?.getByteArray()).toEqual(input.getByteArray());
      });
    });

    it('should return null when decrypting with invalid input', () => {
      const encType = DeviceCryptoEncryptType.Device;
      const decrypted = crypto.Decrypt(null, encType);
      expect(decrypted).toBeNull();
    });

    it('should return null when decrypting with invalid encryption type', () => {
      const input = new WebRoByteArray(new Uint8Array([1, 2, 3, 4, 5]));
      const encType = 'invalidType';
      const encrypted = crypto.Encrypt(input, DeviceCryptoEncryptType.Device);
      const decrypted = crypto.Decrypt(encrypted, encType as DeviceCryptoEncryptType);
      expect(decrypted).toBeNull();
    });

    it('should return null when decrypting with empty (0-length) byte array', () => {
      const empty = new WebRoByteArray(new Uint8Array([]));
      const decrypted = crypto.Decrypt(empty, DeviceCryptoEncryptType.Device);
      expect(decrypted).toBeNull();
    });

    it('should round-trip a large byte array with exact byte equality for all encryption types', () => {
      const largeData = new Uint8Array(Array.from({ length: 512 }, (_, i) => i % 256));
      const input = new WebRoByteArray(largeData);
      testCases.forEach(({ encType }) => {
        const encrypted = crypto.Encrypt(input, encType);
        expect(encrypted).not.toBeNull();
        const decrypted = crypto.Decrypt(encrypted, encType);
        expect(decrypted).not.toBeNull();
        const out = decrypted!.getByteArray();
        expect(out.length).toBe(largeData.length);
        for (let i = 0; i < largeData.length; i++) {
          expect(out[i]).toBe(largeData[i]);
        }
      });
    });
  });
});
