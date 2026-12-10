/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ShapeDeliveryRigView } from './ShapeDeliveryRig';

const EMBEDDED_URI = ['pkg:', 'assets', 'generated', 'shapes', 'embedded.png'].join('/');

function flatten(structs: any[]): any[] {
  return structs.flatMap(struct => [struct, ...flatten(struct._children ?? [])]);
}

describe('ShapeDeliveryRig', () => {
  beforeEach(() => {
    const appConfig = new AppConfig();
    appConfig.setConfig({
      theme: {
        compiledShapes: {
          shapeDeliveryEmbedded: { uri: EMBEDDED_URI },
          shapeDeliveryBundled: { uri: 'cachefs:/asset-bundles/theme/bundled.png' },
        },
      },
    });
    prepareUITestEnv({
      __hs_container: {
        appConfig,
        hosannaDevice: {
          resolutionInfo: { width: 1920, height: 1080, scale: 1, suffix: 'fhd' },
        },
        instancePool: {
          get: vi.fn((_key: string, ctor: new () => unknown) => new ctor()),
          release: vi.fn(),
          getClassDefaults: vi.fn(() => ({})),
        },
        notificationCenter: { subscribe: vi.fn(), unsubscribe: vi.fn(), dispatch: vi.fn() },
        viewManager: { registerControlWithError: vi.fn() },
      },
    });
  });

  it('shows identical shape geometry across all three delivery modes', () => {
    const views = flatten((new ShapeDeliveryRigView() as any).getViews());
    const shapes = views.filter(view => view.__viewClassName === 'ShapeView');

    expect(shapes.map(shape => shape.state.shapeStyleKey)).toEqual([
      'shapeDeliveryRuntime',
      'shapeDeliveryEmbedded',
      'shapeDeliveryBundled',
    ]);
    expect(shapes.map(shape => [shape.state.width, shape.state.height])).toEqual([
      [420, 220],
      [420, 220],
      [420, 220],
    ]);
  });

  it('displays the compiled package and cachefs URIs', () => {
    const views = flatten((new ShapeDeliveryRigView() as any).getViews());
    const labelTexts = views
      .filter(view => view.__viewClassName === 'LabelView')
      .map(view => view.state.text);

    expect(labelTexts).toContain(EMBEDDED_URI);
    expect(labelTexts).toContain('cachefs:/asset-bundles/theme/bundled.png');
  });
});
