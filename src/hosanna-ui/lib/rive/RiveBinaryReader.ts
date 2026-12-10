import { ISGROByteArray } from '@hs-src/hosanna-bridge-core/brs-api';

export interface RiveByteRange {
  offset: number;
  length: number;
}

/**
 * Port of Rive's C++ BinaryReader.
 *
 * The implementation deliberately reads through the roByteArray-compatible
 * interface so the same source runs on Roku and its browser simulator.
 */
export class RiveBinaryReader {
  offset = 0;

  constructor(readonly bytes: ISGROByteArray) {}

  get length(): number {
    return this.bytes.Count();
  }

  get reachedEnd(): boolean {
    return this.offset >= this.length;
  }

  readByte(): number {
    this.ensureAvailable(1);
    const value = this.bytes.GetEntry(this.offset);
    this.offset++;
    if (value === undefined) throw new Error('Rive binary byte is missing');
    return value;
  }

  readVarUint(): number {
    let value = 0;
    let multiplier = 1;
    for (let index = 0; index < 10; index++) {
      const byte = this.readByte();
      value += (byte & 0x7f) * multiplier;
      if ((byte & 0x80) === 0) {
        if (value > 9007199254740991) {
          throw new Error('Rive varuint exceeds the JavaScript safe integer range');
        }
        return value;
      }
      multiplier *= 128;
    }
    throw new Error('Rive varuint is malformed');
  }

  readUint32(): number {
    this.ensureAvailable(4);
    const value =
      this.byteAt(this.offset) +
      this.byteAt(this.offset + 1) * 256 +
      this.byteAt(this.offset + 2) * 65536 +
      this.byteAt(this.offset + 3) * 16777216;
    this.offset += 4;
    return value;
  }

  readFloat32(): number {
    const bits = this.readUint32();
    const sign = (bits & 0x80000000) === 0 ? 1 : -1;
    const exponent = Math.floor(bits / 8388608) & 0xff;
    const mantissa = bits & 0x7fffff;
    if (exponent === 0xff) {
      throw new Error('Rive binary contains a non-finite float');
    }
    if (exponent === 0) {
      return sign * mantissa * Math.pow(2, -149);
    }
    return sign * (1 + mantissa / 8388608) * Math.pow(2, exponent - 127);
  }

  readString(): string {
    const range = this.readBytes();
    return decodeUtf8(this.bytes, range);
  }

  readBytes(): RiveByteRange {
    const length = this.readVarUint();
    this.ensureAvailable(length);
    const range = { offset: this.offset, length };
    this.offset += length;
    return range;
  }

  skipBytes(length: number): void {
    this.ensureAvailable(length);
    this.offset += length;
  }

  private byteAt(index: number): number {
    const value = this.bytes.GetEntry(index);
    if (value === undefined) throw new Error(`Rive binary byte ${index} is missing`);
    return value;
  }

  private ensureAvailable(length: number): void {
    if (length < 0 || this.offset + length > this.length) {
      throw new Error(
        `Rive binary is truncated at byte ${this.offset}; requested ${length} byte(s)`
      );
    }
  }
}

function decodeUtf8(bytes: ISGROByteArray, range: RiveByteRange): string {
  let result = '';
  const rangeEnd = range.offset + range.length;
  let index = range.offset;
  while (index < rangeEnd) {
    const first = byteAt(bytes, index);
    index++;
    let codePoint = first;
    if ((first & 0x80) === 0) {
      codePoint = first;
    } else if ((first & 0xe0) === 0xc0) {
      codePoint = ((first & 0x1f) << 6) | (byteAt(bytes, index) & 0x3f);
      index++;
    } else if ((first & 0xf0) === 0xe0) {
      codePoint =
        ((first & 0x0f) << 12) |
        ((byteAt(bytes, index) & 0x3f) << 6);
      index++;
      codePoint += byteAt(bytes, index) & 0x3f;
      index++;
    } else if ((first & 0xf8) === 0xf0) {
      codePoint =
        ((first & 0x07) << 18) |
        ((byteAt(bytes, index) & 0x3f) << 12);
      index++;
      codePoint += (byteAt(bytes, index) & 0x3f) << 6;
      index++;
      codePoint += byteAt(bytes, index) & 0x3f;
      index++;
    }

    if (codePoint <= 0xffff) {
      result += String.fromCharCode(codePoint);
    } else {
      const adjusted = codePoint - 0x10000;
      result += String.fromCharCode(
        0xd800 + Math.floor(adjusted / 1024),
        0xdc00 + (adjusted % 1024)
      );
    }
  }
  return result;
}

function byteAt(bytes: ISGROByteArray, index: number): number {
  const value = bytes.GetEntry(index);
  if (value === undefined) throw new Error(`Rive UTF-8 byte ${index} is missing`);
  return value;
}
