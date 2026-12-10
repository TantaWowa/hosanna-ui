/**
 * Generic row-major GridGroup navigation (matches GridGroup.findNextFocusable).
 * "Two-zone" pattern: primary grid (e.g. menu strip) + secondary grid (e.g. detail tiles), connected by Right/Left.
 * Springboard-specific names are thin aliases — core math is layout-agnostic.
 */

/** Default GridGroup column count when `.columns()` is never applied (GridGroupView default state). */
export const DEFAULT_SECONDARY_GRID_COLUMNS = 3;

/**
 * Computes Up/Down/Left/Right sequence between flat indices in a row-major grid.
 */
export function gridKeysBetweenFlatIndices(fromIdx: number, toIdx: number, cols: number): string[] {
  if (fromIdx === toIdx || cols < 1) return [];
  const fromRow = Math.floor(fromIdx / cols);
  const fromCol = fromIdx % cols;
  const toRow = Math.floor(toIdx / cols);
  const toCol = toIdx % cols;
  const keys: string[] = [];
  const dr = toRow - fromRow;
  if (dr > 0) {
    for (let i = 0; i < dr; i++) keys.push('Down');
  } else if (dr < 0) {
    for (let i = 0; i < -dr; i++) keys.push('Up');
  }
  const dc = toCol - fromCol;
  if (dc > 0) {
    for (let i = 0; i < dc; i++) keys.push('Right');
  } else if (dc < 0) {
    for (let i = 0; i < -dc; i++) keys.push('Left');
  }
  return keys;
}

/** Last-resort when GetAppStructure has no `gridNavigation` (older clients). */
export function fallbackPrimaryGridColumnsFromSectionCount(sectionCount: number): number {
  return sectionCount > 7 ? 2 : 1;
}

export function fallbackSecondaryEntryRightCount(primaryCols: number): number {
  return primaryCols >= 2 ? 2 : 1;
}

// --- Two-zone (generic) ---

export type TwoZoneFocusZone = 'primaryGrid' | 'secondaryGrid' | 'other';

export interface TwoZoneGridFocusResolved {
  focusZone: TwoZoneFocusZone;
  primaryIndex?: number;
  secondaryIndex?: number;
}

export interface BuildTwoZoneGridNavigationKeysArgs {
  targetPrimaryIndex: number;
  targetSecondaryIndex: number | null;
  select: boolean;
  primaryCols: number;
  secondaryCols: number;
  /** Right presses from primary strip into secondary grid (focus chrome / spacers). */
  secondaryEntryRights: number;
  /** Which primary bucket is "selected" for data (e.g. selectedSectionIndex). */
  selectedPrimaryIndex: number;
  resolved: TwoZoneGridFocusResolved;
}

/**
 * Navigate primary grid → optional secondary grid → optional Select.
 */
export function buildTwoZoneGridNavigationKeys(args: BuildTwoZoneGridNavigationKeysArgs): string[] {
  const {
    targetPrimaryIndex,
    targetSecondaryIndex,
    select,
    primaryCols,
    secondaryCols,
    secondaryEntryRights,
    selectedPrimaryIndex,
    resolved,
  } = args;

  const keys: string[] = [];
  const tgtP = targetPrimaryIndex;
  const tgtS = targetSecondaryIndex;

  if (resolved.focusZone === 'secondaryGrid' && resolved.primaryIndex !== undefined) {
    if (tgtS !== null && resolved.primaryIndex === tgtP) {
      const from = resolved.secondaryIndex ?? 0;
      keys.push(...gridKeysBetweenFlatIndices(from, tgtS, secondaryCols));
      if (select) keys.push('Select');
      return keys;
    }
    keys.push('Left');
    const flatOnPrimary = selectedPrimaryIndex;
    keys.push(...gridKeysBetweenFlatIndices(flatOnPrimary, tgtP, primaryCols));
    if (tgtS !== null) {
      for (let i = 0; i < secondaryEntryRights; i++) keys.push('Right');
      keys.push(...gridKeysBetweenFlatIndices(0, tgtS, secondaryCols));
      if (select) keys.push('Select');
    }
    return keys;
  }

  const flatPrimary =
    resolved.focusZone === 'primaryGrid' && resolved.primaryIndex !== undefined
      ? resolved.primaryIndex
      : selectedPrimaryIndex;

  keys.push(...gridKeysBetweenFlatIndices(flatPrimary, tgtP, primaryCols));

  if (tgtS !== null) {
    for (let i = 0; i < secondaryEntryRights; i++) keys.push('Right');
    keys.push(...gridKeysBetweenFlatIndices(0, tgtS, secondaryCols));
    if (select) keys.push('Select');
  }

  return keys;
}

// --- Springboard aliases (MCP / app structure use these labels) ---

export type SpringboardFocusZone = 'sectionMenu' | 'rigButtons' | 'other';

export interface ResolvedSpringboardFocus {
  focusZone: SpringboardFocusZone;
  sectionIndex?: number;
  buttonIndex?: number;
}

