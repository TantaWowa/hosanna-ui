/* eslint-disable @typescript-eslint/no-explicit-any */
import { DeviceCryptoEncryptType, ISGROByteArray, ISGRODeviceCrypto, ISGROEVPCipher, ISGROEVPDigest, JsonData } from '@hs-src/hosanna-bridge-core/brs-api';
import { REDACTED_LOG_VALUE, redactLogError } from '@hs-src/hosanna-bridge-core/log-redaction';

/**
 * Decodes a base64 encoded string.
 *
 * @param value - The base64 encoded string to decode.
 * @returns The decoded string, or `null` if the input is not a string.
 */
export function base64Decode(value: any): any {
  if (typeof value === 'string') {
    const decoded = CreateObject<ISGROByteArray>("roByteArray");
    decoded.FromBase64String(value);
    return decoded.ToAsciiString();
  } else {
    return null;
  }
}

/**
 * Encodes a string to base64 format.
 *
 * @param value - The string to encode.
 * @returns The base64 encoded string, or `null` if the input is not a string.
 */
export function base64Encode(value: any): any {
  if (typeof value === 'string') {
    const ba = CreateObject<ISGROByteArray>("roByteArray");
    ba.FromAsciiString(value);
    return ba.ToBase64String();
  } else {
    return null;
  }
}

/**
 * Encodes a string to base64 URL-safe format.
 *
 * @param value - The string to encode.
 * @returns The base64 URL-safe encoded string, or `null` if the input is not a string.
 */
export function base64UrlEncode(value: any): any {
  if (typeof value === 'string') {
    const ba = CreateObject<ISGROByteArray>("roByteArray");
    ba.FromAsciiString(value);
    const encoded = ba.ToBase64String();
    return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } else {
    return null;
  }
}

/**
 * Decodes a base64 URL-safe encoded string.
 *
 * @param value - The base64 URL-safe encoded string to decode.
 * @returns The decoded string, or `null` if the input is not a string.
 */
