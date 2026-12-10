import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import { WebRoEVPCipher } from './WebRoEVPCipher';
import { WebRoByteArray } from './WebRoByteArray';

describe('WebRoEVPCipher', () => {
  let cipher: WebRoEVPCipher;
  let key: string;
  let iv: string;

  beforeEach(() => {
    cipher = new WebRoEVPCipher();
    key = crypto.randomBytes(32).toString('hex');
    iv = crypto.randomBytes(16).toString('hex');
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Setup', () => {
    it('should setup cipher correctly for encryption with valid format', () => {
      const result = cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      expect(result).toBe(0);
    });

    it('should setup cipher correctly for decryption with valid format', () => {
      const result = cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      expect(result).toBe(0);
    });

    it('should return error for invalid format', () => {
      const result = cipher.Setup(
        true,
        'invalid-format',
        '00112233445566778899aabbccddeeff',
        '0102030405060708',
        1
      );
      expect(result).toBe(-1);
    });
  });

  describe('Process', () => {
    it('should process data correctly with valid format', () => {
      cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      const data = new WebRoByteArray(Buffer.from('Hello, World!'));
      const result = cipher.Process(data);
      expect(result).not.toBeNull();
    });
  });

  describe('Final', () => {
    it('should finalize encryption correctly with valid format', () => {
      cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      cipher.Update(new WebRoByteArray(Buffer.from('Hello, World!')));
      const finalResult = cipher.Final();
      expect(finalResult).not.toBeNull();
    });
  });

  describe('Reinit', () => {
    it('should reinitialize cipher correctly with valid format', () => {
      cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      const result = cipher.Reinit();
      expect(result).toBe(0);
    });
  });

  describe('Update', () => {
    it('should update data correctly with valid format', () => {
      cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      const data = new WebRoByteArray(Buffer.from('Hello, World!'));
      const result = cipher.Update(data);
      expect(result).not.toBeNull();
    });
  });

  describe('Encryption and Decryption', () => {
    it('should encrypt and decrypt a message correctly using Process() method', () => {
      const message = 'This is a secret message';
      const messageByteArray = new WebRoByteArray();
      messageByteArray.FromAsciiString(message);

      // Encrypt the message
      cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      const encrypted = cipher.Process(messageByteArray);
      expect(encrypted).not.toBeNull();

      // Decrypt the message
      cipher.Setup(false, 'aes-256-cbc', key, iv, 1);
      const decrypted = cipher.Process(encrypted);
      expect(decrypted).not.toBeNull();

      expect(decrypted?.ToAsciiString()).toBe(message);
    });

    it('should encrypt and decrypt a message correctly using Update() and Final() methods', () => {
      const message = 'This is a secret message';
      const messageByteArray = new WebRoByteArray();
      messageByteArray.FromAsciiString(message);

      // Encrypt the message
      cipher.Setup(true, 'aes-256-cbc', key, iv, 1);
      const encryptedFirstPart = cipher.Update(messageByteArray);
      const encryptedFinalPart = cipher.Final();

      // Decrypt the message
      cipher.Setup(false, 'aes-256-cbc', key, iv, 1);
      const decryptedFirstPart = cipher.Update(encryptedFirstPart);
      const decryptedFinalPart = cipher.Update(encryptedFinalPart);
      const finalDecrypted = cipher.Final();

      const decryptedMessage =
        decryptedFirstPart?.ToAsciiString() +
        decryptedFinalPart?.ToAsciiString() +
        finalDecrypted?.ToAsciiString();
      expect(decryptedMessage).toBe(message);
    });
  });
});
