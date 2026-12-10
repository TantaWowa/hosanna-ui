import { describe, expect, it } from 'vitest';
import {
  CollectionViewFocusIndicatorTransitionType,
  ICollectionViewFocusIndicatorAppearance,
  RowFocusAnimationStrategy,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { NextViewFocus } from '@hs-src/hosanna-ui/views/lib/view-api';
import {
  CreateFocusTransitionMutationRow,
  CreateFocusTransitionRigRows,
  ResolveFocusTransitionRigAppearance,
  ResolveFocusTransitionRigDefault,
  ResolveFocusTransitionRigReducedMotion,
  FOCUS_TRANSITIONS_RIG_APPEARANCE_ARG,
  FOCUS_TRANSITIONS_RIG_DEFAULT_ARG,
  FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION,
  FOCUS_TRANSITIONS_RIG_FOCUS_MAP,
  FOCUS_TRANSITIONS_RIG_MUTATION_INDEX,
  FOCUS_TRANSITIONS_RIG_MUTATION_ROW_ID,
  FOCUS_TRANSITIONS_RIG_REDUCED_MOTION_ARG,
} from './CollectionViewFocusTransitionsRig';

const ALL_TRANSITIONS = [
  CollectionViewFocusIndicatorTransitionType.Continuous,
  CollectionViewFocusIndicatorTransitionType.Instant,
  CollectionViewFocusIndicatorTransitionType.StartEnd,
];

describe('CollectionViewFocusTransitionsRig', () => {
  it('keeps every scenario in one deterministic CollectionView data set', () => {
    const rows = CreateFocusTransitionRigRows();

    expect(rows.map(row => row.id)).toEqual([
      'focus-transition-normal-default',
      'focus-transition-strategy-floating-continuous',
      'focus-transition-normal-instant',
      'focus-transition-normal-start-end',
      'focus-transition-hidden-start-end-cleanup',
      'focus-transition-custom-default',
      'focus-transition-custom-instant',
      'focus-transition-custom-start-end',
      'focus-transition-style-override',
      'focus-transition-style-cleanup',
      'focus-transition-mixed-items',
      'focus-transition-button-items',
      'focus-transition-supplementary-header',
      'focus-transition-strategy-fixed-continuous',
      'focus-transition-strategy-fixed-instant',
      'focus-transition-strategy-fixed-start-end',
      'focus-transition-strategy-hybrid-continuous',
      'focus-transition-strategy-hybrid-instant',
      'focus-transition-strategy-hybrid-start-end',
      'focus-transition-sticky-continuous',
      'focus-transition-sticky-continuous-child',
      'focus-transition-sticky-continuous-content-portrait',
      'focus-transition-sticky-continuous-content-square',
      'focus-transition-sticky-instant',
      'focus-transition-sticky-instant-child',
      'focus-transition-sticky-instant-content-wide',
      'focus-transition-sticky-instant-content-square',
      'focus-transition-sticky-start-end',
      'focus-transition-sticky-start-end-child',
      'focus-transition-sticky-start-end-content-portrait',
      'focus-transition-sticky-start-end-content-wide',
    ]);
    expect(rows).toHaveLength(31);
    expect(FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION)
      .toBe(CollectionViewFocusIndicatorTransitionType.Continuous);
  });

  it('covers each transition on normal, custom, and sticky rows', () => {
    const rows = CreateFocusTransitionRigRows();
    const byId = (id: string) => rows.find(row => row.id === `focus-transition-${id}`)!;
    const effective = (id: string) => byId(id).settings?.focusSettings?.transitionType ??
      FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION;

    expect(['normal-default', 'normal-instant', 'normal-start-end'].map(effective))
      .toEqual(ALL_TRANSITIONS);
    expect(['custom-default', 'custom-instant', 'custom-start-end'].map(effective))
      .toEqual(ALL_TRANSITIONS);
    expect(['sticky-continuous', 'sticky-instant', 'sticky-start-end'].map(effective))
      .toEqual(ALL_TRANSITIONS);
    expect(['sticky-start-end-child', 'sticky-continuous-child', 'sticky-instant-child']
      .map(effective)).toEqual(ALL_TRANSITIONS);
    expect(['custom-default', 'custom-instant', 'custom-start-end']
      .every(id => byId(id).settings?.rowType === 'RegressionFocusTransitionRow')).toBe(true);
  });

  it('covers every horizontal animation strategy with every transition', () => {
    const rows = CreateFocusTransitionRigRows();
    const strategyCases = [
      ['floating', [
        'focus-transition-strategy-floating-continuous',
        'focus-transition-normal-instant',
        'focus-transition-normal-start-end',
      ], RowFocusAnimationStrategy.Floating],
      ['fixed', [
        'focus-transition-strategy-fixed-continuous',
        'focus-transition-strategy-fixed-instant',
        'focus-transition-strategy-fixed-start-end',
      ], RowFocusAnimationStrategy.Fixed],
      ['hybrid', [
        'focus-transition-strategy-hybrid-continuous',
        'focus-transition-strategy-hybrid-instant',
        'focus-transition-strategy-hybrid-start-end',
      ], RowFocusAnimationStrategy.Hybrid],
    ] as const;

    for (const [, ids, strategy] of strategyCases) {
      const cases = ids.map(id => rows.find(row => row.id === id)!);
      expect(cases.map(row => row.settings?.focusSettings?.transitionType)).toEqual(ALL_TRANSITIONS);
      expect(cases.every(row => row.settings?.focusSettings?.horizAnimSettings === strategy)).toBe(true);
    }
  });

  it('exercises per-item transition and style overrides without per-item views', () => {
    const mixed = CreateFocusTransitionRigRows()
      .find(row => row.id === 'focus-transition-mixed-items')!;

    expect(mixed.settings?.useMixedFocusSettings).toBe(true);
    expect(mixed.items.map(item => item.focusSettings?.transitionType)).toEqual([
      CollectionViewFocusIndicatorTransitionType.Continuous,
      CollectionViewFocusIndicatorTransitionType.Instant,
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      CollectionViewFocusIndicatorTransitionType.Continuous,
      CollectionViewFocusIndicatorTransitionType.Instant,
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      CollectionViewFocusIndicatorTransitionType.Continuous,
      CollectionViewFocusIndicatorTransitionType.Instant,
    ]);
    expect(mixed.items[3].focusSettings).toMatchObject({
      indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
      indicatorBlendColor: '#F472B6',
      feedbackOffsets: [-24, -8, 24, 8],
      focusedScale: 1.05,
    });
    expect(mixed.settings?.cellSettingsKey).toBe('cells.focusTransitionRig');
  });

  it('renders blue-focused button cells with all three per-item transitions and no shared ring', () => {
    const buttons = CreateFocusTransitionRigRows()
      .find(row => row.id === 'focus-transition-button-items')!;

    expect(buttons.settings?.cellSettingsKey).toBe('cells.focusTransitionButton');
    expect(buttons.data?.label).toBe('Button cells');
    expect(buttons.settings?.useMixedFocusSettings).toBe(true);
    expect(buttons.settings?.cellSize).toEqual([260, 72]);
    expect(buttons.settings?.focusSettings?.hideFocusIndicator).toBe(true);
    expect(buttons.items.map(item => item.title)).toEqual([
      'CONTINUOUS', 'INSTANT', 'START/END', 'CONTINUOUS',
      'INSTANT', 'START/END', 'CONTINUOUS', 'INSTANT',
    ]);
    expect(buttons.items.map(item => item.focusSettings?.transitionType)).toEqual([
      ...ALL_TRANSITIONS,
      ...ALL_TRANSITIONS,
      CollectionViewFocusIndicatorTransitionType.Continuous,
      CollectionViewFocusIndicatorTransitionType.Instant,
    ]);
  });

  it('selects the generated-image fragment without changing focus behavior when Effects are unavailable', () => {
    const native = CreateFocusTransitionRigRows({ buttonEffectsSupported: true })[11];
    const fallback = CreateFocusTransitionRigRows({ buttonEffectsSupported: false })[11];
    expect(fallback.settings?.cellSettingsKey).toBe('cells.focusTransitionButtonImage');
    expect(fallback.items).toEqual(native.items);
    expect({ ...fallback.settings, cellSettingsKey: native.settings?.cellSettingsKey }).toEqual(native.settings);
  });

  it('labels the one selectable supplementary header as an immediate style switch', () => {
    const row = CreateFocusTransitionRigRows()
      .find(candidate => candidate.id === 'focus-transition-supplementary-header')!;

    expect(row.settings?.headerSettings).toMatchObject({
      headerClass: 'SupplementaryViewSampleHeader',
      headerComponent: 'headerComponents.supplementaryViewSample',
      isFocusable: true,
      presentationUpdateMode: 'discrete',
    });
    expect(row.data?.label).toContain('no focus-transition animation');
    expect(row.data?.title).toContain('instant style switch');
    expect(row.data?.subtitle).toContain('does not use Continuous, Instant, or Start/End');
    expect(row.data?.accessibilityText).toContain('no focus transition animation');
  });

  it('clears hidden and styled state in the immediately following row', () => {
    const rows = CreateFocusTransitionRigRows();
    const hidden = rows.findIndex(row => row.id === 'focus-transition-hidden-start-end-cleanup');
    const styled = rows.findIndex(row => row.id === 'focus-transition-style-override');

    expect(rows[hidden].settings?.focusSettings?.hideFocusIndicator).toBe(true);
    expect(rows[hidden + 1].id).toBe('focus-transition-custom-default');
    expect(rows[hidden + 1].settings?.focusSettings?.hideFocusIndicator).toBeUndefined();
    expect(rows[styled].settings?.focusSettings).toMatchObject({
      indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
      indicatorBlendColor: '#FF4FD8',
      feedbackOffsets: [-26, -10, 26, 10],
      focusedScale: 1.06,
    });
    expect(rows[styled + 1].id).toBe('focus-transition-style-cleanup');
    expect(rows[styled + 1].settings?.focusSettings).toMatchObject({
      indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
      indicatorBlendColor: '#66E3FF',
      feedbackOffsets: [-14, -14, 14, 14],
    });
    expect(rows[styled + 1].settings?.focusSettings?.focusedScale).toBeUndefined();
  });

  it('resolves CollectionView default, appearance, and reduced-motion launch args', () => {
    expect(FOCUS_TRANSITIONS_RIG_DEFAULT_ARG).toBe('focusTransitionDefault');
    expect(FOCUS_TRANSITIONS_RIG_APPEARANCE_ARG).toBe('focusIndicatorAppearance');
    expect(FOCUS_TRANSITIONS_RIG_REDUCED_MOTION_ARG).toBe('focusReducedMotion');
    expect(ResolveFocusTransitionRigDefault('continuous')).toBe(ALL_TRANSITIONS[0]);
    expect(ResolveFocusTransitionRigDefault('instant')).toBe(ALL_TRANSITIONS[1]);
    expect(ResolveFocusTransitionRigDefault('startEnd')).toBe(ALL_TRANSITIONS[2]);
    expect(ResolveFocusTransitionRigDefault('start-end')).toBe(ALL_TRANSITIONS[2]);
    expect(ResolveFocusTransitionRigDefault('unsupported')).toBe(ALL_TRANSITIONS[0]);
    expect(ResolveFocusTransitionRigAppearance('onTop'))
      .toBe(ICollectionViewFocusIndicatorAppearance.OnTop);
    expect(ResolveFocusTransitionRigAppearance('behind'))
      .toBe(ICollectionViewFocusIndicatorAppearance.Behind);
    expect(ResolveFocusTransitionRigReducedMotion('true')).toBe(true);
    expect(ResolveFocusTransitionRigReducedMotion('1')).toBe(true);
    expect(ResolveFocusTransitionRigReducedMotion('false')).toBe(false);
  });

  it('coerces explicit row and item transitions to instant for reduced motion', () => {
    const rows = CreateFocusTransitionRigRows({
      defaultTransition: CollectionViewFocusIndicatorTransitionType.StartEnd,
      reducedMotion: true,
    });
    const mixed = rows.find(row => row.id === 'focus-transition-mixed-items')!;
    const buttons = rows.find(row => row.id === 'focus-transition-button-items')!;

    expect(rows[0].settings?.focusSettings?.transitionType).toBeUndefined();
    expect(rows[0].data?.label).toContain('default INSTANT');
    expect(rows
      .filter(row => row.settings?.focusSettings?.transitionType !== undefined)
      .every(row => row.settings?.focusSettings?.transitionType === CollectionViewFocusIndicatorTransitionType.Instant))
      .toBe(true);
    expect(mixed.items.every(item =>
      item.focusSettings?.transitionType === CollectionViewFocusIndicatorTransitionType.Instant)).toBe(true);
    expect(buttons.items.every(item =>
      item.focusSettings?.transitionType === CollectionViewFocusIndicatorTransitionType.Instant)).toBe(true);
    expect(mixed.data?.label).toContain('reduced→instant');
  });

  it('defines a deterministic insertion/removal case at the sticky boundary', () => {
    const mutation = CreateFocusTransitionMutationRow();

    expect(FOCUS_TRANSITIONS_RIG_MUTATION_INDEX).toBe(19);
    expect(mutation.id).toBe(FOCUS_TRANSITIONS_RIG_MUTATION_ROW_ID);
    expect(mutation.settings?.focusSettings?.transitionType)
      .toBe(CollectionViewFocusIndicatorTransitionType.Instant);
    expect(mutation.settings?.focusSettings?.horizAnimSettings).toBe(RowFocusAnimationStrategy.Hybrid);
  });

  it('keeps focus contained and preserves the original deterministic poster fixture', () => {
    const rows = CreateFocusTransitionRigRows();

    expect(FOCUS_TRANSITIONS_RIG_FOCUS_MAP).toEqual({ default: NextViewFocus.Maintain });
    for (const row of rows) {
      expect(row.items).toHaveLength(8);
      expect(row.items.every(item => item.imageUrl.startsWith('https://via.assets.so/movie.png?id=focus-')))
        .toBe(true);
      expect(row.items.every(item => item.tileWidth === row.settings?.cellSize?.[0])).toBe(true);
      expect(row.items.every(item => item.tileHeight === row.settings?.cellSize?.[1])).toBe(true);
    }
  });

  it('defines three ordinary content rows inside every independent sticky section', () => {
    const rows = CreateFocusTransitionRigRows();
    const sections = [
      ['continuous', 'focusTransitionStickyContinuous', CollectionViewFocusIndicatorTransitionType.Continuous,
        CollectionViewFocusIndicatorTransitionType.Instant, 364,
        ['sticky-continuous-child', 'sticky-continuous-content-portrait', 'sticky-continuous-content-square']],
      ['instant', 'focusTransitionStickyInstant', CollectionViewFocusIndicatorTransitionType.Instant,
        CollectionViewFocusIndicatorTransitionType.StartEnd, 464,
        ['sticky-instant-child', 'sticky-instant-content-wide', 'sticky-instant-content-square']],
      ['start-end', 'focusTransitionStickyStartEnd', CollectionViewFocusIndicatorTransitionType.StartEnd,
        CollectionViewFocusIndicatorTransitionType.Continuous, 404,
        ['sticky-start-end-child', 'sticky-start-end-content-portrait', 'sticky-start-end-content-wide']],
    ] as const;

    for (const [id, sectionName, headerTransition, childTransition, childY, contentIds] of sections) {
      const header = rows.find(row => row.id === `focus-transition-sticky-${id}`)!;
      const contentRows = contentIds.map(contentId =>
        rows.find(row => row.id === `focus-transition-${contentId}`)!);
      expect(header.settings?.sectionHeader).toBe(true);
      expect(header.settings?.sectionName).toBe(sectionName);
      expect(header.data?.transitionType).toBe(headerTransition);
      expect(contentRows).toHaveLength(3);
      expect(contentRows[0].data?.transitionType).toBe(childTransition);
      expect(contentRows.every(row => row.settings?.parentSectionName === sectionName)).toBe(true);
      expect(contentRows.every(row => row.settings?.sectionHeader !== true)).toBe(true);
      expect(contentRows.every(row => row.settings?.screenPosition?.[1] === childY)).toBe(true);
      expect(contentRows.every(row =>
        row.settings?.clippingRect?.join(',') === [0, childY, 1920, 790].join(','))).toBe(true);
    }
  });
});
