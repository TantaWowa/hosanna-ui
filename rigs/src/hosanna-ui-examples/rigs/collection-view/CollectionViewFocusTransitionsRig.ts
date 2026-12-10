// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewFocusTransitionsRig, CollectionViewFocusTransitionsRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFocusTransitionsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewFocusTransitionsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewFocusTransitionsRig-generated-struct';
export { CollectionViewFocusTransitionsRig, CollectionViewFocusTransitionsRigViewStruct };

import {
  CollectionView,
  CollectionViewEvent,
  CollectionViewSupplementarySelectionEvent,
  CollectionViewView,
} from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionViewFocusIndicatorTransitionType,
  ICollectionViewDataSourceRow,
  ICollectionViewFocusIndicatorAppearance,
  ICollectionViewFocusSettings,
  ICollectionViewRowSettings,
  RowFocusAnimationStrategy,
  VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { ISGNEffect, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { NextViewFocus, ViewFocusMap, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import type { SupplementaryViewSampleRowData } from './SupplementaryViewSamples';

export const FOCUS_TRANSITIONS_RIG_COLLECTION_ID = 'focusTransitionsCollection';
export const FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION = CollectionViewFocusIndicatorTransitionType.Continuous;
export const FOCUS_TRANSITIONS_RIG_DEFAULT_ARG = 'focusTransitionDefault';
export const FOCUS_TRANSITIONS_RIG_APPEARANCE_ARG = 'focusIndicatorAppearance';
export const FOCUS_TRANSITIONS_RIG_REDUCED_MOTION_ARG = 'focusReducedMotion';
export const FOCUS_TRANSITIONS_RIG_BLUR_TARGET_ID = 'focusTransitionsBlurTarget';
export const FOCUS_TRANSITIONS_RIG_CONFIG_LABEL_ID = 'focusTransitionsConfigLabel';
export const FOCUS_TRANSITIONS_RIG_SELECTION_STATUS_ID = 'focusTransitionsSelectionStatus';
export const FOCUS_TRANSITIONS_RIG_MUTATION_ROW_ID = 'focus-transition-runtime-mutation';
export const FOCUS_TRANSITIONS_RIG_MUTATION_INDEX = 19;
export const FOCUS_TRANSITIONS_RIG_FOCUS_MAP: ViewFocusMap = {
  default: NextViewFocus.Maintain,
};

export interface FocusTransitionRigRowData extends SupplementaryViewSampleRowData {
  label: string;
  description: string;
  transitionType?: CollectionViewFocusIndicatorTransitionType;
}

export interface FocusTransitionRigItem {
  id: string;
  title: string;
  imageUrl: string;
  tileWidth: number;
  tileHeight: number;
  focusSettings?: ICollectionViewFocusSettings;
}

export interface FocusTransitionRigOptions {
  defaultTransition?: CollectionViewFocusIndicatorTransitionType;
  reducedMotion?: boolean;
  buttonEffectsSupported?: boolean;
}

interface FocusTransitionRigSectionSettings {
  rowType?: string;
  sectionHeader?: boolean;
  sectionName?: string;
  parentSectionName?: string;
  screenPosition?: [number, number];
  clippingRect?: [number, number, number, number];
}

/** Custom-row seam retained solely for this concentrated framework proof. */
export class RegressionFocusTransitionRow extends HorizontalRow {}

const BASE_ROW_SETTINGS: ICollectionViewRowSettings = {
  rowType: 'HorizontalRow',
  cellSettingsKey: 'cells.focusTransitionRig',
  contentOffset: [160, 0],
  screenPosition: [0, 132],
  clippingRect: [0, 0, 1920, 790],
  viewportWidth: 1760,
  headerSettings: {
    headerAppearance: 'onTop',
    height: 60,
    positionOffset: [160, 0],
    labelOffset: [160, 8],
    textColor: '#FFFFFF',
    fontKey: '~theme.fonts.heading-32',
  },
  focusSettings: {
    indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
    feedbackOffsets: [-14, -14, 14, 14],
    indicatorBlendColor: '#66E3FF',
    // Let the indicator move across visible cells; fixed focus would scroll posters under one anchor.
    horizAnimSettings: RowFocusAnimationStrategy.Floating,
  },
};

export function ResolveFocusTransitionRigDefault(
  value: unknown,
): CollectionViewFocusIndicatorTransitionType {
  if (typeof value !== 'string') {
    return FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION;
  }

  const normalized = value.toLowerCase().replace('-', '');
  if (normalized === 'instant') {
    return CollectionViewFocusIndicatorTransitionType.Instant;
  }
  if (normalized === 'startend') {
    return CollectionViewFocusIndicatorTransitionType.StartEnd;
  }
  return FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION;
}

export function ResolveFocusTransitionRigAppearance(
  value: unknown,
): ICollectionViewFocusIndicatorAppearance {
  return typeof value === 'string' && value.toLowerCase() === 'ontop'
    ? ICollectionViewFocusIndicatorAppearance.OnTop
    : ICollectionViewFocusIndicatorAppearance.Behind;
}

export function ResolveFocusTransitionRigReducedMotion(value: unknown): boolean {
  return value === true || value === 'true' || value === '1';
}

function transitionLabel(transitionType: CollectionViewFocusIndicatorTransitionType): string {
  if (transitionType === CollectionViewFocusIndicatorTransitionType.StartEnd) {
    return 'START/END';
  }
  return transitionType.toUpperCase();
}

function resolveRigTransition(
  transitionType: CollectionViewFocusIndicatorTransitionType | undefined,
  reducedMotion: boolean,
): CollectionViewFocusIndicatorTransitionType | undefined {
  return reducedMotion && transitionType !== undefined
    ? CollectionViewFocusIndicatorTransitionType.Instant
    : transitionType;
}

/** Creates heterogeneous rows that exercise CollectionView, row, and item overrides. */
export function CreateFocusTransitionRigRows(
  options: FocusTransitionRigOptions | CollectionViewFocusIndicatorTransitionType = {},
): ICollectionViewDataSourceRow<FocusTransitionRigRowData, FocusTransitionRigItem>[] {
  const defaultTransition = typeof options === 'string'
    ? options
    : options.defaultTransition ?? FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION;
  const reducedMotion = typeof options === 'string' ? false : options.reducedMotion === true;
  const effectiveDefault = reducedMotion
    ? CollectionViewFocusIndicatorTransitionType.Instant
    : defaultTransition;
  const defaultLabel = transitionLabel(effectiveDefault);
  const rows = [
    makeRow(
      'normal-default',
      `Normal row · CollectionView default ${defaultLabel} · landscape`,
      'No row override: change focusTransitionDefault in the URL to verify CollectionView-level configuration.',
      undefined,
      '#66E3FF',
      [360, 203],
      310,
      100,
      undefined,
      undefined,
      reducedMotion,
    ),
    makeRow(
      'strategy-floating-continuous',
      'Floating · continuous · compact landscape',
      'The indicator and viewport are both free to move while geometry interpolates.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#45D7F0',
      [320, 180],
      292,
      96,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Floating },
      reducedMotion,
    ),
    makeRow(
      'normal-instant',
      'Floating · instant · portrait',
      'The shared indicator jumps directly between tall portrait tiles.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FFB86B',
      [220, 330],
      440,
      110,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Floating },
      reducedMotion,
    ),
    makeRow(
      'normal-start-end',
      'Floating · start/end · square',
      'Tap rapidly: intermediate tiles stay faint and the settled endpoint becomes fully visible.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#A78BFA',
      [250, 250],
      356,
      130,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Floating },
      reducedMotion,
    ),
    makeRow(
      'hidden-start-end-cleanup',
      'Hidden indicator · start/end cleanup guard',
      'The focused tile remains bright while the shared ring is intentionally hidden; moving down must restore it.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#6B7280',
      [300, 170],
      282,
      100,
      undefined,
      { hideFocusIndicator: true },
      reducedMotion,
    ),
    makeRow(
      'custom-default',
      `Custom row · CollectionView default ${defaultLabel} · wide banner`,
      'Custom HorizontalRow subclass; no row override proves hidden and start/end state are cleared on entry.',
      undefined,
      '#71E6A7',
      [520, 180],
      292,
      80,
      { rowType: 'RegressionFocusTransitionRow' },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'custom-instant',
      'Custom row · instant · large carousel',
      'Custom HorizontalRow subclass; visible targets pop immediately, while offscreen targets pop after the row settles.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FF9F43',
      [640, 270],
      382,
      120,
      { rowType: 'RegressionFocusTransitionRow' },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'custom-start-end',
      'Custom row · start/end · panoramic carousel',
      'Custom HorizontalRow subclass; rapid taps and holds stay faint until the panoramic row settles.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#F59ECA',
      [720, 300],
      412,
      140,
      { rowType: 'RegressionFocusTransitionRow' },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'style-override',
      'Style override · image + offsets + scale',
      'A thin magenta indicator expands asymmetrically and scales the focused tile; the next row must clear it.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#FF4FD8',
      [420, 236],
      350,
      104,
      undefined,
      {
        indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
        feedbackOffsets: [-26, -10, 26, 10],
        focusedScale: 1.06,
      },
      reducedMotion,
    ),
    makeRow(
      'style-cleanup',
      `Style cleanup · CollectionView default ${defaultLabel}`,
      'Returns to the thick cyan indicator, symmetric offsets, and scale 1 after the style override.',
      undefined,
      '#66E3FF',
      [380, 214],
      326,
      98,
      undefined,
      undefined,
      reducedMotion,
    ),
    makeMixedItemRow(reducedMotion),
    makeButtonItemRow(reducedMotion, typeof options === 'string' || options.buttonEffectsSupported !== false),
    makeSupplementaryHeaderRow(reducedMotion),
    makeRow(
      'strategy-fixed-continuous',
      'Fixed · continuous · landscape',
      'The row scrolls beneath a fixed focus anchor while continuous mode morphs size.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#4DE1C1',
      [360, 203],
      315,
      104,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Fixed },
      reducedMotion,
    ),
    makeRow(
      'strategy-fixed-instant',
      'Fixed · instant · portrait',
      'The fixed anchor snaps to the destination geometry without travelling between tiles.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FF9B54',
      [220, 330],
      442,
      116,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Fixed },
      reducedMotion,
    ),
    makeRow(
      'strategy-fixed-start-end',
      'Fixed · start/end · square',
      'The fixed anchor stays partially visible during rapid traversal and resolves at the endpoint.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#B69BFF',
      [260, 260],
      366,
      126,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Fixed },
      reducedMotion,
    ),
    makeRow(
      'strategy-hybrid-continuous',
      'Hybrid · continuous · wide landscape',
      'Hybrid movement floats near the edges and scrolls the row when the focus window is crossed.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#5AD1FF',
      [440, 220],
      336,
      106,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
      reducedMotion,
    ),
    makeRow(
      'strategy-hybrid-instant',
      'Hybrid · instant · compact portrait',
      'Instant mode snaps at visible hybrid targets and restores after required row scrolling.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FFB15A',
      [200, 280],
      392,
      120,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
      reducedMotion,
    ),
    makeRow(
      'strategy-hybrid-start-end',
      'Hybrid · start/end · cinematic',
      'Rapid taps and holds stay faint while hybrid movement alternates between floating and scrolling.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#C58CFF',
      [480, 210],
      330,
      124,
      undefined,
      { horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
      reducedMotion,
    ),
    makeRow(
      'sticky-continuous',
      'Sticky row · continuous · compact landscape',
      'This continuous header remains pinned while its child row scrolls beneath it.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#49D6C8',
      [340, 120],
      232,
      90,
      {
        sectionHeader: true,
        sectionName: 'focusTransitionStickyContinuous',
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-continuous-child',
      'Section content 1/3 · instant · wide landscape',
      'The continuous sticky row stays pinned above this instant content row.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#75E6A4',
      [520, 180],
      300,
      110,
      {
        parentSectionName: 'focusTransitionStickyContinuous',
        screenPosition: [0, 364],
        clippingRect: [0, 364, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-continuous-content-portrait',
      'Section content 2/3 · continuous · portrait',
      'Move Down again: the continuous sticky row remains pinned while this taller content row replaces the previous row.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#49D6C8',
      [200, 300],
      412,
      104,
      {
        parentSectionName: 'focusTransitionStickyContinuous',
        screenPosition: [0, 364],
        clippingRect: [0, 364, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-continuous-content-square',
      'Section content 3/3 · start/end · square',
      'The continuous sticky row stays pinned for a third content row and is replaced only when the next sticky section begins.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#A78BFA',
      [250, 250],
      362,
      116,
      {
        parentSectionName: 'focusTransitionStickyContinuous',
        screenPosition: [0, 364],
        clippingRect: [0, 364, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-instant',
      'Sticky row · instant · compact portrait',
      'This instant header remains pinned while its child row scrolls beneath it.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FF8A65',
      [180, 220],
      332,
      120,
      {
        sectionHeader: true,
        sectionName: 'focusTransitionStickyInstant',
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-instant-child',
      'Section content 1/3 · start/end · landscape',
      'The instant sticky row stays pinned above this start/end content row.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#FFB86B',
      [360, 180],
      300,
      100,
      {
        parentSectionName: 'focusTransitionStickyInstant',
        screenPosition: [0, 464],
        clippingRect: [0, 464, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-instant-content-wide',
      'Section content 2/3 · instant · wide landscape',
      'Move Down again: the instant sticky row remains pinned while the shared indicator snaps to this wider content.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FF8A65',
      [460, 200],
      320,
      112,
      {
        parentSectionName: 'focusTransitionStickyInstant',
        screenPosition: [0, 464],
        clippingRect: [0, 464, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-instant-content-square',
      'Section content 3/3 · continuous · square',
      'The instant sticky row stays pinned for a third content row and is replaced only by the start/end sticky section.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#66E3FF',
      [240, 240],
      352,
      108,
      {
        parentSectionName: 'focusTransitionStickyInstant',
        screenPosition: [0, 464],
        clippingRect: [0, 464, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-start-end',
      'Sticky row · start/end · compact landscape',
      'This start/end header remains pinned while its child row scrolls beneath it.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#FFD166',
      [260, 160],
      272,
      110,
      {
        sectionHeader: true,
        sectionName: 'focusTransitionStickyStartEnd',
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-start-end-child',
      'Section content 1/3 · continuous · cinematic cards',
      'The start/end sticky row stays pinned above this continuous content row.',
      CollectionViewFocusIndicatorTransitionType.Continuous,
      '#A78BFA',
      [480, 210],
      322,
      120,
      {
        parentSectionName: 'focusTransitionStickyStartEnd',
        screenPosition: [0, 404],
        clippingRect: [0, 404, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-start-end-content-portrait',
      'Section content 2/3 · start/end · portrait',
      'Move Down again: the start/end sticky row remains pinned while this portrait content row scrolls into place.',
      CollectionViewFocusIndicatorTransitionType.StartEnd,
      '#FFD166',
      [210, 315],
      426,
      108,
      {
        parentSectionName: 'focusTransitionStickyStartEnd',
        screenPosition: [0, 404],
        clippingRect: [0, 404, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
    makeRow(
      'sticky-start-end-content-wide',
      'Section content 3/3 · instant · wide landscape',
      'The start/end sticky row stays pinned through the final content row, including an instant transition boundary.',
      CollectionViewFocusIndicatorTransitionType.Instant,
      '#FFB86B',
      [560, 220],
      342,
      124,
      {
        parentSectionName: 'focusTransitionStickyStartEnd',
        screenPosition: [0, 404],
        clippingRect: [0, 404, 1920, 790],
      },
      undefined,
      reducedMotion,
    ),
  ];

  return rows;
}

export function CreateFocusTransitionMutationRow(
  reducedMotion = false,
): ICollectionViewDataSourceRow<FocusTransitionRigRowData, FocusTransitionRigItem> {
  return makeRow(
    'runtime-mutation',
    'Runtime mutation · inserted while focus was moving',
    'Replay removes this row again; the pooled indicator and focused indices must remain valid.',
    CollectionViewFocusIndicatorTransitionType.Instant,
    '#FDE047',
    [340, 190],
    304,
    100,
    undefined,
    { horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
    reducedMotion,
  );
}

function makeRow(
  id: string,
  label: string,
  description: string,
  transitionType: CollectionViewFocusIndicatorTransitionType | undefined,
  indicatorBlendColor: string,
  cellSize: [number, number],
  height: number,
  spacing: number,
  sectionSettings?: FocusTransitionRigSectionSettings,
  focusSettings?: Partial<ICollectionViewRowSettings['focusSettings']>,
  reducedMotion = false,
): ICollectionViewDataSourceRow<FocusTransitionRigRowData, FocusTransitionRigItem> {
  const effectiveTransition = resolveRigTransition(transitionType, reducedMotion);
  const reducedSuffix = reducedMotion && transitionType !== undefined &&
    transitionType !== CollectionViewFocusIndicatorTransitionType.Instant
    ? ' · reduced→instant'
    : '';
  return {
    id: `focus-transition-${id}`,
    settings: {
      ...BASE_ROW_SETTINGS,
      cellSize,
      height,
      spacing,
      ...sectionSettings,
      focusSettings: {
        ...BASE_ROW_SETTINGS.focusSettings,
        indicatorBlendColor,
        transitionType: effectiveTransition,
        ...focusSettings,
      },
    },
    data: {
      label: `${label}${reducedSuffix}`,
      description,
      transitionType: effectiveTransition,
    },
    items: makeItems(id, 8, cellSize),
  };
}

function makeMixedItemRow(
  reducedMotion: boolean,
): ICollectionViewDataSourceRow<FocusTransitionRigRowData, FocusTransitionRigItem> {
  const row = makeRow(
    'mixed-items',
    'Per-item overrides · continuous / instant / start-end / styled',
    'Each tile owns its transition; tile 4 also changes image, offsets, color, and scale without allocating another indicator.',
    CollectionViewFocusIndicatorTransitionType.Continuous,
    '#6EE7B7',
    [300, 200],
    316,
    112,
    undefined,
    { horizAnimSettings: RowFocusAnimationStrategy.Floating },
    reducedMotion,
  );
  if (row.settings) {
    row.settings.useMixedFocusSettings = true;
  }

  const itemTransitions = [
    CollectionViewFocusIndicatorTransitionType.Continuous,
    CollectionViewFocusIndicatorTransitionType.Instant,
    CollectionViewFocusIndicatorTransitionType.StartEnd,
  ];
  for (let index = 0; index < row.items.length; index++) {
    const transitionType = itemTransitions[index % itemTransitions.length];
    row.items[index].focusSettings = {
      transitionType: resolveRigTransition(transitionType, reducedMotion),
    };
  }
  row.items[3].focusSettings = {
    ...row.items[3].focusSettings,
    indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
    indicatorBlendColor: '#F472B6',
    feedbackOffsets: [-24, -8, 24, 8],
    focusedScale: 1.05,
  };
  return row;
}

/**
 * Button-shaped cells exercise per-item transition selection while expressing focus through their
 * own blue surface. The pooled CollectionView ring stays suppressed for this row.
 */
function makeButtonItemRow(
  reducedMotion: boolean,
  effectsSupported: boolean,
): ICollectionViewDataSourceRow<FocusTransitionRigRowData, FocusTransitionRigItem> {
  const row = makeRow(
    'button-items',
    'Button cells',
    'Move or hold Right: the focused button turns blue. This row uses button-shaped cells without a shared CollectionView focus ring.',
    CollectionViewFocusIndicatorTransitionType.Continuous,
    '#66E3FF',
    [260, 72],
    188,
    28,
    undefined,
    {
      feedbackOffsets: [-10, -10, 10, 10],
      horizAnimSettings: RowFocusAnimationStrategy.Floating,
      hideFocusIndicator: true,
    },
    reducedMotion,
  );
  if (row.settings) {
    row.settings.cellSettingsKey = effectsSupported ? 'cells.focusTransitionButton' : 'cells.focusTransitionButtonImage';
    row.settings.useMixedFocusSettings = true;
  }

  const modes = [
    [CollectionViewFocusIndicatorTransitionType.Continuous, '#66E3FF'],
    [CollectionViewFocusIndicatorTransitionType.Instant, '#FFB86B'],
    [CollectionViewFocusIndicatorTransitionType.StartEnd, '#A78BFA'],
  ] as const;
  for (let index = 0; index < row.items.length; index++) {
    const [transitionType, indicatorBlendColor] = modes[index % modes.length];
    row.items[index].title = transitionLabel(transitionType);
    row.items[index].focusSettings = {
      transitionType: resolveRigTransition(transitionType, reducedMotion),
      indicatorBlendColor,
      feedbackOffsets: [-10, -10, 10, 10],
      focusedScale: 1.04,
    };
  }
  return row;
}

/**
 * Reuses the selectable supplementary-header controller from CollectionViewSupplementaryViewsRig.
 * Supplementary focus has no transition API: its focused style switches immediately while the
 * pooled cell ring is suppressed, then the cell ring is restored when focus returns to the row.
 */
function makeSupplementaryHeaderRow(
  reducedMotion: boolean,
): ICollectionViewDataSourceRow<FocusTransitionRigRowData, FocusTransitionRigItem> {
  const accentColor = '#66E3FF';
  const row = makeRow(
    'supplementary-header',
    'Selectable supplementary header · no focus-transition animation',
    'UP switches the header focused style immediately and suppresses the pooled cell ring; DOWN restores the cell ring immediately.',
    CollectionViewFocusIndicatorTransitionType.Continuous,
    accentColor,
    [360, 203],
    318,
    84,
    undefined,
    { horizAnimSettings: RowFocusAnimationStrategy.Floating },
    reducedMotion,
  );
  if (row.settings) {
    row.settings.headerSettings = {
      headerAppearance: 'onTop',
      headerClass: 'SupplementaryViewSampleHeader',
      headerComponent: 'headerComponents.supplementaryViewSample',
      positionOffset: [160, 0],
      height: 92,
      presentationUpdateMode: 'discrete',
      isFocusable: true,
    };
  }
  row.data = {
    ...row.data,
    title: 'Supplementary header · instant style switch',
    subtitle: 'Header focus does not use Continuous, Instant, or Start/End',
    accentColor,
    accessibilityText: 'Selectable supplementary header with no focus transition animation',
  };
  return row;
}

function makeItems(rowId: string, count: number, cellSize: [number, number]): FocusTransitionRigItem[] {
  const items: FocusTransitionRigItem[] = [];
  for (let index = 0; index < count; index++) {
    items.push({
      id: `${rowId}-${index}`,
      title: `${index + 1}`,
      imageUrl: `https://via.assets.so/movie.png?id=focus-${rowId}-${index}&q=90&w=${cellSize[0]}&h=${cellSize[1]}`,
      tileWidth: cellSize[0],
      tileHeight: cellSize[1],
    });
  }
  return items;
}

/** Visual validation rig for CollectionView focus-indicator transition modes. */
@view('CollectionViewFocusTransitionsRig')
export class CollectionViewFocusTransitionsRigView
  extends BaseExampleScreenView<CollectionViewFocusTransitionsRigState> {

  @state private dataSource = new CollectionViewDataSource([]);
  private requestedDefaultTransition = FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION;
  private collectionDefaultTransition = FOCUS_TRANSITIONS_RIG_DEFAULT_TRANSITION;
  private focusIndicatorAppearance = ICollectionViewFocusIndicatorAppearance.Behind;
  private reducedMotion = false;
  private mutationRowPresent = false;
  private lastHandledInputTimestamp = -1;
  private savedFocusRowIndex = 0;
  private savedFocusItemIndex = 0;
  private selectionSequence = 0;
  private buttonEffectsSupported = false;
  @state private selectionStatus = 'No selection';

  constructor() {
    super();
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    const launchArgs = app?.launchArgs;
    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    if (rectangle.hasField('effect')) {
      this.buttonEffectsSupported = CreateObject<ISGNEffect>('roSGNode', 'Effect').supported;
    }
    if (launchArgs?.focusSurfaceImages === 'true') this.buttonEffectsSupported = false;
    this.requestedDefaultTransition = ResolveFocusTransitionRigDefault(
      launchArgs?.[FOCUS_TRANSITIONS_RIG_DEFAULT_ARG],
    );
    this.reducedMotion = ResolveFocusTransitionRigReducedMotion(
      launchArgs?.[FOCUS_TRANSITIONS_RIG_REDUCED_MOTION_ARG],
    );
    this.collectionDefaultTransition = this.reducedMotion
      ? CollectionViewFocusIndicatorTransitionType.Instant
      : this.requestedDefaultTransition;
    this.focusIndicatorAppearance = ResolveFocusTransitionRigAppearance(
      launchArgs?.[FOCUS_TRANSITIONS_RIG_APPEARANCE_ARG],
    );
    this.dataSource.appendRows(
      CreateFocusTransitionRigRows({
        defaultTransition: this.requestedDefaultTransition,
        reducedMotion: this.reducedMotion,
        buttonEffectsSupported: this.buttonEffectsSupported,
      }),
      undefined,
      true,
    );
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111F' }),
        CollectionView({
          id: FOCUS_TRANSITIONS_RIG_COLLECTION_ID,
          dataSource: this.dataSource,
          viewportWidth: 1920,
          viewportHeight: 790,
          rowSpacing: 72,
          focusIndicatorAppearance: this.focusIndicatorAppearance,
          focusIndicatorTransitionType: this.collectionDefaultTransition,
          // Keep each heterogeneous destination row anchored in the viewport so its horizontal
          // indicator transition can be inspected instead of landing partially below the screen.
          verticalFocusAnimationType: VerticalFocusAnimationType.Fixed,
          baseAnimationDuration: 650,
          fastScrollDuration: 300,
          onSupplementarySelected: (event: CollectionViewSupplementarySelectionEvent) => {
            this.selectionStatus = `Selection ${++this.selectionSequence} · Header focus confirmed · row ${event.rowIndex + 1}`;
          },
          onItemSelected: (event: CollectionViewEvent) => {
            if (event.itemIndex !== undefined) {
              this.selectionStatus = `Selection ${++this.selectionSequence} · Cell focus confirmed · row ${event.rowIndex + 1}`;
            }
          },
        })
          .translation([0, 290])
          .width(1920)
          .height(790)
          .nextFocusMap(FOCUS_TRANSITIONS_RIG_FOCUS_MAP)
          .onInputEvent((event) => this.handleRigInput(event))
          .isInitialFocus(),
        // Mask recycled rows once they scroll behind the explanatory legend.
        Rectangle({ width: 1780, height: 290, color: '#07111F' }).translation([140, 0]),
        Label({
          text: 'CollectionView focus transitions',
          fontKey: '~theme.fonts.heading-40',
          color: '#FFFFFF',
          width: 1640,
          height: 52,
        }).translation([200, 22]),
        Label({
          id: FOCUS_TRANSITIONS_RIG_CONFIG_LABEL_ID,
          text: `Default: ${transitionLabel(this.collectionDefaultTransition)} · ${this.focusIndicatorAppearance === ICollectionViewFocusIndicatorAppearance.OnTop ? 'ON TOP' : 'BEHIND'} · ${this.reducedMotion ? 'REDUCED MOTION' : 'NORMAL MOTION'} · PLAY focus toggle · REPLAY insert/remove row`,
          fontKey: '~theme.fonts.text-regular-20',
          color: '#A9B8C8',
          width: 1260,
          height: 34,
        }).translation([200, 76]),
        Label({
          id: 'focusTransitionsSurfaceMode',
          text: this.buttonEffectsSupported ? 'Button surfaces: Effect + generated shadow' : 'Button surfaces: generated-image fallback',
          fontKey: '~theme.fonts.text-regular-16',
          color: '#A9B8C8',
          width: 680,
          height: 20,
        }).translation([900, 102]),
        Label({
          id: FOCUS_TRANSITIONS_RIG_SELECTION_STATUS_ID,
          text: this.selectionStatus,
          fontKey: '~theme.fonts.text-regular-16',
          color: '#71E6A7',
          width: 680,
          height: 20,
        }).translation([200, 102]),
        Button({
          id: FOCUS_TRANSITIONS_RIG_BLUR_TARGET_ID,
          text: 'PLAY: return',
          width: 180,
          height: 52,
          onClick: () => this.restoreCollectionFocus(),
        })
          .translation([1500, 28])
          .nextFocusMap({ default: FOCUS_TRANSITIONS_RIG_COLLECTION_ID })
          .onInputEvent((event) => this.handleRigInput(event)),
        createModeCard(
          'CONTINUOUS · TRAVELS',
          'The ring travels with focus. Position and size interpolate on every frame.',
          '#66E3FF',
          160,
        ),
        createModeCard(
          'INSTANT · JUMPS',
          'The ring pops between visible tiles. During required row scroll it hides, then pops at the settled tile.',
          '#FFB86B',
          560,
        ),
        createModeCard(
          'START/END · FADES',
          'One tap fades endpoints. Rapid taps and holds stay faint across intermediates, then reveal the settled end.',
          '#A78BFA',
          960,
        ),
      ]),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (this.handleRigInput(event)) {
      return;
    }
    super.onInputEvent(event);
  }

  private handleRigInput(event: HsInputEvent): boolean {
    if (!event.isKeyPress) {
      return false;
    }
    if (event.timestamp === this.lastHandledInputTimestamp) {
      return true;
    }

    if (event.key === Key.Play) {
      this.lastHandledInputTimestamp = event.timestamp;
      event.consumed = true;
      const collectionView = this.getCollectionView();
      if (collectionView?.isInFocusChain()) {
        this.savedFocusRowIndex = collectionView.focusedIndices[0];
        this.savedFocusItemIndex = collectionView.focusedIndices[1];
        this.setFocusedSubview(FOCUS_TRANSITIONS_RIG_BLUR_TARGET_ID);
      } else {
        this.restoreCollectionFocus();
      }
      return true;
    }

    if ((event.key === Key.Options || event.key === Key.Replay) &&
      this.getCollectionView()?.isInFocusChain()) {
      this.lastHandledInputTimestamp = event.timestamp;
      event.consumed = true;
      this.toggleMutationRow();
      return true;
    }
    return false;
  }

  private toggleMutationRow(): void {
    if (this.mutationRowPresent) {
      this.dataSource.removeRow(FOCUS_TRANSITIONS_RIG_MUTATION_ROW_ID, true);
    } else {
      this.dataSource.appendRows(
        [CreateFocusTransitionMutationRow(this.reducedMotion)],
        FOCUS_TRANSITIONS_RIG_MUTATION_INDEX,
        true,
      );
    }
    this.mutationRowPresent = !this.mutationRowPresent;
  }

  private getCollectionView(): CollectionViewView | undefined {
    return this.getSubView<CollectionViewView>(FOCUS_TRANSITIONS_RIG_COLLECTION_ID);
  }

  private restoreCollectionFocus(): void {
    this.setFocusedSubview(FOCUS_TRANSITIONS_RIG_COLLECTION_ID);
    this.getCollectionView()?.jumpToRow(
      this.savedFocusRowIndex,
      this.savedFocusItemIndex,
      true,
    );
  }
}

function createModeCard(title: string, description: string, color: string, x: number): ViewStruct<ViewState> {
  return Group([
    Rectangle({ width: 370, height: 138, color: '#102238' }),
    Rectangle({ width: 8, height: 138, color }),
    Label({
      text: title,
      fontKey: '~theme.fonts.text-bold-20',
      color,
      width: 322,
      height: 36,
    }).translation([26, 16]),
    Label({
      text: description,
      fontKey: '~theme.fonts.text-regular-16',
      color: '#D7E1EC',
      width: 322,
      height: 76,
      wrap: true,
      maxLines: 3,
    }).translation([26, 54]),
  ]).translation([x, 126]);
}
