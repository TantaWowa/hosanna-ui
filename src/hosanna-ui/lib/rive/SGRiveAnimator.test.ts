import { describe, expect, it } from 'vitest';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { RiveRuntimeObject } from './RiveFileParser';
import { PreparedRiveFile } from './RiveTypes';
import { inspectRiveCompatibility } from './RiveCompatibility';
import { SGRiveAnimator } from './SGRiveAnimator';

class FakeNode {
  children: FakeNode[] = [];
  parent?: FakeNode;
  translation: [number, number] = [0, 0];
  scale: [number, number] = [1, 1];
  scaleRotateCenter: [number, number] = [0, 0];
  clippingRect?: number[];
  rotation = 0;
  opacity = 1;
  visible = true;
  width = 0;
  height = 0;
  color = '';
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

const animation = {
  name: 'move',
  fps: 60,
  durationFrames: 60,
  startFrame: 0,
  endFrame: 60,
  durationMs: 1000,
  speed: 1,
  loopValue: 1,
  tracks: [
    {
      objectId: 2,
      propertyKey: 13,
      keyframes: [
        { frame: 0, value: 0, interpolationType: 1, interpolatorId: -1 },
        { frame: 60, value: 100, interpolationType: 1, interpolatorId: -1 },
      ],
    },
  ],
};

const artboardObject = object(1, 'Artboard', 0, {
  name: 'Bars',
  width: 100,
  height: 100,
  originX: 0.5,
  originY: 0.5,
});
const shapeObject = object(3, 'Shape', 1, { parentId: 0 });
const rectangleObject = object(7, 'Rectangle', 2, {
  parentId: 1,
  width: 40,
  height: 20,
});
const fillObject = object(20, 'Fill', 3, { parentId: 1 });
const colorObject = object(18, 'SolidColor', 4, {
  parentId: 3,
  colorValue: 0xff336699,
});

const preparedArtboard = {
  name: 'Bars',
  width: 100,
  height: 100,
  originX: 0.5,
  originY: 0.5,
  objects: [artboardObject, shapeObject, rectangleObject, fillObject, colorObject],
  animations: [animation],
};
const preparedFile = {
  header: { majorVersion: 7, minorVersion: 0, fileId: 1, propertyFieldTypes: {} },
  artboards: [preparedArtboard],
  assets: [],
  objectCount: 5,
};
const prepared: PreparedRiveFile = {
  filePath: 'pkg:/demo.riv',
  cacheDirectory: 'cachefs:/hosanna-rive/demo/7.0',
  fromCache: false,
  assetPaths: {},
  artboard: preparedArtboard,
  file: preparedFile,
  compatibility: inspectRiveCompatibility(preparedFile, preparedArtboard),
};

describe('SGRiveAnimator', () => {
  it('builds direct SceneGraph nodes from decoded runtime objects', () => {
    const root = new FakeNode();
    const animator = new SGRiveAnimator(root as unknown as ISGNGroup);

    animator.configure(prepared, 'move', 'loop');
    animator.setProgress(0.4);

    const artboardRoot = root.children[0];
    const shape = artboardRoot.children[0];
    const rectangle = shape.children[0];
    expect(artboardRoot.translation).toEqual([50, 50]);
    expect(rectangle.translation).toEqual([20, -10]);
    expect(rectangle.color).toBe('#336699ff');

    animator.dispose();
    expect(root.children).toHaveLength(0);
  });

  it('seeks and plays between exact source animation frames', () => {
    const root = new FakeNode();
    const animator = new SGRiveAnimator(root as unknown as ISGNGroup);
    animator.configure(prepared, 'move', 'once');

    animator.setFrame(15);
    expect(animator.getProgress()).toBeCloseTo(0.25);
    expect(animator.getFrame()).toBeCloseTo(15);

    animator.playBetweenFrames(12, 48);
    expect(animator.getProgress()).toBeCloseTo(0.2);
  });

  it('renders Rive text with its extracted font, color, and transform timeline', () => {
    const textArtboard = {
      name: 'Text',
      width: 300,
      height: 100,
      originX: 0,
      originY: 0,
      objects: [
        object(1, 'Artboard', 0, { name: 'Text', width: 300, height: 100 }),
        object(134, 'Text', 1, { parentId: 0, x: 10, y: 20 }),
        object(137, 'TextStylePaint', 2, {
          parentId: 1,
          fontAssetId: 0,
          fontSize: 32,
        }),
        object(135, 'TextValueRun', 3, {
          parentId: 1,
          styleId: 2,
          text: 'Hello Rive',
        }),
        object(20, 'Fill', 4, { parentId: 2 }),
        object(18, 'SolidColor', 5, {
          parentId: 4,
          colorValue: 0xffeebb44,
        }),
      ],
      animations: [{
        ...animation,
        tracks: [{
          ...animation.tracks[0],
          objectId: 1,
        }],
      }],
    };
    const textFile = {
      header: { majorVersion: 7, minorVersion: 2, fileId: 2, propertyFieldTypes: {} },
      artboards: [textArtboard],
      assets: [{
        index: 0,
        object: object(141, 'FontAsset', 0, {}),
        name: 'Inter',
        assetId: 99,
        width: 0,
        height: 0,
      }],
      objectCount: 6,
    };
    const textPrepared: PreparedRiveFile = {
      filePath: 'pkg:/text.riv',
      cacheDirectory: 'cachefs:/hosanna-rive/text/7.2',
      fromCache: true,
      assetPaths: {
        'asset-index-0': 'cachefs:/hosanna-rive/text/7.2/Inter.ttf',
      },
      artboard: textArtboard,
      file: textFile,
      compatibility: inspectRiveCompatibility(textFile, textArtboard),
    };
    const root = new FakeNode();
    const animator = new SGRiveAnimator(root as unknown as ISGNGroup);

    animator.configure(textPrepared, 'move', 'loop');
    const labelRuntime = Object.values(animator.nodes).find(
      (runtime) => runtime.nodeType === 'label'
    );
    expect(labelRuntime?.node).toMatchObject({
      text: 'Hello Rive',
      fontUri: 'cachefs:/hosanna-rive/text/7.2/Inter.ttf',
      fontSize: 32,
      color: '#eebb44ff',
      translation: [0, 20],
    });

    animator.setProgress(0.5);
    expect(labelRuntime?.node.translation).toEqual([50, 20]);
  });
});

function object(
  coreType: number,
  typeName: string,
  objectId: number,
  properties: Record<string, number | string>
): RiveRuntimeObject {
  return {
    coreType,
    typeName,
    objectId,
    sourceOffset: 0,
    properties,
    propertiesByKey: {},
  };
}
