import * as CryptoJS from 'crypto-js';
import { ISGROEVPDigest } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoByteArray } from './WebRoByteArray';

// Try to use Node.js crypto if available (for tests), otherwise use crypto-js
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let nodeCrypto: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  nodeCrypto = require('crypto');
} catch {
  // Browser environment
}

export class WebRoEVPDigest extends WebBrsComponent implements ISGROEVPDigest {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private hash: any = null; // Can be Node.js Hash or CryptoJS Hasher
  private algorithmName: string = '';
  private useNodeCrypto: boolean = false;

  constructor() {
    super('roEVPDigest');
  }

  private setupHash(algorithm: string): number {
    try {
      // Use Node.js crypto if available (for tests), otherwise use crypto-js
      if (nodeCrypto?.createHash) {
        this.hash = nodeCrypto.createHash(algorithm);
        this.useNodeCrypto = true;
      } else {
        // Use crypto-js for browser environment
        switch (algorithm) {
          case 'md5':
            this.hash = CryptoJS.algo.MD5.create();
            break;
          case 'sha1':
            this.hash = CryptoJS.algo.SHA1.create();
            break;
          case 'sha224':
            // SHA-224 is not directly supported in crypto-js, but we can use SHA-256 and truncate
            this.hash = CryptoJS.algo.SHA256.create();
            break;
          case 'sha256':
            this.hash = CryptoJS.algo.SHA256.create();
            break;
          case 'sha384':
            this.hash = CryptoJS.algo.SHA384.create();
            break;
          case 'sha512':
            this.hash = CryptoJS.algo.SHA512.create();
            break;
          default:
            this.hash = null;
            return -1;
        }
        this.useNodeCrypto = false;
      }
      this.algorithmName = algorithm;
      return 0;
    } catch {
      this.hash = null;
      this.algorithmName = '';
      this.useNodeCrypto = false;
      return -1;
    }
  }

  private updateData(data: Uint8Array) {
    if (this.hash) {
      try {
        if (this.useNodeCrypto) {
        // Node.js crypto: use Buffer directly
          this.hash.update(Buffer.from(data));
        } else {
          // crypto-js: convert to WordArray
          const wordArray = CryptoJS.lib.WordArray.create(Buffer.from(data));
          this.hash.update(wordArray);
        }
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  private finalResult() {
    if (this.hash) {
      try {
        let digest: string;
        if (this.useNodeCrypto) {
          // Node.js crypto: use digest('hex')
          digest = this.hash.digest('hex');
        } else {
          // crypto-js: use finalize().toString()
          digest = this.hash.finalize().toString();

          // Handle SHA-224: crypto-js doesn't support it directly, so we use SHA-256 and truncate to 224 bits (56 hex chars)
          if (this.algorithmName === 'sha224') {
            digest = digest.substring(0, 56); // 224 bits = 56 hex characters
          }
        }

        this.hash = null;
        this.useNodeCrypto = false;
        return digest;
      } catch {
        return '';
      }
    }
    return '';
  }

  // Returns the digest of data passed in by previous calls to Update() as a hex string
  Final(): string {
    return this.finalResult();
  }

  // Digests the provided data
  Process(data: WebRoByteArray): string {
    if (this.algorithmName !== '' && this.setupHash(this.algorithmName) === 0) {
      if (this.updateData(data.getByteArray())) {
        return this.finalResult();
      }
    }
    return '';
  }

  // Re-initializes an existing message digest context. This can be called to reuse an existing roEVPDigest object to digest new data
  Reinit(): number {
    return this.algorithmName !== '' ? this.setupHash(this.algorithmName) : -1;
  }

  // Initializes a new message digest context
  Setup(algorithmName: string): number {
    const supportedAlgorithmNames = ['md5', 'sha1', 'sha224', 'sha256', 'sha384', 'sha512'];
    if (!supportedAlgorithmNames.includes(algorithmName)) {
      return -1;
    }
    this.algorithmName = algorithmName;
    return this.setupHash(algorithmName);
  }

  // Adds more data to be digested
  Update(data: WebRoByteArray): void {
    this.updateData(data.getByteArray());
  }
}
