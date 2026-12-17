export interface Hs2dQrMatrix {
  size: number;
  modules: boolean[][];
}

interface QrVersionInfo {
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number;
  alignment: number[];
}

const QR_VERSIONS: QrVersionInfo[] = [
  { version: 1, size: 21, dataCodewords: 19, eccCodewords: 7, alignment: [] },
  { version: 2, size: 25, dataCodewords: 34, eccCodewords: 10, alignment: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, alignment: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, alignment: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, eccCodewords: 26, alignment: [6, 30] },
];

const FORMAT_INFO_LOW: number[] = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
];

export function createHs2dQrMatrix(value: string): Hs2dQrMatrix {
  const bytes = stringToUtf8Bytes(value);
  const info = chooseVersion(bytes.length);
  const dataCodewords = createDataCodewords(bytes, info.dataCodewords, info.version);
  const allCodewords = dataCodewords.concat(createReedSolomonRemainder(dataCodewords, info.eccCodewords));
  let bestModules: boolean[][] | undefined;
  let bestPenalty = 2147483647;

  for (let mask = 0; mask < 8; mask++) {
    const reserved = createMatrix(info.size, false);
    const modules = createMatrix(info.size, false);
    drawFunctionPatterns(modules, reserved, info);
    drawCodewords(modules, reserved, allCodewords, mask);
    drawFormatBits(modules, reserved, mask);
    const penalty = calculatePenalty(modules);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestModules = modules;
    }
  }

  return { size: info.size, modules: bestModules ?? createMatrix(info.size, false) };
}

function chooseVersion(byteLength: number): QrVersionInfo {
  for (let i = 0; i < QR_VERSIONS.length; i++) {
    const info = QR_VERSIONS[i];
    const capacityBits = info.dataCodewords * 8;
    const requiredBits = 4 + 8 + byteLength * 8;
    if (requiredBits <= capacityBits) return info;
  }
  return QR_VERSIONS[QR_VERSIONS.length - 1];
}

function createDataCodewords(bytes: number[], dataCodewords: number, version: number): number[] {
  const bits: number[] = [];
  appendBits(bits, 0x4, 4);
  appendBits(bits, bytes.length, version < 10 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) appendBits(bits, bytes[i], 8);
  const capacityBits = dataCodewords * 8;
  appendBits(bits, 0, Math.min(4, Math.max(0, capacityBits - bits.length)));
  while (bits.length % 8 !== 0) bits.push(0);

  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j++) value = (value << 1) | bits[i + j];
    data.push(value);
  }
  let pad = 0xec;
  while (data.length < dataCodewords) {
    data.push(pad);
    pad = pad === 0xec ? 0x11 : 0xec;
  }
  return data;
}

function appendBits(bits: number[], value: number, length: number): void {
  for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
}

function drawFunctionPatterns(modules: boolean[][], reserved: boolean[][], info: QrVersionInfo): void {
  const size = info.size;
  drawFinder(modules, reserved, 0, 0);
  drawFinder(modules, reserved, size - 7, 0);
  drawFinder(modules, reserved, 0, size - 7);
  for (let i = 0; i < size; i++) {
    if (!reserved[i][6]) setFunctionModule(modules, reserved, 6, i, i % 2 === 0);
    if (!reserved[6][i]) setFunctionModule(modules, reserved, i, 6, i % 2 === 0);
  }
  for (let i = 0; i < info.alignment.length; i++) {
    for (let j = 0; j < info.alignment.length; j++) {
      const x = info.alignment[i];
      const y = info.alignment[j];
      if (isFinderOverlap(x, y, size)) continue;
      drawAlignment(modules, reserved, x, y);
    }
  }
  setFunctionModule(modules, reserved, 8, size - 8, true);
  reserveFormatBits(reserved);
}

function drawFinder(modules: boolean[][], reserved: boolean[][], x0: number, y0: number): void {
  for (let y = -1; y <= 7; y++) {
    for (let x = -1; x <= 7; x++) {
      const xx = x0 + x;
      const yy = y0 + y;
      if (yy < 0 || yy >= modules.length || xx < 0 || xx >= modules.length) continue;
      const inside = x >= 0 && x <= 6 && y >= 0 && y <= 6;
      const border = x === 0 || x === 6 || y === 0 || y === 6;
      const center = x >= 2 && x <= 4 && y >= 2 && y <= 4;
      const isDark = inside && (border || center);
      setFunctionModule(modules, reserved, xx, yy, isDark);
    }
  }
}

function drawAlignment(modules: boolean[][], reserved: boolean[][], centerX: number, centerY: number): void {
  for (let y = -2; y <= 2; y++) {
    for (let x = -2; x <= 2; x++) {
      setFunctionModule(modules, reserved, centerX + x, centerY + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }
  }
}

function isFinderOverlap(x: number, y: number, size: number): boolean {
  return (x <= 8 && y <= 8) || (x >= size - 9 && y <= 8) || (x <= 8 && y >= size - 9);
}

function setFunctionModule(modules: boolean[][], reserved: boolean[][], x: number, y: number, dark: boolean): void {
  modules[y][x] = dark;
  reserved[y][x] = true;
}

function setReserved(reserved: boolean[][], x: number, y: number): void {
  if (x >= 0 && y >= 0 && y < reserved.length && x < reserved.length) reserved[y][x] = true;
}

function reserveFormatBits(reserved: boolean[][]): void {
  const size = reserved.length;
  for (let i = 0; i <= 5; i++) setReserved(reserved, 8, i);
  setReserved(reserved, 8, 7);
  setReserved(reserved, 8, 8);
  setReserved(reserved, 7, 8);
  for (let i = 9; i < 15; i++) setReserved(reserved, 14 - i, 8);
  for (let i = 0; i < 8; i++) setReserved(reserved, size - 1 - i, 8);
  for (let i = 8; i < 15; i++) setReserved(reserved, 8, size - 15 + i);
}

function drawCodewords(modules: boolean[][], reserved: boolean[][], codewords: number[], mask: number): void {
  const bits: number[] = [];
  for (let i = 0; i < codewords.length; i++) appendBits(bits, codewords[i], 8);
  const size = modules.length;
  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right--;
    for (let vert = 0; vert < size; vert++) {
      const y = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (reserved[y][x]) continue;
        const bit = bitIndex < bits.length ? bits[bitIndex] === 1 : false;
        modules[y][x] = bit !== getMaskBit(mask, x, y);
        bitIndex++;
      }
    }
    upward = !upward;
  }
}

