// The Roku JS host supplies a UTF-8 encoder and binary-string base64 functions.
// Keep raw buffers for the native crypto APIs. Never serialize them to the Scene.
export class ByteArray {
  constructor(public buffer = new ArrayBuffer(0)) {}

  FromAsciiString(value: string) {
    this.buffer = new TextEncoder().encode(value).buffer;
    return this;
  }

  ToAsciiString() {
    // Roku's JS host does not expose TextDecoder.
    let encoded = '';
    for (const byte of new Uint8Array(this.buffer)) encoded += '%' + byte.toString(16).padStart(2, '0');
    return decodeURIComponent(encoded);
  }

  FromBase64String(value: string) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    this.buffer = bytes.buffer;
    return this;
  }

  ToBase64String() {
    let binary = '';
    for (const byte of new Uint8Array(this.buffer)) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
}
