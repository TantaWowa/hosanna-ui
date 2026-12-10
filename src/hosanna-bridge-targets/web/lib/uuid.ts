export function generateUuidV4(): string {
  const randomBytes = new Uint8Array(16);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cryptoObj: any = (globalThis as any).crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(randomBytes);
  } else {
    for (let i = 0; i < 16; i++) {
      randomBytes[i] = Math.floor(Math.random() * 256);
    }
  }
  // RFC4122 compliance: version and variant bits
  randomBytes[6] = (randomBytes[6] & 0x0f) | 0x40; // version 4
  randomBytes[8] = (randomBytes[8] & 0x3f) | 0x80; // variant

  const byteToHex: string[] = [];
  for (let i = 0; i < 256; i++) byteToHex[i] = (i + 0x100).toString(16).slice(1);

  return (
    byteToHex[randomBytes[0]] +
    byteToHex[randomBytes[1]] +
    byteToHex[randomBytes[2]] +
    byteToHex[randomBytes[3]] +
    '-' +
    byteToHex[randomBytes[4]] +
    byteToHex[randomBytes[5]] +
    '-' +
    byteToHex[randomBytes[6]] +
    byteToHex[randomBytes[7]] +
    '-' +
    byteToHex[randomBytes[8]] +
    byteToHex[randomBytes[9]] +
    '-' +
    byteToHex[randomBytes[10]] +
    byteToHex[randomBytes[11]] +
    byteToHex[randomBytes[12]] +
    byteToHex[randomBytes[13]] +
    byteToHex[randomBytes[14]] +
    byteToHex[randomBytes[15]]
  );
}