export function base64UrlDecode(value: any): any {
  if (typeof value === 'string') {
    let padded: string = value;
    const paddingNeeded = (4 - (padded.length % 4)) % 4;
    padded += '='.repeat(paddingNeeded);
    padded = padded.replace(/-/g, '+').replace(/_/g, '/');
    const ba = CreateObject<ISGROByteArray>("roByteArray");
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
export function unpackJWT(jwt: string): JsonData {
  console.info("Unpacking JWT:", REDACTED_LOG_VALUE);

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

    const decodedString = base64Decode(payload);
    const parsed = JSON.parse(decodedString);

    console.info("JWT token unpacked successfully");
    return parsed;
  } catch (error) {
    console.error("Error unpacking JWT:", redactLogError(error));
    return {};
  }
}

/**
 * Encrypts a plaintext string using the specified format, key, and IV.
 *
 * @param format - The encryption format (e.g., AES).
 * @param keyHex - The encryption key in hexadecimal format.
 * @param ivHex - The initialization vector in hexadecimal format.
 * @param plainText - The plaintext string to encrypt.
 * @param padding - Whether to use padding (default: true).
 * @returns The encrypted string in base64 format, or `null` if encryption fails.
 */
export function hsEncrypt(format: string, keyHex: string, ivHex: string, plainText: string, padding: boolean = true): string | null {
  try {
    const cipher: any = CreateObject<ISGROEVPCipher>("roEVPCipher");
    const setupResult = cipher.Setup(true, format, keyHex, ivHex, padding ? 1 : 0);
    if (setupResult !== 0) {
      console.error('hsEncrypt: Failed to setup cipher');
      return null;
    }
    const ba = CreateObject<ISGROByteArray>("roByteArray");
    const input = ba.FromAsciiString(plainText);
    const result = cipher.Process(input);
    return result?.ToBase64String() ?? null;
  } catch (e) {
    console.error('hsEncrypt: Error during encryption', e);
    return null;
  }
}

/**
 * Decrypts a base64-encoded ciphertext using the specified format, key, and IV.
 *
 * @param format - The decryption format (e.g., AES).
 * @param keyHex - The decryption key in hexadecimal format.
 * @param ivHex - The initialization vector in hexadecimal format.
 * @param base64CipherText - The ciphertext in base64 format to decrypt.
 * @param padding - Whether to use padding (default: true).
 * @returns The decrypted plaintext string, or `null` if decryption fails.
 */
export function hsDecrypt(format: string, keyHex: string, ivHex: string, base64CipherText: string, padding: boolean = true): string | null {
  try {
    const cipher: any = CreateObject<ISGROEVPCipher>("roEVPCipher");
    const setupResult = cipher.Setup(false, format, keyHex, ivHex, padding ? 1 : 0);
    if (setupResult !== 0) {
      console.error('hsDecrypt: Failed to setup cipher');
      return null;
    }
    const ba: any = CreateObject<ISGROByteArray>("roByteArray");
    const encryptedBytes = ba.FromBase64String(base64CipherText);
    const result = cipher.Process(encryptedBytes);
    return result?.ToAsciiString() ?? null;
  } catch (e) {
    console.error('hsDecrypt: Error during decryption', e);
    return null;
  }
}

/**
 * Computes the SHA-256 hash of the input string.
 *
 * @param text - The input string to hash.
 * @returns The SHA-256 hash as a hexadecimal string, or `null` if hashing fails.
 */
export function hsSHA256(text: string): string | null {
  try {
    const digest = CreateObject<ISGROEVPDigest>("roEVPDigest");
    const byteArray = CreateObject<ISGROByteArray>("roByteArray");
    const setupResult = digest.Setup("sha256");
    if (setupResult !== 0) {
      console.error("hsSHA256: Failed to setup SHA-256 digest");
      return null;
    }

    byteArray.FromAsciiString(text);
    digest.Update(byteArray);
    return digest.Final() ?? null;
  } catch (e) {
    console.error("hsSHA256: Error computing hash", e);
    return null;
  }
}

/**
 * Encrypts the given data using device-specific encryption.
 * Returns null for empty string
 *
 * @param data - The data to encrypt.
 * @param encType - The encryption type to use (default: Device).
 * @returns The encrypted data as a base64-encoded string, or null if encryption fails.
 */
export function hsDeviceEncrypt(data: string, encType = DeviceCryptoEncryptType.Device): string | null {
  if (!data) {
    return null;
  }
  try {
    const ba = CreateObject<ISGROByteArray>("roByteArray");
    ba.FromAsciiString(data);
    const deviceCrypto = CreateObject<ISGRODeviceCrypto>("roDeviceCrypto");
    const encryptedBa = deviceCrypto.Encrypt(ba, encType);
    return encryptedBa?.ToBase64String() ?? null;
  } catch (e) {
    console.error("hsDeviceEncrypt: Error during device encryption", e);
    return null;
  }
}

/**
 * Decrypts the given encrypted data using device-specific decryption.
 * Returns null for empty string
 *
 * @param encryptedData - The encrypted data to decrypt.
 * @param encType - The encryption type to use (default: Device).
 * @returns The decrypted data as a string, or null if decryption fails.
 */
export function hsDeviceDecrypt(encryptedData: string, encType = DeviceCryptoEncryptType.Device): string | null {
  if (!encryptedData) {
    return null;
  }
  try {
    const ba = CreateObject<ISGROByteArray>("roByteArray");
    ba.FromBase64String(encryptedData);
    const deviceCrypto = CreateObject<ISGRODeviceCrypto>("roDeviceCrypto");
    const decryptedBa = deviceCrypto.Decrypt(ba, encType);
    return decryptedBa?.ToAsciiString() ?? null;
  } catch (e) {
    console.error("hsDeviceDecrypt: Error during device decryption", e);
    return null;
  }
}
