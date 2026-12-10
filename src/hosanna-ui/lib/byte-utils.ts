export function toArrayBuffer(src: ArrayBuffer | ArrayBufferView): ArrayBuffer {
  if (src instanceof ArrayBuffer) return src;

  const { buffer, byteOffset, byteLength } = src;

  // If backing store isn't a real ArrayBuffer, copy it
  if (!(buffer instanceof ArrayBuffer)) {
    const copy = new Uint8Array(byteLength);
    copy.set(new Uint8Array(buffer as ArrayBufferLike, byteOffset, byteLength));
    return copy.buffer;
  } else {
    // Copy via typed arrays to avoid ambiguous ArrayBuffer.slice warnings
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const out = new Uint8Array(byteLength);
    out.set(view);
    return out.buffer;
  }
}

/** base64 -> ArrayBuffer (not SharedArrayBuffer) */
export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const ab = new ArrayBuffer(bin.length);                   // explicit ArrayBuffer backing
  const u8 = new Uint8Array(ab);
  for (let i = 0; i < bin.length; i++) {
    u8[i] = bin.charCodeAt(i);
  }
  return ab;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const u8 = new Uint8Array(bin.length as number);
  for (let i = 0; i < bin.length; i++) {
    u8[i] = bin.charCodeAt(i);
  }
  return u8;
}
