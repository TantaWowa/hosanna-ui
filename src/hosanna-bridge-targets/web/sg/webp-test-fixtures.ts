export interface TestWebPFrame {
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  readonly durationMs?: number;
  readonly dispose?: boolean;
  readonly blend?: boolean;
  readonly alphaPayload?: Uint8Array;
  readonly bitstreamFourCC?: 'VP8 ' | 'VP8L';
  readonly bitstreamPayload?: Uint8Array;
  readonly unknownChunks?: Array<{ fourCC: string; payload: Uint8Array }>;
}

export interface TestWebPAnimation {
  readonly width: number;
  readonly height: number;
  readonly loopCount?: number;
  readonly backgroundBgra?: number;
  readonly frames: TestWebPFrame[];
  readonly iccProfile?: Uint8Array;
  readonly animationFlag?: boolean;
  readonly chunksBeforeAnimation?: Array<{ fourCC: string; payload: Uint8Array }>;
}

export function buildTestWebPAnimation(options: TestWebPAnimation): Uint8Array {
  const vp8x = new Uint8Array(10);
  vp8x[0] = (options.animationFlag === false ? 0 : 0x02) |
    (options.iccProfile ? 0x20 : 0);
  writeUint24(vp8x, 4, options.width - 1);
  writeUint24(vp8x, 7, options.height - 1);

  const anim = new Uint8Array(6);
  writeUint32(anim, 0, options.backgroundBgra ?? 0);
  writeUint16(anim, 4, options.loopCount ?? 0);

  const chunks = [encodeTestRiffChunk('VP8X', vp8x)];
  if (options.iccProfile) chunks.push(encodeTestRiffChunk('ICCP', options.iccProfile));
  for (const chunk of options.chunksBeforeAnimation ?? []) {
    chunks.push(encodeTestRiffChunk(chunk.fourCC, chunk.payload));
  }
  chunks.push(encodeTestRiffChunk('ANIM', anim));
  for (let index = 0; index < options.frames.length; index++) {
    chunks.push(encodeTestRiffChunk('ANMF', encodeFrame(options.frames[index])));
  }
  return encodeWebP(chunks);
}

export function encodeTestRiffChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length + (payload.length & 1));
  writeFourCC(bytes, 0, fourCC);
  writeUint32(bytes, 4, payload.length);
  bytes.set(payload, 8);
  return bytes;
}

export function fourCCsInWebP(bytes: Uint8Array): string[] {
  const result: string[] = [];
  let offset = 12;
  const end = 8 + readUint32(bytes, 4);
  while (offset < end) {
    const fourCC = readFourCC(bytes, offset);
    result.push(fourCC);
    const size = readUint32(bytes, offset + 4);
    offset += 8 + size + (size & 1);
  }
  return result;
}

export function readTestUint24(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function encodeFrame(frame: TestWebPFrame): Uint8Array {
  const header = new Uint8Array(16);
  writeUint24(header, 0, (frame.x ?? 0) / 2);
  writeUint24(header, 3, (frame.y ?? 0) / 2);
  writeUint24(header, 6, frame.width - 1);
  writeUint24(header, 9, frame.height - 1);
  writeUint24(header, 12, frame.durationMs ?? 100);
  header[15] = (frame.dispose ? 0x01 : 0) | (frame.blend === false ? 0x02 : 0);

  const chunks: Uint8Array[] = [];
  if (frame.alphaPayload) chunks.push(encodeTestRiffChunk('ALPH', frame.alphaPayload));
  for (const unknown of frame.unknownChunks ?? []) {
    chunks.push(encodeTestRiffChunk(unknown.fourCC, unknown.payload));
  }
  chunks.push(encodeTestRiffChunk(
    frame.bitstreamFourCC ?? 'VP8L',
    frame.bitstreamPayload ?? new Uint8Array([0x2f, 0, 0, 0, 0]),
  ));
  return concatenate([header, ...chunks]);
}

function encodeWebP(chunks: Uint8Array[]): Uint8Array {
  const payload = concatenate(chunks);
  const bytes = new Uint8Array(12 + payload.length);
  writeFourCC(bytes, 0, 'RIFF');
  writeUint32(bytes, 4, 4 + payload.length);
  writeFourCC(bytes, 8, 'WEBP');
  bytes.set(payload, 12);
  return bytes;
}

function concatenate(parts: Uint8Array[]): Uint8Array {
  let size = 0;
  for (const part of parts) size += part.length;
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function writeFourCC(bytes: Uint8Array, offset: number, fourCC: string): void {
  for (let index = 0; index < 4; index++) bytes[offset + index] = fourCC.charCodeAt(index);
}

function writeUint16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function writeUint24(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
}

function writeUint32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}
