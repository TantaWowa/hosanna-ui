/* eslint-disable @typescript-eslint/no-explicit-any */
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import {
  AnimatedImageControl,
  AnimatedImageState,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';

vi.mock('@hs-generated/hosanna-ui-examples/rigs/views/AnimatedImageRig-generated-struct', () => ({
  AnimatedImageRigViewStruct: {},
  AnimatedImageRig: vi.fn(),
}));

import {
  ANIMATED_IMAGE_LOTTIE_URI,
  ANIMATED_IMAGE_MISSING_URI,
  ANIMATED_IMAGE_REMOTE_PATH,
  ANIMATED_IMAGE_WEBP_URI,
  AnimatedImageRigView,
} from './AnimatedImageRig';

function flattenStructs(structs: any[]): any[] {
  return structs.flatMap((struct) => [struct, ...flattenStructs(struct._children ?? [])]);
}

function findById(rig: AnimatedImageRigView, id: string): any {
  return flattenStructs((rig as any).getViews())
    .find((struct) => struct.state?.id === id);
}

function readWebpChunks(bytes: Buffer): Array<{ fourCC: string; data: Buffer }> {
  const chunks: Array<{ fourCC: string; data: Buffer }> = [];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const fourCC = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) throw new Error(`Invalid ${fourCC} chunk length`);
    chunks.push({ fourCC, data: bytes.subarray(dataStart, dataEnd) });
    offset = dataEnd + (size & 1);
  }
  return chunks;
}

