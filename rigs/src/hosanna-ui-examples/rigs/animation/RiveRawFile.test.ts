import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WebRoByteArray } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoByteArray';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  findRiveAnimation,
  findRiveArtboard,
  parseRiveFile,
} from '@hs-src/hosanna-ui/lib/rive/RiveFileParser';
import {
  formatRiveCompatibilityError,
  inspectRiveCompatibility,
} from '@hs-src/hosanna-ui/lib/rive/RiveCompatibility';
import { SGRiveAnimator } from '@hs-src/hosanna-ui/lib/rive/SGRiveAnimator';
import { RIVE_SAMPLE_DEFINITIONS } from './RiveControlsRig';

describe('official raw Rive fixture', () => {
  it('decodes the real object/property format and source keyframes', () => {
    const source = readFixture();
    expect(source.subarray(0, 4).toString('ascii')).toBe('RIVE');

    const bytes = new WebRoByteArray();
    for (const value of source) bytes.Push(value);
    const file = parseRiveFile(bytes);
    const artboard = file.artboards[0];

    expect(file.header).toMatchObject({ majorVersion: 7, minorVersion: 0 });
    expect(artboard).toMatchObject({
      name: 'Bars',
      width: 96.703125,
      height: 47.20703125,
    });
    expect(artboard.objects.filter((object) => object.typeName === 'Rectangle')).toHaveLength(3);
    expect(artboard.animations.map((animation) => animation.name)).toEqual([
      'Volume_3',
      'Volume_2',
      'Volume_1',
      'Volume_0',
      'Example',
    ]);
    expect(artboard.animations[4]).toMatchObject({
      fps: 60,
      durationFrames: 240,
      loopValue: 1,
    });
    expect(artboard.animations[4].tracks.length).toBeGreaterThan(0);
  });

  it('builds and animates direct SceneGraph rectangles from the real file', () => {
    const bytes = new WebRoByteArray();
    for (const value of readFixture()) bytes.Push(value);
    const file = parseRiveFile(bytes);
    const root = new FakeNode();
    const animator = new SGRiveAnimator(root as unknown as ISGNGroup);

    animator.configure(
      {
        filePath: 'cachefs:/hosanna-rive/official-volume-bars/7.0/volume_bars.riv',
        cacheDirectory: 'cachefs:/hosanna-rive/official-volume-bars/7.0',
        file,
        artboard: file.artboards[0],
        compatibility: inspectRiveCompatibility(file, file.artboards[0]),
        assetPaths: {},
        fromCache: true,
      },
      'Example',
      'loop'
    );

    const runtimes = Object.values(animator.nodes) as unknown as Array<{
      nodeType: string;
      node: FakeNode;
    }>;
    const rectangles = runtimes.filter((runtime) => runtime.nodeType === 'rectangle');
    expect(rectangles).toHaveLength(3);
    expect(rectangles.every((runtime) => runtime.node.color === '#232323ff')).toBe(true);

    const initialTransforms = transformSnapshot(runtimes);
    animator.setProgress(0.1);
    const earlyTransforms = transformSnapshot(runtimes);
    animator.setProgress(0.65);
    const laterTransforms = transformSnapshot(runtimes);
    expect(earlyTransforms === initialTransforms && laterTransforms === initialTransforms).toBe(false);
  });

  it('parses every raw Rive file exposed by the sample selector', () => {
    expect(RIVE_SAMPLE_DEFINITIONS).toHaveLength(2);
    for (const sample of RIVE_SAMPLE_DEFINITIONS) {
      const file = parseFixture(sample.relativePath);
      const artboard = findRiveArtboard(file, sample.artboardName);
      expect(artboard, sample.label).toBeDefined();
      expect(findRiveAnimation(artboard!, sample.animationName), sample.label).toBeDefined();
      expect(inspectRiveCompatibility(file, artboard!).isSupported, sample.label).toBe(true);
    }
  });

  it('applies real animated Rive fill colors at exact timeline progress', () => {
    const sample = sampleById('official-color-morph');
    const file = parseFixture(sample.relativePath);
    const artboard = findRiveArtboard(file, sample.artboardName)!;
    const root = new FakeNode();
    const animator = new SGRiveAnimator(root as unknown as ISGNGroup);
    animator.configure(
      {
        filePath: `cachefs:/hosanna-rive/${sample.id}/${sample.version}/${sample.relativePath.split('/').pop()}`,
        cacheDirectory: 'cachefs:/hosanna-rive/official-color-morph/7.0',
        file,
        artboard,
        compatibility: inspectRiveCompatibility(file, artboard),
        assetPaths: {},
        fromCache: true,
      },
      sample.animationName,
      'loop'
    );

    const colorsAt = (progress: number): string[] => {
      animator.setProgress(progress);
      return Object.values(animator.nodes)
        .filter((runtime) => runtime.nodeType === 'rectangle')
        .map((runtime) => (runtime.node as unknown as FakeNode).color);
    };

    expect(colorsAt(0)).toEqual(['#ff0000ff', '#0005b8ff']);
    expect(colorsAt(0.5)).toEqual(['#808021ff', '#5803b1ff']);
    expect(colorsAt(1)).toEqual(['#00ff41ff', '#b000aaff']);
  });

  it('gives actionable baked-shape guidance for a real incompatible Rive file', () => {
    const file = parseFixture('rive/official-coffee-loader/coffee_loader.riv');
    const artboard = findRiveArtboard(file, 'New Artboard')!;
    const report = inspectRiveCompatibility(file, artboard);
    const message = formatRiveCompatibilityError(report);

    expect(report.isSupported).toBe(false);
    expect(report.unsupportedVectorShapes).toEqual(['PointsPath']);
    expect(message).toContain('will not play correctly in Hosanna');
    expect(message).toContain('shapes baked/rasterized as image assets');
  });
});

class FakeNode {
  children: FakeNode[] = [];
  parent?: FakeNode;
  translation: [number, number] = [0, 0];
  scale: [number, number] = [1, 1];
  scaleRotateCenter: [number, number] = [0, 0];
  rotation = 0;
  opacity = 1;
  visible = true;
  width = 0;
  height = 0;
  color = '';
  uri = '';
  text = '';
  fontUri = '';
  fontSize = 0;
  horizOrigin = '';
  vertOrigin = '';
  blendingEnabled = false;

  createChild<T>(): T {
    const child = new FakeNode();
    child.parent = this;
    this.children.push(child);
    return child as T;
  }

  removeChild(node: FakeNode): void {
    this.children = this.children.filter((child) => child !== node);
  }

  getParent(): FakeNode | undefined {
    return this.parent;
  }
}

function readFixture(): Buffer {
  return readFileSync(resolve('public/rive/official-volume-bars/volume_bars.riv'));
}

function parseFixture(relativePath: string) {
  const source = readFileSync(resolve('public', relativePath));
  const bytes = new WebRoByteArray(new Uint8Array(source));
  return parseRiveFile(bytes);
}

function sampleById(id: string) {
  const sample = RIVE_SAMPLE_DEFINITIONS.find((candidate) => candidate.id === id);
  if (!sample) throw new Error(`Missing Rive sample: ${id}`);
  return sample;
}

function transformSnapshot(
  runtimes: Array<{ nodeType: string; node: FakeNode }>
): string {
  return JSON.stringify(
    runtimes.map((runtime) => ({
      translation: runtime.node.translation,
      scale: runtime.node.scale,
      rotation: runtime.node.rotation,
      opacity: runtime.node.opacity,
    }))
  );
}
