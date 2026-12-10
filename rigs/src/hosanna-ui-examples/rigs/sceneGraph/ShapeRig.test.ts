/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Expression } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ShapeRigView } from './ShapeRig';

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

describe('ShapeRig', () => {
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

  it('uses non-layout groups for layered shape examples so labels overlay their shapes', () => {
    const rig = new ShapeRigView() as any;

    for (const struct of [
      rig.glassCard(),
      rig.greenHeader(),
      rig.chip('Live', 'chip'),
      rig.asymmetricBadge(),
    ]) {
      expect(struct.__viewClassName).toBe('GroupView');
    }
  });

  it('references shapes only through theme shapeStyleKeys (rule 0: no inline shape styling)', () => {
    const rig = new ShapeRigView() as any;
    const shapes = flattenStructs(rig.getViews()).filter((struct) => struct.__viewClassName === 'ShapeView');

    expect(shapes.length).toBeGreaterThan(0);
    for (const shape of shapes) {
      expect(shape.state.shapeStyleKey).toBeTruthy();
      expect(shape.state.fillColor).toBeUndefined();
      expect(shape.state.cornerRadius).toBeUndefined();
      expect(shape.state.strokeColor).toBeUndefined();
      expect(shape.state.shadows).toBeUndefined();
    }
  });

  it('declares fragment shapes as hs_shape views with theme shapeStyleKeys', () => {
    const rig = new ShapeRigView() as any;
    const cellStyle = rig.createShapeCellStyle();
    const shapeChildren = cellStyle.views.base.filter((child: any) => child.subType === 'hs_shape');

    expect(shapeChildren.map((child: any) => child.shapeStyleKey)).toEqual(['cardBackground', 'cardSwatch']);
    for (const child of shapeChildren) {
      expect(child.fillColor).toBeUndefined();
      expect(child.cornerRadius).toBeUndefined();
      expect(child.strokeColor).toBeUndefined();
    }
    expect(cellStyle.views.focused.background.shapeStyleKey).toBe('cardBackgroundFocused');
  });

  it('passes a populated Shape-backed fragment row to the collection view', () => {
    const rig = new ShapeRigView() as any;
    const collection = flattenStructs(rig.getViews()).find((struct) => struct.__viewClassName === 'CollectionViewView');

    expect(collection?.state?.dataSource?.getRows()).toHaveLength(1);
    expect(collection?.state?.dataSource?.getRows()[0]?.settingsOverrides?.cellSettingsKey).toBe('cells.shapeRigCard');
  });
});
