/**
 * Hosanna's WebP animation container reader.
 *
 * This is an original implementation of the public WebP RIFF container
 * specification. It intentionally does not implement the VP8/VP8L codecs:
 * web targets delegate each extracted still frame to their browser engine.
 */

const RIFF_HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;
const ANMF_HEADER_BYTES = 16;
const VP8X_ANIMATION_FLAG = 0x02;
const VP8X_ALPHA_FLAG = 0x10;
const VP8X_ICC_FLAG = 0x20;

interface RiffChunk {
  readonly fourCC: string;
  readonly payloadStart: number;
  readonly payloadSize: number;
  readonly payloadEnd: number;
  readonly nextOffset: number;
}

export interface ParsedWebPAnimationFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
  readonly dispose: boolean;
  readonly blend: boolean;
  readonly alphaPayload?: Uint8Array;
  readonly bitstreamFourCC: 'VP8 ' | 'VP8L';
  readonly bitstreamPayload: Uint8Array;
}

export interface ParsedWebPAnimation {
  readonly width: number;
  readonly height: number;
  readonly loopCount: number;
  readonly backgroundBgra: number;
  readonly iccProfile?: Uint8Array;
  readonly containerUsesAlpha: boolean;
  readonly frames: ParsedWebPAnimationFrame[];
}

export interface ParseWebPAnimationOptions {
  /** Called before retaining each frame so callers can reject hostile frame counts early. */
  readonly validateFrameCount?: (width: number, height: number, frameCount: number) => void;
}

/** Parse ANIM/ANMF metadata and materialize independently decodable frame files. */
export function parseWebPAnimation(
  source: ArrayBuffer | Uint8Array,
  options: ParseWebPAnimationOptions = {},
): ParsedWebPAnimation {
  const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
  if (!hasWebPContainerSignature(bytes)) {
    throw new Error('The content is not a WebP RIFF container');
  }

  const riffSize = readUint32(bytes, 4, 'RIFF size');
  if (riffSize < 4) {
    throw new Error('The WebP RIFF container has an invalid size');
  }
  const riffEnd = 8 + riffSize;
  if (!Number.isSafeInteger(riffEnd) || riffEnd > bytes.length) {
    throw new Error('The WebP RIFF container is truncated');
  }

  let width: number | undefined;
  let height: number | undefined;
  let animationFlag = false;
  let containerUsesAlpha = false;
  let backgroundBgra: number | undefined;
  let loopCount: number | undefined;
  let iccProfile: Uint8Array | undefined;
  const frames: ParsedWebPAnimationFrame[] = [];

  let offset = RIFF_HEADER_BYTES;
  while (offset < riffEnd) {
    const chunk = readChunk(bytes, offset, riffEnd, 'WebP');
    switch (chunk.fourCC) {
      case 'VP8X': {
        if (width !== undefined) {
          throw new Error('The WebP image contains multiple VP8X chunks');
        }
        if (iccProfile || backgroundBgra !== undefined || frames.length > 0) {
          throw new Error('The WebP VP8X chunk has invalid ordering');
        }
        if (chunk.payloadSize < 10) {
          throw new Error('The WebP VP8X chunk is truncated');
        }
        const flags = bytes[chunk.payloadStart];
        animationFlag = (flags & VP8X_ANIMATION_FLAG) !== 0;
        containerUsesAlpha = (flags & VP8X_ALPHA_FLAG) !== 0;
        width = readUint24(bytes, chunk.payloadStart + 4, 'VP8X canvas width') + 1;
        height = readUint24(bytes, chunk.payloadStart + 7, 'VP8X canvas height') + 1;
        break;
      }
      case 'ICCP':
        if (width === undefined || backgroundBgra !== undefined || frames.length > 0) {
          throw new Error('The WebP ICCP chunk appears after animation data');
        }
        if (iccProfile) {
          throw new Error('The WebP image contains multiple ICCP chunks');
        }
        iccProfile = bytes.subarray(chunk.payloadStart, chunk.payloadEnd);
        break;
      case 'ANIM':
        if (backgroundBgra !== undefined) {
          throw new Error('The WebP image contains multiple ANIM chunks');
        }
        if (chunk.payloadSize < 6) {
          throw new Error('The WebP ANIM chunk is truncated');
        }
        if (width === undefined || height === undefined || frames.length > 0) {
          throw new Error('The WebP ANIM chunk has invalid ordering');
        }
        backgroundBgra = readUint32(bytes, chunk.payloadStart, 'ANIM background');
        loopCount = readUint16(bytes, chunk.payloadStart + 4, 'ANIM loop count');
        break;
      case 'ANMF':
        if (backgroundBgra === undefined || loopCount === undefined) {
          throw new Error('A WebP ANMF chunk appears before ANIM');
        }
        if (width === undefined || height === undefined) {
          throw new Error('A WebP ANMF chunk appears before VP8X');
        }
        options.validateFrameCount?.(width, height, frames.length + 1);
        frames.push(parseAnimationFrame(bytes, chunk, width, height, frames.length));
        break;
      default:
        break;
    }
    offset = chunk.nextOffset;
  }

  if (!animationFlag || backgroundBgra === undefined || loopCount === undefined) {
    throw new Error('The content is not an animated WebP image');
  }
  if (width === undefined || height === undefined || width <= 0 || height <= 0) {
    throw new Error('The WebP image has invalid decoded dimensions');
  }
  if (width * height > 0xffffffff) {
    throw new Error('The WebP image has invalid decoded dimensions');
  }
  if (frames.length === 0) {
    throw new Error('The content is not a decodable WebP image');
  }

  return {
    width,
    height,
    loopCount,
    backgroundBgra,
    iccProfile,
    containerUsesAlpha,
    frames,
  };
}

