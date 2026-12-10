import { describe, it, expect } from 'vitest';
import { buildFieldErrorMessagesFromItems } from './buildFieldErrorMessages';
import type { ErrorItemType } from '../../../types/store';

describe('buildFieldErrorMessagesFromItems', () => {
  it('maps split Hosanna fields to messages on Hosanna tab', () => {
    const items: ErrorItemType[] = [
      {
        errorField: { Hosanna: 'styleKey,fontStyleKey', SG: '' },
        errorType: 'KnownError',
        error: { message: 'Style controls.Label.episodeHeading not found!', stack: [] },
      },
    ];
    const map = buildFieldErrorMessagesFromItems(items, true, false);
    expect(map.styleKey).toBe('Style controls.Label.episodeHeading not found!');
    expect(map.fontStyleKey).toBe('Style controls.Label.episodeHeading not found!');
  });

  it('uses SG field on SG tab', () => {
    const items: ErrorItemType[] = [
      {
        errorField: { Hosanna: 'x', SG: 'text' },
        errorType: 'KnownError',
        error: { message: 'Bad font', stack: [] },
      },
    ];
    expect(buildFieldErrorMessagesFromItems(items, false, true).text).toBe('Bad font');
    expect(buildFieldErrorMessagesFromItems(items, false, true).x).toBeUndefined();
  });

  it('dedupes identical messages and joins distinct ones', () => {
    const items: ErrorItemType[] = [
      {
        errorField: { Hosanna: 'styleKey', SG: '' },
        errorType: 'KnownError',
        error: { message: 'Same', stack: [] },
      },
      {
        errorField: { Hosanna: 'styleKey', SG: '' },
        errorType: 'KnownError',
        error: { message: 'Same', stack: [] },
      },
      {
        errorField: { Hosanna: 'styleKey', SG: '' },
        errorType: 'KnownError',
        error: { message: 'Other', stack: [] },
      },
    ];
    expect(buildFieldErrorMessagesFromItems(items, true, false).styleKey).toBe('Same\n\nOther');
  });
});
