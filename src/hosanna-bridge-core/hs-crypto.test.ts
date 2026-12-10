/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as hsCrypto from './hs-crypto';

// Mock the @inject decorator to avoid decorator runtime error
vi.mock('./decorators', () => ({
  inject: () => () => undefined,
  injectFlag: () => () => undefined,
  sgField: () => () => undefined,
  sgFieldReadOnly: () => () => undefined,
  platformGlobal: () => () => undefined,
}));


describe('hs-crypto', () => {
  const base64 = 'SGVsbG8sIFdvcmxkIQ=='; // "Hello, World!" in base64
  const ascii = 'Hello, World!';
  const keyHex = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
  const ivHex = '0102030405060708090a0b0c0d0e0f10';
  const format = 'aes-256-cbc';
  let mockByteArray: any;
  let mockCipher: any;

  beforeEach(() => {
    mockByteArray = {
      FromBase64String: vi.fn(),
      ToAsciiString: vi.fn().mockReturnValue(ascii),
      fromAsciiString: vi.fn(),
      ToBase64String: vi.fn().mockReturnValue(base64),
      FromAsciiString: vi.fn().mockReturnValue({
        getByteArray: () => Buffer.from(ascii),
      }),
      fromBase64String: vi.fn().mockReturnValue({
        getByteArray: () => Buffer.from(ascii, 'base64'),
      }),
    };

    mockCipher = {
      Setup: vi.fn().mockReturnValue(0),
      Process: vi.fn().mockReturnValue({
        ToBase64String: () => base64,
        ToAsciiString: () => ascii,
      }),
    };

    globalThis.CreateObject = vi.fn((type: string) => {
      if (type === 'roByteArray') return mockByteArray;
      if (type === 'roEVPCipher') return mockCipher;
      return null;
    });
  });

  describe('base64 utilities', () => {
    describe('base64Encode/base64Decode', () => {
      it('encodes a string to base64', () => {
        const result = hsCrypto.base64Encode(ascii);
        expect(result).toBe(base64);
        expect(mockByteArray.FromAsciiString).toHaveBeenCalledWith(ascii);
      });

      it('decodes base64 to string', () => {
        const result = hsCrypto.base64Decode(base64);
        expect(result).toBe(ascii);
        expect(mockByteArray.FromBase64String).toHaveBeenCalledWith(base64);
      });
    });

    describe('base64UrlEncode/base64UrlDecode', () => {
      it('encodes to base64url format', () => {
        const encoded = hsCrypto.base64UrlEncode(ascii);
        expect(encoded).toMatch(/^[A-Za-z0-9\-_]+$/);
      });

      it.each(['auth0|qa-staging-fixture', 'auth0|a', 'auth0|ab', 'auth0|abc'])('decodes unpadded JWT claims for %s', subject => {
        const claims = JSON.stringify({ sub: subject });
        const input = Buffer.from(claims).toString('base64url');
        mockByteArray.FromBase64String.mockImplementation((value: string) => {
          mockByteArray.ToAsciiString.mockReturnValue(Buffer.from(value, 'base64').toString('utf8'));
        });

        expect(JSON.parse(hsCrypto.base64UrlDecode(input))).toEqual({ sub: subject });
        expect(mockByteArray.FromBase64String).toHaveBeenCalledWith(Buffer.from(claims).toString('base64'));
      });

      it.each([undefined, null, 123, {}])('returns null for a non-string base64url input: %s', input => {
        expect(hsCrypto.base64UrlDecode(input)).toBeNull();
        expect(mockByteArray.FromBase64String).not.toHaveBeenCalled();
      });

      it('decodes from base64url format', () => {
        const input = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const result = hsCrypto.base64UrlDecode(input);
        expect(result).toBe(ascii);
      });
    });
  });

  describe('jwt', () => {
    describe('unpackJWT', () => {
      beforeEach(() => {
        globalThis.CreateObject = vi.fn((type: string) => {
          if (type === 'roByteArray') {
            return {
              FromBase64String: vi.fn(),
              ToAsciiString: vi.fn().mockReturnValue(JSON.stringify({ name: 'John Doe' })),
            };
          }
          return null;
        }) as any;
      });
      it('returns parsed payload from a JWT', () => {
        const payload = { name: 'John Doe' };
        const base64Payload = Buffer.from(JSON.stringify(payload)).toString('base64')
          .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const jwt = `header.${base64Payload}.signature`;

        const result = hsCrypto.unpackJWT(jwt);
        expect(result).toEqual(payload);
      });

      it('returns {} for malformed JWT', () => {
        const result = hsCrypto.unpackJWT('badtoken');
        expect(result).toEqual({});
      });
    });
  });

  describe('encryption', () => {
    describe('generic cipher hsEncrypt/hsDecrypt', () => {
      it('encrypts plain text to base64', () => {
        const result = hsCrypto.hsEncrypt(format, keyHex, ivHex, ascii);
        expect(result).toBe(base64);
        expect(mockCipher.Setup).toHaveBeenCalledWith(true, format, keyHex, ivHex, 1);
      });

      it('decrypts base64 to plain text', () => {
        const result = hsCrypto.hsDecrypt(format, keyHex, ivHex, base64);
        expect(result).toBe(ascii);
        expect(mockCipher.Setup).toHaveBeenCalledWith(false, format, keyHex, ivHex, 1);
      });

      it('returns null on cipher setup failure (encrypt)', () => {
        mockCipher.Setup.mockReturnValue(-1);
        const result = hsCrypto.hsEncrypt(format, keyHex, ivHex, ascii);
        expect(result).toBeNull();
      });

      it('returns null on cipher setup failure (decrypt)', () => {
        mockCipher.Setup.mockReturnValue(-1);
        const result = hsCrypto.hsDecrypt(format, keyHex, ivHex, base64);
        expect(result).toBeNull();
      });
    });

    describe('device encryption hsDeviceEncrypt/hsDeviceDecrypt', () => {
      describe('empty or invalid input', () => {
        it('hsDeviceEncrypt returns null for empty string and does not call CreateObject', () => {
          const createSpy = globalThis.CreateObject as any;
          const result = hsCrypto.hsDeviceEncrypt('');
          expect(result).toBeNull();
          expect(createSpy).not.toHaveBeenCalled();
        });

        it('hsDeviceEncrypt returns null for undefined', () => {
          const createSpy = globalThis.CreateObject as any;
          const result = hsCrypto.hsDeviceEncrypt(undefined as any);
          expect(result).toBeNull();
          expect(createSpy).not.toHaveBeenCalled();
        });

        it('hsDeviceDecrypt returns null for empty string and does not call CreateObject', () => {
          const createSpy = globalThis.CreateObject as any;
          const result = hsCrypto.hsDeviceDecrypt('');
          expect(result).toBeNull();
          expect(createSpy).not.toHaveBeenCalled();
        });

        it('hsDeviceDecrypt returns null for undefined', () => {
          const createSpy = globalThis.CreateObject as any;
          const result = hsCrypto.hsDeviceDecrypt(undefined as any);
          expect(result).toBeNull();
          expect(createSpy).not.toHaveBeenCalled();
        });
      });

      describe('valid input', () => {
        it('hsDeviceEncrypt encrypts a non-empty string and returns base64', () => {
          const mockEncryptedBA = { ToBase64String: vi.fn(() => 'encBase64Value') };
          const mockDeviceCrypto = { Encrypt: vi.fn(() => mockEncryptedBA) };
          const mockBA = {
            FromAsciiString: vi.fn(),
            ToBase64String: vi.fn(),
          };
          const createSpy = vi.spyOn(globalThis as any, 'CreateObject').mockImplementation((...args: any[]) => {
            const type = args[0] as string;
            if (type === 'roByteArray') return mockBA;
            if (type === 'roDeviceCrypto') return mockDeviceCrypto;
            return null;
          });
          const result = hsCrypto.hsDeviceEncrypt('payload');
          expect(result).toBe('encBase64Value');
          expect(mockBA.FromAsciiString).toHaveBeenCalledWith('payload');
          expect(mockDeviceCrypto.Encrypt).toHaveBeenCalled();
          createSpy.mockRestore();
        });

        it('hsDeviceDecrypt decrypts a base64 string and returns ascii', () => {
          const mockDecryptedBA = { ToAsciiString: vi.fn(() => 'plainTextValue') };
          const mockDeviceCrypto = { Decrypt: vi.fn(() => mockDecryptedBA) };
          const mockBA = {
            FromBase64String: vi.fn(),
            ToAsciiString: vi.fn(),
          };
          const createSpy = vi.spyOn(globalThis as any, 'CreateObject').mockImplementation((...args: any[]) => {
            const type = args[0] as string;
            if (type === 'roByteArray') return mockBA;
            if (type === 'roDeviceCrypto') return mockDeviceCrypto;
            return null;
          });
          const result = hsCrypto.hsDeviceDecrypt('cipherBase64Value');
          expect(result).toBe('plainTextValue');
          expect(mockBA.FromBase64String).toHaveBeenCalledWith('cipherBase64Value');
          expect(mockDeviceCrypto.Decrypt).toHaveBeenCalled();
          createSpy.mockRestore();
        });

        it('round-trips encrypt -> decrypt to original string', () => {
          const original = 'roundtrip-payload';
          let capturedPlain = '';
          const mockEncryptedBA = { ToBase64String: vi.fn(() => `enc(${capturedPlain})`) };
          const mockDecryptedBA = { ToAsciiString: vi.fn(() => capturedPlain) };

          const mockDeviceCrypto = {
            Encrypt: vi.fn(() => mockEncryptedBA),
            Decrypt: vi.fn(() => mockDecryptedBA),
          };

          const mockEncryptBA = {
            FromAsciiString: vi.fn((txt: string) => { capturedPlain = txt; }),
            ToBase64String: vi.fn(),
          };
          const mockDecryptBA = {
            FromBase64String: vi.fn(),
            ToAsciiString: vi.fn(),
          };

          const createSpy = vi.spyOn(globalThis as any, 'CreateObject').mockImplementation((...args: any[]) => {
            const type = args[0] as string;
            if (type === 'roByteArray') {
              // First call (encrypt path) uses mockEncryptBA until capturedPlain set; afterwards decrypt path uses mockDecryptBA
              return capturedPlain ? mockDecryptBA : mockEncryptBA;
            }
            if (type === 'roDeviceCrypto') return mockDeviceCrypto;
            return null;
          });

          const encrypted = hsCrypto.hsDeviceEncrypt(original);
          expect(encrypted).toBe(`enc(${original})`);
          const decrypted = hsCrypto.hsDeviceDecrypt(encrypted!);
          expect(decrypted).toBe(original);

          expect(mockDeviceCrypto.Encrypt).toHaveBeenCalled();
          expect(mockDeviceCrypto.Decrypt).toHaveBeenCalled();
          expect(mockEncryptedBA.ToBase64String).toHaveBeenCalled();
          expect(mockDecryptedBA.ToAsciiString).toHaveBeenCalled();

          createSpy.mockRestore();
        });
      });
    });
  });

  describe('hashing', () => {
    describe('hsSHA256', () => {
      it('handles success, setup failure, and null final value', () => {
        // Local mock objects
        const mockDigest: any = {
          Setup: vi.fn().mockReturnValue(0),
          Update: vi.fn(),
          Final: vi.fn().mockReturnValue(
            'a948904f2f0f479b8f8197694b30184b0d2e42f2e567f5b5f70e3f5f2d8c7c6d'
          ),
        };

        const mockByteArray: any = {
          FromAsciiString: vi.fn(),
        };

        // Localised CreateObject mock
        const createObjectSpy = vi
          .spyOn(globalThis as any, 'CreateObject')
          .mockImplementation((...args: unknown[]) => {
            const type = args[0] as string;
            if (type === 'roEVPDigest') return mockDigest;
            if (type === 'roByteArray') return mockByteArray;
            return null;
          });

        // --- Success case ---
        const resultSuccess = hsCrypto.hsSHA256('test');
        expect(resultSuccess).toBe(
          'a948904f2f0f479b8f8197694b30184b0d2e42f2e567f5b5f70e3f5f2d8c7c6d'
        );
        expect(mockDigest.Setup).toHaveBeenCalledWith('sha256');
        expect(mockByteArray.FromAsciiString).toHaveBeenCalledWith('test');
        expect(mockDigest.Update).toHaveBeenCalledWith(mockByteArray);
        expect(mockDigest.Final).toHaveBeenCalled();

        // --- Setup failure case ---
        mockDigest.Setup.mockReturnValueOnce(-1);
        const resultSetupFail = hsCrypto.hsSHA256('failcase');
        expect(resultSetupFail).toBeNull();

        // --- Final returns null case ---
        mockDigest.Setup.mockReturnValueOnce(0);
        mockDigest.Final.mockReturnValueOnce(null);
        const resultNullFinal = hsCrypto.hsSHA256('test');
        expect(resultNullFinal).toBeNull();

        // Restore global CreateObject after this test
        createObjectSpy.mockRestore();
      });
    });
  });
});