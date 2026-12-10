/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoByteArray } from './WebRoByteArray';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { WebFileSystem } from '../device/WebFileSystem';

describe('WebRoByteArray', () => {
  let byteArray: WebRoByteArray;

  beforeEach(() => {
    byteArray = new WebRoByteArray();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Initialization', () => {
    it('should initialize with an empty array', () => {
      expect(byteArray.Count()).toBe(0);
      expect(byteArray.IsEmpty()).toBe(true);
    });
  });

  describe('Array Operations', () => {
    it('should push and pop elements', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      expect(byteArray.Count()).toBe(2);
      expect(byteArray.Pop()).toBe(2);
      expect(byteArray.Count()).toBe(1);
    });

    it('should shift and unshift elements', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      expect(byteArray.Shift()).toBe(1);
      byteArray.Unshift(3);
      expect(byteArray.Shift()).toBe(3);
    });

    it('should clear the array', () => {
      byteArray.Push(1);
      byteArray.Clear();
      expect(byteArray.Count()).toBe(0);
      expect(byteArray.IsEmpty()).toBe(true);
    });

    it('should slice the array', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Push(3);
      const slicedArray = byteArray.Slice(1, 3);
      expect(slicedArray.Count()).toBe(2);
      expect(slicedArray.GetEntry(0)).toBe(2);
      expect(slicedArray.GetEntry(1)).toBe(3);
    });

    it('should append another byte array', () => {
      const anotherArray = new WebRoByteArray(new Uint8Array([3, 4]));
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Append(anotherArray);
      expect(byteArray.Count()).toBe(4);
      expect(byteArray.GetEntry(2)).toBe(3);
    });

    it('should delete entries', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Delete(0);
      expect(byteArray.GetEntry(0)).toBe(2);
    });

    it('should get and set entries', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.SetEntry(1, 3);
      expect(byteArray.GetEntry(1)).toBe(3);
    });

    it('should check if array is empty', () => {
      expect(byteArray.IsEmpty()).toBe(true);
      byteArray.Push(1);
      expect(byteArray.IsEmpty()).toBe(false);
    });

    it('should peek the last element', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      expect(byteArray.Peek()).toBe(2);
    });
  });

  describe('String Conversion', () => {
    it('should convert to and from ASCII string', () => {
      byteArray.FromAsciiString('hello');
      expect(byteArray.ToAsciiString()).toBe('hello');
    });

    it('should convert to and from Base64 string', () => {
      byteArray.FromAsciiString('hello');
      const base64 = byteArray.ToBase64String();
      byteArray.FromBase64String(base64);
      expect(byteArray.ToAsciiString()).toBe('hello');
    });

    it('should convert to and from Hex string', () => {
      byteArray.FromAsciiString('hello');
      const hex = byteArray.ToHexString();
      byteArray.FromHexString(hex);
      expect(byteArray.ToAsciiString()).toBe('hello');
    });
  });

  describe('Checksum', () => {
    it('should calculate CRC32 checksum', () => {
      byteArray.FromAsciiString('hello');
      expect(byteArray.GetCRC32()).toBe(0x3610a686);
    });
  });

  describe('Entry Operations', () => {
    it('should get and set entries', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.SetEntry(1, 3);
      expect(byteArray.GetEntry(1)).toBe(3);
    });

    it('should delete entries', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Delete(0);
      expect(byteArray.GetEntry(0)).toBe(2);
    });

    it('should append another byte array', () => {
      const anotherArray = new WebRoByteArray(new Uint8Array([3, 4]));
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Append(anotherArray);
      expect(byteArray.Count()).toBe(4);
      expect(byteArray.GetEntry(2)).toBe(3);
    });
  });

  describe('Enumeration', () => {
    it('should handle enumeration', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Reset();
      expect(byteArray.Next()).toBe(1);
      expect(byteArray.Next()).toBe(2);
      expect(byteArray.Next()).toBeUndefined();
    });

    it('should check if there is a next element', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Reset();
      expect(byteArray.IsNext()).toBe(true);
      byteArray.Next();
      byteArray.Next();
      expect(byteArray.IsNext()).toBe(false);
    });
  });

  describe('File Operations', () => {
    it('should read file into byte array', () => {
      const readFromFileSpy = vi
        .spyOn(byteArray as any, 'readFromFile')
        .mockReturnValue(new Uint8Array([1, 2, 3]));
      expect(byteArray.ReadFile('dummyPath')).toBe(true);
      expect(byteArray.Count()).toBe(3);
      readFromFileSpy.mockRestore();
    });

    it('should read bytes from the web filesystem', () => {
      const fileSystem = new WebFileSystem();
      fileSystem.writeFile('tmp:/test.txt', 'hello');

      expect(byteArray.ReadFile('tmp:/test.txt')).toBe(true);
      expect(byteArray.Count()).toBe(5);
      expect(byteArray.ToBase64String()).toBe(Buffer.from('hello').toString('base64'));
    });

    it('should write byte array to file', () => {
      const writeToFileSpy = vi
        .spyOn(byteArray as any, 'writeToFile')
        .mockReturnValue(true);
      byteArray.Push(1);
      byteArray.Push(2);
      expect(byteArray.WriteFile('dummyPath')).toBe(true);
      writeToFileSpy.mockRestore();
    });

    it('should write byte array content to the web filesystem', () => {
      const fileSystem = new WebFileSystem();
      byteArray.Push(1);
      byteArray.Push(2);
      byteArray.Push(3);

      expect(byteArray.WriteFile('cachefs:/rive/image.bin')).toBe(true);
      expect(Array.from(fileSystem.readBytes('cachefs:/rive/image.bin') || [])).toEqual([1, 2, 3]);
    });

    it('reports a rejected web byte write', () => {
      const fileSystem = new WebFileSystem();
      vi.spyOn(fileSystem, 'writeBytes').mockReturnValue(false);
      byteArray.Push(1);

      expect(byteArray.WriteFile('cachefs:/rejected.bin')).toBe(false);
    });

    it('should append byte array content to file', () => {
      const appendToFileSpy = vi
        .spyOn(byteArray as any, 'appendToFile')
        .mockReturnValue(true);
      byteArray.Push(1);
      byteArray.Push(2);
      expect(byteArray.AppendFile('dummyPath')).toBe(true);
      appendToFileSpy.mockRestore();
    });

    it('should append byte array content to the web filesystem', () => {
      const fileSystem = new WebFileSystem();
      fileSystem.writeBytes('cachefs:/rive/image.bin', new Uint8Array([1, 2]));
      byteArray.Push(3);
      byteArray.Push(4);

      expect(byteArray.AppendFile('cachefs:/rive/image.bin')).toBe(true);
      expect(Array.from(fileSystem.readBytes('cachefs:/rive/image.bin') || [])).toEqual([1, 2, 3, 4]);
    });
  });

  describe('Endian Check', () => {
    it('should check if CPU is little-endian', () => {
      expect(byteArray.IsLittleEndianCPU()).toBe(true);
    });
  });

  describe('Resize Capabilities', () => {
    it('should set resize capabilities', () => {
      byteArray.SetResize(10, false);
      expect(byteArray['maxSize']).toBe(10);
      expect(byteArray['resizable']).toBe(false);
    });
  });

  describe('Signed Values', () => {
    it('should get signed byte', () => {
      byteArray.Push(0xff);
      expect(byteArray.GetSignedByte(0)).toBe(-1);
    });

    it('should get signed long', () => {
      const data = new Uint8Array(new Int32Array([123456789]).buffer);
      byteArray = new WebRoByteArray(data);
      expect(byteArray.GetSignedLong(0)).toBe(123456789);
    });
  });

  describe('Byte Array', () => {
    it('should return the underlying ArrayBuffer', () => {
      byteArray.Push(1);
      byteArray.Push(2);
      const buffer = byteArray.getByteArrayBuffer();
      expect(buffer).toBeInstanceOf(ArrayBuffer);
      expect(new Uint8Array(buffer as ArrayBuffer)).toEqual(
        new Uint8Array([1, 2])
      );
    });
  });



  function base64UrlDecode(value: any): any {
    if (typeof value === 'string') {
      let padded = value;
      const paddingNeeded = (4 - (value.length % 4)) % 4;
      padded += '='.repeat(paddingNeeded);
      padded = padded.replace(/-/g, '+').replace(/_/g, '/');
      const ba = new WebRoByteArray();
      ba.FromBase64String(padded);
      return ba.ToAsciiString();
    } else {
      return null;
    }
  }


  /**
   * Unpacks a JSON Web Token (JWT) and extracts its payload.
   *
   * @param jwt - The JWT string to unpack.
   * @returns The parsed payload as a JSON object, or an empty object if the JWT is invalid.
   */
  function unpackJWT(jwt: string): JsonData {
    console.info("Unpacking JWT:", jwt);

    if (typeof jwt !== "string") {
      console.warn("Cannot unpackJWT: Invalid JWT type:", typeof jwt);
      return {};
    }
    const segments = jwt.split(".");
    if (segments.length < 2) {
      console.warn("Cannot unpackJWT: Invalid format");
      return {};
    }

    try {
      let payload = segments[1].replace(/-/g, "+").replace(/_/g, "/");
      while (payload.length % 4 !== 0) {
        payload += "=";
      }

      const decodedString = base64UrlDecode(payload);
      const parsed = JSON.parse(decodedString);

      console.info("JWT token unpacked successfully");
      return parsed;
    } catch (error) {
      console.error("Error unpacking JWT:", error);
      return {};
    }
  }


  //comment in for sanity test and provide token
  it.skip('unpacks a real JWT and matches reference client code', () => {
    const token = 'READACTED';

    // Reference client code
    function getUserInfoByIdToken(idToken: string | undefined): Record<string, unknown> | undefined {
      if (!idToken) return undefined;
      try {
        const base64Url = idToken.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(
          atob(base64)
            .split('')
            .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        );
        return JSON.parse(jsonPayload);
      } catch {
        return undefined;
      }
    }

    const expected = getUserInfoByIdToken(token);
    const actual = unpackJWT(token);
    expect(actual).toEqual(expected);
  });

});
