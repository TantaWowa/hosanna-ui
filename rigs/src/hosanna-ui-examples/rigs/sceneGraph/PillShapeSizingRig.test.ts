/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { PillShapeSizingRigView } from './PillShapeSizingRig';
import type { ShapeStyleEntry } from '@hs-src/hosanna-ui/lib/shapes/ShapeTypes';
import { resolveShapePatch } from '@hs-src/hosanna-ui/lib/shapes/ShapePatchResolver';
import rigConfig from '../../../../assets/meta/app.config.json';

function flattenStructs(structs: any[]): any[] {
  const flattened: any[] = [];
  for (const struct of structs) {
    flattened.push(struct);
    if (struct._children) {
      flattened.push(...flattenStructs(struct._children));
    }
  }
  return flattened;
}

describe('PillShapeSizingRig', () => {
  beforeEach(() => {
    const appConfig = new AppConfig();
    appConfig.setConfig({ rows: { regular: {} } });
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
        viewManager: {
          registerControlWithError: vi.fn(),
        },
        appConfig,
      },
    });
  });

  it('uses a matching height recipe after resizing and reuses one recipe across widths', () => {
    const rig = new PillShapeSizingRigView() as any;
    for (const expanded of [false, true, false]) {
      rig.expanded = expanded;
      const structs = flattenStructs(rig.getViews());
      const button = structs.find(struct => struct.state?.id === 'pillResize');
      const recipe = rigConfig.theme.shapes[button.state.backgroundImageStyleKey as keyof typeof rigConfig.theme.shapes];
      expect(recipe).toBeDefined();
      const patch = resolveShapePatch(recipe as ShapeStyleEntry);
      expect(patch.logicalHeight).toBe(button.state.height);
      expect(patch.patchHeight).toBe(button.state.height);
      const surfaces = structs.filter(struct => ['pillCircle80', 'pillWide80', 'pillTimeline80'].includes(struct.state?.id));
      expect(surfaces).toHaveLength(3);
      expect(new Set(surfaces.map(struct => struct.state.shapeStyleKey)).size).toBe(1);
    }
  });
});