/** Build one independently decodable still WebP immediately before native decoding. */
export function materializeWebPAnimationFrame(
  animation: ParsedWebPAnimation,
  frame: ParsedWebPAnimationFrame,
): Uint8Array {
  const hasAlpha = !!frame.alphaPayload ||
    (frame.bitstreamFourCC === 'VP8L' && (
      animation.containerUsesAlpha || losslessBitstreamHasAlpha(frame.bitstreamPayload)
    ));
  const chunks: Uint8Array[] = [];
  if (animation.iccProfile || frame.alphaPayload) {
    chunks.push(encodeVp8xChunk(
      frame.width,
      frame.height,
      !!animation.iccProfile,
      hasAlpha,
    ));
    if (animation.iccProfile) chunks.push(encodeChunk('ICCP', animation.iccProfile));
  }
  if (frame.alphaPayload) chunks.push(encodeChunk('ALPH', frame.alphaPayload));
  chunks.push(encodeChunk(frame.bitstreamFourCC, frame.bitstreamPayload));
  return encodeWebPFile(chunks);
}

function parseAnimationFrame(
  source: Uint8Array,
  chunk: RiffChunk,
  canvasWidth: number,
  canvasHeight: number,
  index: number,
): ParsedWebPAnimationFrame {
  if (chunk.payloadSize < ANMF_HEADER_BYTES) {
    throw new Error(`WebP frame ${index} has a truncated ANMF header`);
  }

  const header = chunk.payloadStart;
  const x = readUint24(source, header, `frame ${index} X`) * 2;
  const y = readUint24(source, header + 3, `frame ${index} Y`) * 2;
  const width = readUint24(source, header + 6, `frame ${index} width`) + 1;
  const height = readUint24(source, header + 9, `frame ${index} height`) + 1;
  const durationMs = readUint24(source, header + 12, `frame ${index} duration`);
  const flags = source[header + 15];

  const right = x + width;
  const bottom = y + height;
  if (
    !Number.isSafeInteger(right) ||
    !Number.isSafeInteger(bottom) ||
    width <= 0 ||
    height <= 0 ||
    right > canvasWidth ||
    bottom > canvasHeight
  ) {
    throw new Error(`WebP frame ${index} lies outside the animation canvas`);
  }

  const frameDataStart = header + ANMF_HEADER_BYTES;
  const encoded = parseFrameImage(
    source,
    frameDataStart,
    chunk.payloadEnd,
    index,
  );

  return {
    x,
    y,
    width,
    height,
    durationMs,
    dispose: (flags & 0x01) !== 0,
    // ANMF's B bit is inverted: 0 alpha-blends and 1 overwrites.
    blend: (flags & 0x02) === 0,
    ...encoded,
  };
}

function parseFrameImage(
  source: Uint8Array,
  start: number,
  end: number,
  frameIndex: number,
): Pick<ParsedWebPAnimationFrame, 'alphaPayload' | 'bitstreamFourCC' | 'bitstreamPayload'> {
  let alphaPayload: Uint8Array | undefined;
  let bitstreamFourCC: 'VP8 ' | 'VP8L' | undefined;
  let bitstreamPayload: Uint8Array | undefined;

  let offset = start;
  while (offset < end) {
    const chunk = readChunk(source, offset, end, `WebP frame ${frameIndex}`);
    switch (chunk.fourCC) {
      case 'ALPH':
        if (alphaPayload || bitstreamPayload) {
          throw new Error(`WebP frame ${frameIndex} has invalid alpha chunk ordering`);
        }
        alphaPayload = source.subarray(chunk.payloadStart, chunk.payloadEnd);
        break;
      case 'VP8 ':
      case 'VP8L':
        if (bitstreamPayload) {
          throw new Error(`WebP frame ${frameIndex} contains multiple image bitstreams`);
        }
        bitstreamFourCC = chunk.fourCC;
        bitstreamPayload = source.subarray(chunk.payloadStart, chunk.payloadEnd);
        break;
      default:
        break;
    }
    offset = chunk.nextOffset;
  }

  if (!bitstreamFourCC || !bitstreamPayload) {
    throw new Error(`WebP frame ${frameIndex} has no image bitstream`);
  }
  if (bitstreamFourCC === 'VP8L' && alphaPayload) {
    throw new Error(`WebP frame ${frameIndex} combines incompatible ALPH and VP8L chunks`);
  }

  return { alphaPayload, bitstreamFourCC, bitstreamPayload };
}

