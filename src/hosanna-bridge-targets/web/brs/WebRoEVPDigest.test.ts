import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoEVPDigest } from './WebRoEVPDigest';
import { WebRoByteArray } from './WebRoByteArray';

describe('WebRoEVPDigest', () => {
  let digest: WebRoEVPDigest;
  const supportedAlgorithms = [
    'md5',
    'sha1',
    'sha224',
    'sha256',
    'sha384',
    'sha512',
  ];

  beforeEach(() => {
    digest = new WebRoEVPDigest();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Initialization', () => {
    it('should initialize with empty algorithmName and null hash', () => {
      expect(digest['algorithmName']).toBe('');
      expect(digest['hash']).toBeNull();
    });
  });

  describe('Setup', () => {
    supportedAlgorithms.forEach((algorithm) => {
      it(`should setup hash with valid algorithm ${algorithm}`, () => {
        const result = digest.Setup(algorithm);
        expect(result).toBe(0);
        expect(digest['algorithmName']).toBe(algorithm);
        expect(digest['hash']).not.toBeNull();
      });
    });

    it('should return -1 for unsupported algorithm', () => {
      const result = digest.Setup('unsupported');
      expect(result).toBe(-1);
      expect(digest['algorithmName']).toBe('');
      expect(digest['hash']).toBeNull();
    });
  });

  describe('Update and Final', () => {
    supportedAlgorithms.forEach((algorithm) => {
      it(`should update data and return final digest for ${algorithm}`, () => {
        digest.Setup(algorithm);
        const data = new WebRoByteArray(new Uint8Array([1, 2, 3]));
        digest.Update(data);
        const finalDigest = digest.Final();
        expect(finalDigest).not.toBe('');
      });
    });

    it('should return empty string if final is called without setup', () => {
      const result = digest.Final();
      expect(result).toBe('');
    });

    it(`should update data twice and return final digest for md5`, () => {
      const first = new WebRoByteArray();
      first.FromAsciiString('first');
      const second = new WebRoByteArray();
      second.FromAsciiString('second');
      digest.Setup('md5');
      digest.Update(first);
      digest.Update(second);
      const finalDigest = digest.Final();
      expect(finalDigest).toBe('95f4fb96482b97d5f2fb472598252ea2');
    });
  });

  describe('Process', () => {
    supportedAlgorithms.forEach((algorithm) => {
      it(`should process data and return digest for ${algorithm}`, () => {
        digest.Setup(algorithm);
        const data = new WebRoByteArray(new Uint8Array([1, 2, 3]));
        const result = digest.Process(data);
        expect(result).not.toBe('');
      });
    });

    it('should process data and return digest for sha1', () => {
      const data = new WebRoByteArray();
      data.FromAsciiString('leasure.');
      digest.Setup('sha1');
      const result = digest.Process(data);
      expect(result).toBe('3ffb0eaf91a7694ef6b397112fa0290fe3dbabb9');
    });
  });

  describe('Reinit', () => {
    supportedAlgorithms.forEach((algorithm) => {
      it(`should reinitialize the digest for ${algorithm}`, () => {
        digest.Setup(algorithm);
        const result = digest.Reinit();
        expect(result).toBe(0);
        expect(digest['hash']).not.toBeNull();
      });
    });
  });
});
