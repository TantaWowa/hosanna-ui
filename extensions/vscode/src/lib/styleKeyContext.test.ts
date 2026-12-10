import { describe, it, expect } from 'vitest';
import { computeNextSegments } from './styleKeyContext';

describe('styleKeyContext', () => {
  describe('computeNextSegments', () => {
    it('returns top-level segments when no prefix', () => {
      const allKeys = ['theme.colors', 'controls.button', 'text.primary'];
      const result = computeNextSegments(allKeys, '');

      expect(result).toEqual(['controls', 'text', 'theme']);
    });

    it('returns segments at the current level', () => {
      const allKeys = ['theme.colors.primary', 'theme.colors.secondary', 'theme.fonts.bold'];
      const result = computeNextSegments(allKeys, 'theme');

      expect(result).toEqual(['colors', 'fonts']);
    });

    it('returns segments at nested levels', () => {
      const allKeys = ['theme.colors.primary', 'theme.colors.secondary', 'theme.fonts.bold'];
      const result = computeNextSegments(allKeys, 'theme.colors');

      expect(result).toEqual(['primary', 'secondary']);
    });

    it('filters segments that match the current input', () => {
      const allKeys = ['theme.colors.primary', 'theme.colors.secondary', 'theme.other'];
      const result = computeNextSegments(allKeys, 'theme.c');

      expect(result).toEqual(['colors']);
    });

    it('returns empty array when no matches', () => {
      const allKeys = ['theme.colors.primary'];
      const result = computeNextSegments(allKeys, 'nonexistent');

      expect(result).toEqual([]);
    });

    it('returns unique sorted results', () => {
      const allKeys = ['theme.a', 'theme.b', 'other.a', 'theme.a'];
      const result = computeNextSegments(allKeys, 'theme');

      expect(result).toEqual(['a', 'b']);
    });
  });
});