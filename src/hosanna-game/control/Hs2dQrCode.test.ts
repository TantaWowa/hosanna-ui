import { describe, expect, it } from 'vitest';
import { createHs2dQrMatrix } from './Hs2dQrCode';

describe('createHs2dQrMatrix', () => {
  it('creates a stable matrix with finder patterns', () => {
    const matrix = createHs2dQrMatrix('http://192.0.2.10:49280/controller?session=abc');

    expect(matrix.size).toBe(29);
    expect(matrix.modules[0].slice(0, 7)).toEqual([true, true, true, true, true, true, true]);
    expect(matrix.modules[3].slice(0, 7)).toEqual([true, false, true, true, true, false, true]);
    expect(matrix.modules[28][28]).toBe(createHs2dQrMatrix('http://192.0.2.10:49280/controller?session=abc').modules[28][28]);
  });
});