function readUInt24LE(bytes: Buffer, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

describe('AnimatedImageRig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: {
          expression: Expression.TV,
          resolutionInfo: { width: 1920, height: 1080 },
        },
        instancePool: {
          get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()),
          release: vi.fn(),
          getClassDefaults: vi.fn(() => ({})),
        },
        notificationCenter: {
          subscribe: vi.fn(),
          unsubscribe: vi.fn(),
          dispatch: vi.fn(),
        },
        focusManager: {
          setFocus: vi.fn(),
          focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
        },
      },
    });
  });

  it('declares packaged WebP, explicit-MIME Lottie, remote, and failed cases', () => {
    const rig = new AnimatedImageRigView() as any;
    rig.serverIp = '192.0.2.20';

    expect(findById(rig, 'animatedImagePackagedWebp')?.state).toEqual(expect.objectContaining({
      uri: ANIMATED_IMAGE_WEBP_URI,
      mimeType: '',
      control: AnimatedImageControl.Loop,
      width: 260,
      height: 260,
    }));
    expect(findById(rig, 'animatedImagePackagedLottie')?.state).toEqual(expect.objectContaining({
      uri: ANIMATED_IMAGE_LOTTIE_URI,
      mimeType: 'video/lottie+json',
      control: AnimatedImageControl.Loop,
    }));
    expect(findById(rig, 'animatedImageRemoteWebp')?.state.uri).toBe(
      `http://192.0.2.20:5170/${ANIMATED_IMAGE_REMOTE_PATH}`
    );
    expect(findById(rig, 'animatedImageFailure')?.state).toEqual(expect.objectContaining({
      uri: ANIMATED_IMAGE_MISSING_URI,
      loadingBitmapUri: 'pkg:/assets/images/icons/information-solid@res.png',
      failedBitmapUri: 'pkg:/assets/images/icons/close@res.png',
    }));
  });

  it('keeps a missing local-server setting actionable without throwing during render', () => {
    const rig = new AnimatedImageRigView() as any;
    rig.serverIp = undefined;
    const remote = findById(rig, 'animatedImageRemoteWebp');

    expect(remote.state.uri).toBe('');
    expect(findById(rig, 'animatedImageRemoteWebpStatus').state.text)
      .toBe('waiting for serverIp');
  });

  it('routes controls declaratively and keeps one initial focus target', () => {
    const rig = new AnimatedImageRigView() as any;
    const controls = [
      ['animatedImagePlay', AnimatedImageControl.Play],
      ['animatedImagePause', AnimatedImageControl.Pause],
      ['animatedImageResume', AnimatedImageControl.Play],
      ['animatedImageStop', AnimatedImageControl.Stop],
      ['animatedImageLoop', AnimatedImageControl.Loop],
    ] as const;

    for (const [id, expected] of controls) {
      findById(rig, id).state.onClick();
      expect(rig.control).toBe(expected);
    }
    const initialFocusIds = flattenStructs(rig.getViews())
      .filter((struct) => struct.state?.isInitialFocus === true)
      .map((struct) => struct.state.id);
    expect(initialFocusIds).toEqual(['animatedImagePlay']);
  });

  it('surfaces observable state, intrinsic dimensions, and errors in status text', () => {
    const rig = new AnimatedImageRigView() as any;
    const packaged = findById(rig, 'animatedImagePackagedWebp');
    packaged.state.onStateChange({
      type: 'stateChange',
      state: AnimatedImageState.Ready,
      error: '',
      mediaWidth: 64,
      mediaHeight: 80,
    });
    const failed = findById(rig, 'animatedImageFailure');
    failed.state.onStateChange({
      type: 'stateChange',
      state: AnimatedImageState.Failed,
      error: 'fixture missing',
      mediaWidth: 0,
      mediaHeight: 0,
    });

    expect(rig.webpStatus).toBe('ready • 64x80');
    expect(rig.failureStatus).toBe('failed • fixture missing');
  });

  it('preserves the animated, self-contained checkout fixture', () => {
    const file = path.resolve(process.cwd(), 'assets/images/animated-image/lottie-checkout.json');
    const bytes = fs.readFileSync(file);
    const json = JSON.parse(bytes.toString('utf8')) as any;
    const assetIds = new Set((json.assets ?? []).map((asset: any) => asset.id));
    const referencedIds = (json.layers ?? [])
      .map((layer: any) => layer.refId)
      .filter((refId: unknown): refId is string => typeof refId === 'string');

    expect(referencedIds.length).toBeGreaterThan(0);
    expect(json.layers.some((layer: any) => layer.tt === 1)).toBe(true);
    const check = json.assets.flatMap((asset: any) => asset.layers)
      .flatMap((layer: any) => layer.shapes).find((shape: any) => shape.ty === 'tm');
    expect(check.e.k.map((frame: any) => frame.s[0])).toContain(100);
    expect(check.e.k[0].s).toEqual([0]);
    expect(json).toEqual(expect.objectContaining({ v: '5.7.0', w: 512, h: 512, fr: 30, ip: 0, op: 75 }));
    expect(json.layers).toHaveLength(12);
    expect(referencedIds.every((id: string) => assetIds.has(id))).toBe(true);
    expect((json.assets ?? []).every((asset: any) => !asset.p && !asset.u)).toBe(true);
  });

  it('preserves the deterministic animated WebP chunk contract', () => {
    const file = path.resolve(process.cwd(), 'assets/images/animated-image/player-loop.webp');
    const bytes = fs.readFileSync(file);
    const chunks = readWebpChunks(bytes);
    const vp8x = chunks.find((chunk) => chunk.fourCC === 'VP8X')?.data;
    const anim = chunks.find((chunk) => chunk.fourCC === 'ANIM')?.data;
    const frames = chunks.filter((chunk) => chunk.fourCC === 'ANMF');

    expect(bytes.length).toBe(20_544);
    expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
    expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
    expect(vp8x).toBeDefined();
    expect([readUInt24LE(vp8x!, 4) + 1, readUInt24LE(vp8x!, 7) + 1])
      .toEqual([64, 80]);
    expect(anim?.readUInt16LE(4)).toBe(0);
    expect(frames).toHaveLength(3);
    expect(frames.map((frame) => readUInt24LE(frame.data, 12)))
      .toEqual([140, 140, 140]);
  });

  it('is registered in the Images springboard section', () => {
    const springboard = fs.readFileSync(path.resolve(__dirname, '../ExampleSpringboard.ts'), 'utf8');
    expect(springboard).toContain("import { AnimatedImageRig } from './views/AnimatedImageRig';");
    expect(springboard).toContain("{ label: 'AnimatedImage', view: AnimatedImageRig }");
  });
});
