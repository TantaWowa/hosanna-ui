import { describe, expect, it, vi } from 'vitest';

import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { applyFragmentComputed, evaluateFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { ComputedValue, IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import {
  cloneComputedRigFixture,
  createComputedRigFixtures,
  getComputedPropertyBindings,
  IComputedRigFixture,
  setComputedPropertyBinding,
} from './ViewFragmentComputedFixtures';

function getFixture(name: string): IComputedRigFixture {
  const fixture = createComputedRigFixtures().find((candidate) => candidate.name === name);
  if (!fixture) {
    throw new Error(`Missing computed rig fixture "${name}"`);
  }
  return fixture;
}

function evaluateFixture(
  fixture: IComputedRigFixture,
  width: number,
  height: number,
  viewStatus = ViewStatus.Normal,
  data: Record<string, unknown> = {}
): Record<string, ComputedValue> {
  return evaluateFragmentComputed(fixture.style._dataMap?.computed, { ...fixture.data, ...data }, undefined, {
    cellWidth: width,
    cellHeight: height,
    viewStatus,
  });
}

function resolveFixture(fixture: IComputedRigFixture) {
  const appConfig = new AppConfig();
  appConfig.setConfig({ fixture: cloneComputedRigFixture(fixture).style });
  return appConfig.get<IComputedRigFixture['style']>('fixture');
}

function createFragmentFromResolvedStyle(style: IComputedRigFixture['style'], status = ViewStatus.Normal): IViewFragment {
  const nodes: Record<string, { id: string; update: ReturnType<typeof vi.fn> }> = {};
  for (let i = 0; i < style.views.base.length; i++) {
    const view = style.views.base[i] as Record<string, unknown>;
    const id = String(view.id);
    nodes[id] = { id, update: vi.fn() };
  }
  return {
    id: 'computed-rig-fragment',
    styleKey: 'fixture',
    view: nodes.cardBg as unknown as IViewFragment['view'],
    viewStatus: status,
    dataMap: style._dataMap!,
    dataMapViewsById: nodes as unknown as IViewFragment['dataMapViewsById'],
    viewsById: nodes as unknown as IViewFragment['viewsById'],
    $supportsDataMap: true,
  };
}

function expectNodeUpdate(fragment: IViewFragment, viewId: string, fields: Record<string, unknown>): void {
  const node = fragment.dataMapViewsById?.[viewId] as unknown as { update: ReturnType<typeof vi.fn> };
  expect(node.update).toHaveBeenCalledWith(fields, true);
}

describe('ViewFragment computed rig fixtures', () => {
  it('defines the rig fixtures shown by the editor', () => {
    expect(createComputedRigFixtures().map((fixture) => fixture.name)).toEqual([
      'Description lines over 400px',
      'Poster visible if focused',
      'Red title if focused',
      'Hide description under 300px',
      'Adaptive card: width, focus, priority',
    ]);
  });

  it('drives description wrapping and max lines from width', () => {
    const fixture = getFixture('Description lines over 400px');

    expect(evaluateFixture(fixture, 430, 260)).toMatchObject({
      isWide: true,
      descriptionLines: 2,
      descriptionWrap: true,
    });
    expect(evaluateFixture(fixture, 400, 260)).toMatchObject({
      isWide: false,
      descriptionLines: 1,
      descriptionWrap: false,
    });

    const bindings = getComputedPropertyBindings(fixture.style);
    expect(bindings).toEqual(expect.arrayContaining([
      { section: 'base', viewId: 'descriptionLabel', property: 'maxLines', value: 'computed.descriptionLines' },
      { section: 'base', viewId: 'descriptionLabel', property: 'wrap', value: 'computed.descriptionWrap' },
    ]));
    expect(bindings.some((binding) => binding.viewId === 'titleLabel' && binding.property === 'wrap')).toBe(false);
  });

  it('applies computed visibility for the focused poster fixture', () => {
    const fixture = getFixture('Poster visible if focused');
    const resolved = resolveFixture(fixture);

    expect(evaluateFixture(fixture, 640, 260, ViewStatus.Normal)).toEqual({ posterVisible: false });
    expect(evaluateFixture(fixture, 640, 260, ViewStatus.Focused)).toEqual({ posterVisible: true });

    const normalFragment = createFragmentFromResolvedStyle(resolved, ViewStatus.Normal);
    applyFragmentComputed(normalFragment, fixture.data, { cellWidth: 640, cellHeight: 260, viewStatus: ViewStatus.Normal });
    expectNodeUpdate(normalFragment, 'poster', { visible: false });

    const focusedFragment = createFragmentFromResolvedStyle(resolved, ViewStatus.Focused);
    applyFragmentComputed(focusedFragment, fixture.data, { cellWidth: 640, cellHeight: 260, viewStatus: ViewStatus.Focused });
    expectNodeUpdate(focusedFragment, 'poster', { visible: true });
  });

  it('applies computed color for focused and non-focused title states', () => {
    const fixture = getFixture('Red title if focused');
    const resolved = resolveFixture(fixture);

    expect(evaluateFixture(fixture, 640, 260, ViewStatus.Normal)).toEqual({ titleColor: '#ffffff' });
    expect(evaluateFixture(fixture, 640, 260, ViewStatus.Focused)).toEqual({ titleColor: '#ff3b30' });

    const normalFragment = createFragmentFromResolvedStyle(resolved, ViewStatus.Normal);
    applyFragmentComputed(normalFragment, fixture.data, { cellWidth: 640, cellHeight: 260, viewStatus: ViewStatus.Normal });
    expectNodeUpdate(normalFragment, 'titleLabel', { color: '#ffffff' });

    const focusedFragment = createFragmentFromResolvedStyle(resolved, ViewStatus.Focused);
    applyFragmentComputed(focusedFragment, fixture.data, { cellWidth: 640, cellHeight: 260, viewStatus: ViewStatus.Focused });
    expectNodeUpdate(focusedFragment, 'titleLabel', { color: '#ff3b30' });
  });

  it('applies computed description visibility when the card height crosses 300px', () => {
    const fixture = getFixture('Hide description under 300px');
    const resolved = resolveFixture(fixture);

    expect(evaluateFixture(fixture, 200, 280, ViewStatus.Focused)).toMatchObject({
      isShort: true,
      descriptionVisible: false,
    });
    expect(evaluateFixture(fixture, 200, 300, ViewStatus.Focused)).toMatchObject({
      isShort: false,
      descriptionVisible: true,
    });

    const shortFragment = createFragmentFromResolvedStyle(resolved, ViewStatus.Focused);
    applyFragmentComputed(shortFragment, fixture.data, { cellWidth: 200, cellHeight: 280, viewStatus: ViewStatus.Focused });
    expectNodeUpdate(shortFragment, 'descriptionLabel', { visible: false });

    const tallFragment = createFragmentFromResolvedStyle(resolved, ViewStatus.Focused);
    applyFragmentComputed(tallFragment, fixture.data, { cellWidth: 200, cellHeight: 300, viewStatus: ViewStatus.Focused });
    expectNodeUpdate(tallFragment, 'descriptionLabel', { visible: true });
  });

  it('covers the adaptive mixed card numeric and focus-driven computed values', () => {
    const fixture = getFixture('Adaptive card: width, focus, priority');

    expect(evaluateFixture(fixture, 720, 320, ViewStatus.Normal, { priority: 3 })).toMatchObject({
      isWide: true,
      descriptionLines: 3,
      titleColor: '#ffffff',
      posterTargetWidth: 216,
      posterWidth: 216,
      badgeTargetWidth: 72,
      badgeWidth: 72,
    });
    const compactValues = evaluateFixture(fixture, 300, 40, ViewStatus.Focused, { priority: 1 });
    expect(compactValues).toMatchObject({
      isWide: false,
      descriptionLines: 1,
      titleColor: '#ff3b30',
      posterWidth: 120,
      badgeTargetWidth: 24,
      badgeWidth: 56,
    });
    expect(compactValues.posterTargetWidth).toBeCloseTo(90);
  });

  it('maps every computed property binding to an existing computed variable', () => {
    for (const fixture of createComputedRigFixtures()) {
      const computedNames = new Set((fixture.style._dataMap?.computed ?? []).map((computed) => computed.name));
      for (const binding of getComputedPropertyBindings(fixture.style)) {
        expect(computedNames.has(binding.value.slice('computed.'.length))).toBe(true);
      }
    }
  });

  it('edits base and focused computed property bindings without mutating the source fixture', () => {
    const fixture = getFixture('Red title if focused');
    const clone = cloneComputedRigFixture(fixture);
    const bindings = getComputedPropertyBindings(clone.style);
    const baseColor = bindings.find((binding) => binding.section === 'base' && binding.viewId === 'titleLabel' && binding.property === 'color')!;
    const focusedColor = bindings.find((binding) => binding.section === 'focused' && binding.viewId === 'titleLabel' && binding.property === 'color')!;

    setComputedPropertyBinding(clone.style, baseColor, 'computed.replacementBase');
    setComputedPropertyBinding(clone.style, focusedColor, 'computed.replacementFocused');

    expect((clone.style.views.base[2] as Record<string, unknown>).color).toBe('computed.replacementBase');
    expect((clone.style.views.focused as Record<string, Record<string, unknown>>).titleLabel.color).toBe('computed.replacementFocused');
    expect((fixture.style.views.base[2] as Record<string, unknown>).color).toBe('computed.titleColor');
    expect((fixture.style.views.focused as Record<string, Record<string, unknown>>).titleLabel.color).toBe('computed.titleColor');
  });

  it('keeps computed-bound preview content visible in the narrow editor width', () => {
    for (const fixture of createComputedRigFixtures()) {
      const values = evaluateFixture(fixture, 200, fixture.style.height, ViewStatus.Focused, { priority: 5 });
      for (const view of fixture.style.views.base as Array<Record<string, unknown>>) {
        if (view.id === 'cardBg') {
          continue;
        }
        const translation = view.translation as [number, number];
        const width = typeof view.width === 'string'
          ? Number(values[view.width.slice('computed.'.length)])
          : Number(view.width);
        expect(translation[0]).toBeGreaterThanOrEqual(0);
        expect(translation[0] + width).toBeLessThanOrEqual(200);
      }
    }
  });
});
