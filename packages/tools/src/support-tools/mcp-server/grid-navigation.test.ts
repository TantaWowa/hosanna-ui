/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import {
  buildSpringboardNavigationKeys,
  buildTwoZoneGridNavigationKeys,
  fallbackPrimaryGridColumnsFromSectionCount,
  fallbackSecondaryEntryRightCount,
  gridKeysBetweenFlatIndices,
} from './grid-navigation.js';

describe('fallbackPrimaryGridColumnsFromSectionCount', () => {
  it('matches legacy SpringboardScreen heuristic when introspection is unavailable', () => {
    expect(fallbackPrimaryGridColumnsFromSectionCount(7)).toBe(1);
    expect(fallbackPrimaryGridColumnsFromSectionCount(8)).toBe(2);
  });
});

describe('fallbackSecondaryEntryRightCount', () => {
  it('uses 2 rights when primary grid is multi-column', () => {
    expect(fallbackSecondaryEntryRightCount(2)).toBe(2);
  });
  it('uses 1 right for single column', () => {
    expect(fallbackSecondaryEntryRightCount(1)).toBe(1);
  });
});

describe('gridKeysBetweenFlatIndices', () => {
  it('moves along row then column in a 2-column grid', () => {
    expect(gridKeysBetweenFlatIndices(0, 3, 2)).toEqual(['Down', 'Right']);
    expect(gridKeysBetweenFlatIndices(3, 0, 2)).toEqual(['Up', 'Left']);
  });
});

describe('buildTwoZoneGridNavigationKeys', () => {
  it('navigates primary grid only', () => {
    const keys = buildTwoZoneGridNavigationKeys({
      targetPrimaryIndex: 3,
      targetSecondaryIndex: null,
      select: false,
      primaryCols: 2,
      secondaryCols: 3,
      secondaryEntryRights: 2,
      selectedPrimaryIndex: 0,
      resolved: { focusZone: 'primaryGrid', primaryIndex: 0 },
    });
    expect(keys).toEqual(['Down', 'Right']);
  });
});

describe('buildSpringboardNavigationKeys (aliases)', () => {
  const base = {
    sectionCols: 2,
    rigCols: 3,
    rigEntryRights: 2,
    selectedSectionIndex: 0,
  };

  it('from rig same section moves only within rig grid', () => {
    const keys = buildSpringboardNavigationKeys({
      ...base,
      targetSectionIndex: 0,
      targetButtonIndex: 1,
      select: true,
      resolved: { focusZone: 'rigButtons', sectionIndex: 0, buttonIndex: 2 },
    });
    expect(keys).toEqual(['Left', 'Select']);
  });
});