export function springboardFocusToTwoZone(r: ResolvedSpringboardFocus): TwoZoneGridFocusResolved {
  if (r.focusZone === 'sectionMenu') {
    return { focusZone: 'primaryGrid', primaryIndex: r.sectionIndex };
  }
  if (r.focusZone === 'rigButtons') {
    return {
      focusZone: 'secondaryGrid',
      primaryIndex: r.sectionIndex,
      secondaryIndex: r.buttonIndex,
    };
  }
  return { focusZone: 'other' };
}

export interface BuildSpringboardSpringKeysArgs {
  targetSectionIndex: number;
  targetButtonIndex: number | null;
  select: boolean;
  sectionCols: number;
  rigCols: number;
  rigEntryRights: number;
  selectedSectionIndex: number;
  resolved: ResolvedSpringboardFocus;
}

export function buildSpringboardNavigationKeys(args: BuildSpringboardSpringKeysArgs): string[] {
  const two = springboardFocusToTwoZone(args.resolved);
  return buildTwoZoneGridNavigationKeys({
    targetPrimaryIndex: args.targetSectionIndex,
    targetSecondaryIndex: args.targetButtonIndex,
    select: args.select,
    primaryCols: args.sectionCols,
    secondaryCols: args.rigCols,
    secondaryEntryRights: args.rigEntryRights,
    selectedPrimaryIndex: args.selectedSectionIndex,
    resolved: two,
  });
}

export interface SpringboardSectionRow {
  index: number;
  title: string;
  buttons: Array<{ index: number; label: string; viewClass?: string }>;
}

export function mcpCurrentFocusToResolved(
  cf: { sectionIndex?: number; buttonIndex?: number | null; focusZone?: string } | undefined
): ResolvedSpringboardFocus {
  if (!cf) {
    return { focusZone: 'other' };
  }
  const z = cf.focusZone;
  if (z === 'sectionMenu' && cf.sectionIndex !== undefined) {
    return { focusZone: 'sectionMenu', sectionIndex: cf.sectionIndex };
  }
  if (z === 'rigButtons' && cf.sectionIndex !== undefined) {
    return {
      focusZone: 'rigButtons',
      sectionIndex: cf.sectionIndex,
      buttonIndex: cf.buttonIndex ?? undefined,
    };
  }
  if (cf.buttonIndex !== null && cf.buttonIndex !== undefined) {
    return {
      focusZone: 'rigButtons',
      sectionIndex: cf.sectionIndex ?? 0,
      buttonIndex: cf.buttonIndex,
    };
  }
  if (cf.sectionIndex !== undefined) {
    return { focusZone: 'sectionMenu', sectionIndex: cf.sectionIndex };
  }
  return { focusZone: 'other' };
}

export interface FindSpringboardTargetArgs {
  section?: string;
  button?: string;
  target?: string;
  viewClass?: string;
}

export function findSpringboardTargetInSections(
  sections: SpringboardSectionRow[],
  args: FindSpringboardTargetArgs
): {
  targetSectionIndex: number;
  targetButtonIndex: number | null;
  foundSection: SpringboardSectionRow;
  foundButton: SpringboardSectionRow['buttons'][0] | null;
} | null {
  const { section, button, target, viewClass } = args;
  let targetSectionIndex: number | null = null;
  let targetButtonIndex: number | null = null;
  let foundSection: SpringboardSectionRow | null = null;
  let foundButton: SpringboardSectionRow['buttons'][0] | null = null;

  if (section) {
    for (const s of sections) {
      if (s.title.toLowerCase().includes(section.toLowerCase())) {
        targetSectionIndex = s.index;
        foundSection = s;
        break;
      }
    }
  }

  if (button || target) {
    const searchLabel = button || target || '';
    const sectionsToSearch = foundSection ? [foundSection] : sections;
    for (const s of sectionsToSearch) {
      for (const btn of s.buttons) {
        if (btn.label.toLowerCase().includes(searchLabel.toLowerCase())) {
          targetSectionIndex = s.index;
          targetButtonIndex = btn.index;
          foundSection = s;
          foundButton = btn;
          break;
        }
      }
      if (foundButton) break;
    }
  }

  if (viewClass) {
    for (const s of sections) {
      for (const btn of s.buttons) {
        if (btn.viewClass && btn.viewClass.toLowerCase().includes(viewClass.toLowerCase())) {
          targetSectionIndex = s.index;
          targetButtonIndex = btn.index;
          foundSection = s;
          foundButton = btn;
          break;
        }
      }
      if (foundButton) break;
    }
  }

  if (targetSectionIndex === null || !foundSection) {
    return null;
  }

  return {
    targetSectionIndex,
    targetButtonIndex,
    foundSection,
    foundButton,
  };
}

/** @deprecated Use DEFAULT_SECONDARY_GRID_COLUMNS */
export const DEFAULT_RIG_GRID_COLUMNS = DEFAULT_SECONDARY_GRID_COLUMNS;

/** @deprecated Use fallbackPrimaryGridColumnsFromSectionCount */
export const sectionMenuColumnsFromSectionCount = fallbackPrimaryGridColumnsFromSectionCount;

/** @deprecated Use fallbackSecondaryEntryRightCount(primaryCols) */
export function rigEntryRightCountFromSectionColumns(sectionCols: number): number {
  return fallbackSecondaryEntryRightCount(sectionCols);
}
