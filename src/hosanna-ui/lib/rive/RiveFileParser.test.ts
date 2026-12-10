import { describe, expect, it } from 'vitest';
import { ISGROByteArray } from '@hs-src/hosanna-bridge-core/brs-api';
import { parseRiveFile } from './RiveFileParser';

describe('parseRiveFile', () => {
  it('parses the official versioned object/property stream', () => {
    const bytes = [
      0x52, 0x49, 0x56, 0x45,
      ...varUint(7),
      ...varUint(0),
      ...varUint(123),
      ...varUint(0),
      ...object(1, [
        [4, stringValue('Bars')],
        [20, floatValue(96)],
        [21, floatValue(48)],
        [11, floatValue(0.5)],
        [12, floatValue(0.5)],
      ]),
      ...object(2, [
        [4, stringValue('Root')],
        [5, varUint(0)],
      ]),
      ...object(31, [
        [55, stringValue('Pulse')],
        [56, varUint(60)],
        [57, varUint(120)],
        [59, varUint(1)],
      ]),
      ...object(25, [[51, varUint(1)]]),
      ...object(26, [[53, varUint(16)]]),
      ...object(30, [
        [67, varUint(0)],
        [68, varUint(1)],
        [70, floatValue(1)],
      ]),
      ...object(30, [
        [67, varUint(120)],
        [68, varUint(1)],
        [70, floatValue(2)],
      ]),
    ];

    const file = parseRiveFile(fakeBytes(bytes));

    expect(file.header).toMatchObject({ majorVersion: 7, minorVersion: 0, fileId: 123 });
    expect(file.artboards[0]).toMatchObject({
      name: 'Bars',
      width: 96,
      height: 48,
      originX: 0.5,
      originY: 0.5,
    });
    expect(file.artboards[0].objects[1]).toMatchObject({
      typeName: 'Node',
      objectId: 1,
    });
    expect(file.artboards[0].animations[0]).toMatchObject({
      name: 'Pulse',
      fps: 60,
      durationFrames: 120,
      loopValue: 1,
      durationMs: 2000,
    });
    expect(file.artboards[0].animations[0].tracks[0]).toEqual({
      objectId: 1,
      propertyKey: 16,
      keyframes: [
        { frame: 0, value: 1, interpolationType: 1, interpolatorId: -1 },
        { frame: 120, value: 2, interpolationType: 1, interpolatorId: -1 },
      ],
    });
  });

  it('rejects incompatible major versions instead of guessing', () => {
    const bytes = [
      0x52, 0x49, 0x56, 0x45,
      ...varUint(8),
      ...varUint(0),
      ...varUint(1),
      ...varUint(0),
    ];
    expect(() => parseRiveFile(fakeBytes(bytes))).toThrow(
      'Unsupported Rive major version 8'
    );
  });
});

function object(typeKey: number, properties: Array<[number, number[]]>): number[] {
  const result = [...varUint(typeKey)];
  for (const [propertyKey, value] of properties) {
    result.push(...varUint(propertyKey), ...value);
  }
  result.push(0);
  return result;
}

function varUint(value: number): number[] {
  const bytes: number[] = [];
  let remaining = value;
  do {
    let byte = remaining % 128;
    remaining = Math.floor(remaining / 128);
    if (remaining > 0) byte |= 0x80;
    bytes.push(byte);
  } while (remaining > 0);
  return bytes;
}

function stringValue(value: string): number[] {
  const bytes = [...Buffer.from(value, 'utf8')];
  return [...varUint(bytes.length), ...bytes];
}

function floatValue(value: number): number[] {
  const buffer = Buffer.alloc(4);
  buffer.writeFloatLE(value);
  return [...buffer];
}

function fakeBytes(values: number[]): ISGROByteArray {
  return {
    Count: () => values.length,
    GetEntry: (index: number) => values[index],
  } as unknown as ISGROByteArray;
}