function drawFormatBits(modules: boolean[][], reserved: boolean[][], mask: number): void {
  const bits = FORMAT_INFO_LOW[mask];
  const size = modules.length;
  for (let i = 0; i <= 5; i++) setFunctionModule(modules, reserved, 8, i, getBit(bits, i));
  setFunctionModule(modules, reserved, 8, 7, getBit(bits, 6));
  setFunctionModule(modules, reserved, 8, 8, getBit(bits, 7));
  setFunctionModule(modules, reserved, 7, 8, getBit(bits, 8));
  for (let i = 9; i < 15; i++) setFunctionModule(modules, reserved, 14 - i, 8, getBit(bits, i));
  for (let i = 0; i < 8; i++) setFunctionModule(modules, reserved, size - 1 - i, 8, getBit(bits, i));
  for (let i = 8; i < 15; i++) setFunctionModule(modules, reserved, 8, size - 15 + i, getBit(bits, i));
  setFunctionModule(modules, reserved, 8, size - 8, true);
}

function getBit(value: number, index: number): boolean {
  return ((value >>> index) & 1) !== 0;
}

function getMaskBit(mask: number, x: number, y: number): boolean {
  if (mask === 0) return (x + y) % 2 === 0;
  if (mask === 1) return y % 2 === 0;
  if (mask === 2) return x % 3 === 0;
  if (mask === 3) return (x + y) % 3 === 0;
  if (mask === 4) return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
  if (mask === 5) return ((x * y) % 2 + (x * y) % 3) === 0;
  if (mask === 6) return (((x * y) % 2 + (x * y) % 3) % 2) === 0;
  return (((x + y) % 2 + (x * y) % 3) % 2) === 0;
}

function createReedSolomonRemainder(data: number[], degree: number): number[] {
  const generator = createReedSolomonGenerator(degree);
  const result: number[] = [];
  for (let i = 0; i < degree; i++) result.push(0);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ result.shift()!;
    result.push(0);
    for (let j = 0; j < degree; j++) result[j] = result[j] ^ gfMultiply(generator[j], factor);
  }
  return result;
}

function createReedSolomonGenerator(degree: number): number[] {
  let result = [1];
  for (let i = 0; i < degree; i++) {
    const nextCoefficients: number[] = [];
    for (let j = 0; j < result.length + 1; j++) nextCoefficients.push(0);
    for (let j = 0; j < result.length; j++) {
      nextCoefficients[j] = nextCoefficients[j] ^ gfMultiply(result[j], 1);
      nextCoefficients[j + 1] = nextCoefficients[j + 1] ^ gfMultiply(result[j], gfPow(2, i));
    }
    result = nextCoefficients;
  }
  return result.slice(1);
}

function gfMultiply(x: number, y: number): number {
  let result = 0;
  for (let i = 7; i >= 0; i--) {
    result = ((result << 1) ^ ((result >>> 7) * 0x11d)) & 0xff;
    if (((y >>> i) & 1) !== 0) result = result ^ x;
  }
  return result;
}

function gfPow(x: number, power: number): number {
  let result = 1;
  for (let i = 0; i < power; i++) result = gfMultiply(result, x);
  return result;
}

function calculatePenalty(modules: boolean[][]): number {
  const size = modules.length;
  let penalty = 0;
  for (let y = 0; y < size; y++) penalty += linePenalty(modules[y]);
  for (let x = 0; x < size; x++) {
    const col: boolean[] = [];
    for (let y = 0; y < size; y++) col.push(modules[y][x]);
    penalty += linePenalty(col);
  }
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const color = modules[y][x];
      if (color === modules[y][x + 1] && color === modules[y + 1][x] && color === modules[y + 1][x + 1]) penalty += 3;
    }
  }
  let dark = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (modules[y][x]) dark++;
  penalty += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return penalty;
}

function linePenalty(line: boolean[]): number {
  let penalty = 0;
  let runColor = line[0];
  let runLength = 1;
  for (let i = 1; i < line.length; i++) {
    if (line[i] === runColor) {
      runLength++;
      if (runLength === 5) penalty += 3;
      else if (runLength > 5) penalty++;
    } else {
      runColor = line[i];
      runLength = 1;
    }
  }
  return penalty;
}

function stringToUtf8Bytes(value: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) {
      bytes.push(0xc0 | (code >>> 6));
      bytes.push(0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >>> 12));
      bytes.push(0x80 | ((code >>> 6) & 0x3f));
      bytes.push(0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

function createMatrix(size: number, value: boolean): boolean[][] {
  const matrix: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) row.push(value);
    matrix.push(row);
  }
  return matrix;
}