function losslessBitstreamHasAlpha(payload: Uint8Array): boolean {
  if (payload.length < 5 || payload[0] !== 0x2f) return false;
  const bits = (
    payload[1] |
    (payload[2] << 8) |
    (payload[3] << 16) |
    (payload[4] << 24)
  ) >>> 0;
  return ((bits >>> 28) & 0x01) !== 0;
}

function encodeVp8xChunk(
  width: number,
  height: number,
  hasIccProfile: boolean,
  hasAlpha: boolean,
): Uint8Array {
  const payload = new Uint8Array(10);
  payload[0] = (hasIccProfile ? VP8X_ICC_FLAG : 0) | (hasAlpha ? VP8X_ALPHA_FLAG : 0);
  writeUint24(payload, 4, width - 1);
  writeUint24(payload, 7, height - 1);
  return encodeChunk('VP8X', payload);
}

function encodeWebPFile(chunks: Uint8Array[]): Uint8Array {
  let chunksSize = 0;
  for (let index = 0; index < chunks.length; index++) {
    chunksSize += chunks[index].length;
  }
  const bytes = new Uint8Array(RIFF_HEADER_BYTES + chunksSize);
  writeFourCC(bytes, 0, 'RIFF');
  writeUint32(bytes, 4, 4 + chunksSize);
  writeFourCC(bytes, 8, 'WEBP');
  let offset = RIFF_HEADER_BYTES;
  for (let index = 0; index < chunks.length; index++) {
    bytes.set(chunks[index], offset);
    offset += chunks[index].length;
  }
  return bytes;
}

function encodeChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(CHUNK_HEADER_BYTES + payload.length + (payload.length & 1));
  writeFourCC(bytes, 0, fourCC);
  writeUint32(bytes, 4, payload.length);
  bytes.set(payload, CHUNK_HEADER_BYTES);
  return bytes;
}

function readChunk(
  bytes: Uint8Array,
  offset: number,
  containerEnd: number,
  context: string,
): RiffChunk {
  if (offset + CHUNK_HEADER_BYTES > containerEnd) {
    throw new Error(`${context} has a truncated chunk header`);
  }
  const fourCC = readFourCC(bytes, offset);
  const payloadSize = readUint32(bytes, offset + 4, `${context} ${fourCC} size`);
  const payloadStart = offset + CHUNK_HEADER_BYTES;
  const payloadEnd = payloadStart + payloadSize;
  const nextOffset = payloadEnd + (payloadSize & 1);
  if (
    !Number.isSafeInteger(payloadEnd) ||
    !Number.isSafeInteger(nextOffset) ||
    payloadEnd > containerEnd ||
    nextOffset > containerEnd
  ) {
    throw new Error(`${context} ${fourCC} chunk is truncated`);
  }
  return { fourCC, payloadStart, payloadSize, payloadEnd, nextOffset };
}

function hasWebPContainerSignature(bytes: Uint8Array): boolean {
  return bytes.length >= RIFF_HEADER_BYTES &&
    readFourCC(bytes, 0) === 'RIFF' &&
    readFourCC(bytes, 8) === 'WEBP';
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readUint16(bytes: Uint8Array, offset: number, context: string): number {
  assertReadable(bytes, offset, 2, context);
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint24(bytes: Uint8Array, offset: number, context: string): number {
  assertReadable(bytes, offset, 3, context);
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readUint32(bytes: Uint8Array, offset: number, context: string): number {
  assertReadable(bytes, offset, 4, context);
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0;
}

function assertReadable(
  bytes: Uint8Array,
  offset: number,
  size: number,
  context: string,
): void {
  if (offset < 0 || offset + size > bytes.length) {
    throw new Error(`${context} is truncated`);
  }
}

function writeFourCC(bytes: Uint8Array, offset: number, fourCC: string): void {
  if (fourCC.length !== 4) throw new Error('A RIFF FourCC must contain four characters');
  for (let index = 0; index < 4; index++) {
    bytes[offset + index] = fourCC.charCodeAt(index);
  }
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
