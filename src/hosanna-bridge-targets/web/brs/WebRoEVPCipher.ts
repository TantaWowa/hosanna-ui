/* eslint-disable @typescript-eslint/no-explicit-any */
import * as crypto from 'crypto';
import { ISGROEVPCipher } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoByteArray } from './WebRoByteArray';

export class WebRoEVPCipher extends WebBrsComponent implements ISGROEVPCipher {
  private cipher: ReturnType<typeof crypto.createCipheriv> | null = null;
  private cipherEncrypt: boolean = false;
  private cipherFormat: string = '';
  private cipherKey: string = '';
  private cipherIV: string = '';
  private cipherPadding: boolean = false;

  private validFormats = [
    'bf-cbc',
    'bf',
    'bf-cfb',
    'bf-ecb',
    'bf-ofb',
    'des-cbc',
    'des',
    'des-cfb',
    'des-ecb',
    'des-ofb',
    'des-ede-cbc',
    'des-ede',
    'des-ede-cfb',
    'des-ede-ofb',
    'des-ede3-cbc',
    'des-ede3',
    'des3',
    'des-ede3-cfb',
    'des-ede3-ofb',
    'desx',
    'desx-cbc',
    'aes-128-cbc',
    'aes-192-cbc',
    'aes-256-cbc',
    'aes-128',
    'aes-192',
    'aes-256',
    'aes-128-cfb',
    'aes-192-cfb',
    'aes-256-cfb',
    'aes-128-cfb1',
    'aes-192-cfb1',
    'aes-256-cfb1',
    'aes-128-cfb8',
    'aes-192-cfb8',
    'aes-256-cfb8',
    'aes-128-ecb',
    'aes-192-ecb',
    'aes-256-ecb',
    'aes-128-ofb',
    'aes-192-ofb',
    'aes-256-ofb',
  ];

  constructor() {
    super('roEVPCipher');
  }

  private setupCipher(encrypt: boolean, format: string, key: string, iv: string, padding: boolean) {
    if (!this.validFormats.includes(format)) {
      console.error(`error,[roEVPCipher] Invalid format: ${format}`);
      return -1;
    }
    try {
      this.cipherEncrypt = encrypt;
      this.cipherFormat = format;
      this.cipherKey = key;
      this.cipherIV = iv;
      this.cipherPadding = padding;
      if (encrypt) {
        this.cipher = crypto.createCipheriv(format, Buffer.from(key, 'hex'), Buffer.from(iv, 'hex'));
      } else {
        this.cipher = crypto.createDecipheriv(format, Buffer.from(key, 'hex'), Buffer.from(iv, 'hex'));
      }
      if (this.cipher) {
        this.cipher.setAutoPadding(padding);
      }
      return 0;
    } catch (err: any) {
      console.error(`error,[roEVPCipher] Setup error: ${err.message}`);
      this.cipher = null;
      this.cipherFormat = '';
      this.cipherKey = '';
      this.cipherIV = '';
      return -1;
    }
  }

  private updateData(data: Uint8Array) {
    if (this.cipher) {
      try {
        return this.cipher.update(Buffer.from(data));
      } catch {
        return Buffer.from('');
      }
    }
    return Buffer.from('');
  }

  private finalResult() {
    if (this.cipher) {
      try {
        const encrypted = this.cipher.final();
        this.cipher = null;
        return encrypted;
      } catch (err: any) {
        console.error(`error,[roEVPCipher] Error: ${err.message}`);
        this.cipher = null;
        return null;
      }
    }
    return Buffer.from('');
  }

  //Signals that all data has been submitted by previous calls to Update()
  Final(): any {
    const finalResult = this.finalResult();
    return finalResult ? new WebRoByteArray(new Uint8Array(finalResult)) : null;
  }

  // Processes the included roByteArray containing encrypted/decrypted data
  Process(data: WebRoByteArray | null) {
    if (!data) return null;
    if (
      this.cipherFormat !== '' &&
      this.cipherKey !== '' &&
      // this.cipherIV !== "" &&
      this.setupCipher(this.cipherEncrypt, this.cipherFormat, this.cipherKey, this.cipherIV, this.cipherPadding) === 0
    ) {
      const result = this.updateData(data.getByteArray());
      const finalResult = this.finalResult();
      if (finalResult) {
        return new WebRoByteArray(new Uint8Array([...result, ...finalResult]));
      }
      return null;
    }
    return null;
  }

  // Reinitializes an existing cipher context. This can be called to reuse an existing roEVPCipher object to encrypt new data
  Reinit(): number {
    if (this.cipherFormat !== '' && this.cipherKey !== '' && this.cipherIV !== '') {
      return this.setupCipher(this.cipherEncrypt, this.cipherFormat, this.cipherKey, this.cipherIV, this.cipherPadding);
    }
    return -1;
  }

  // Configures and initializes a new cipher context
  Setup(encrypt: boolean, format: string, key: string, iv: string, padding: number): number {
    return this.setupCipher(encrypt, format, key, iv, padding === 1);
  }

  // Updates the included roByteArray containing encrypted/decrypted data
  Update(data: WebRoByteArray): any {
    return new WebRoByteArray(this.updateData(data.getByteArray()));
  }
}
