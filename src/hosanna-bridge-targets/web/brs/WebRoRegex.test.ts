import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoRegex } from './WebRoRegex';

describe('WebRoRegex', () => {
  let regex: WebRoRegex;

  beforeEach(() => {
    regex = new WebRoRegex('(a|(z))(bc)');
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Basic Regex Methods', () => {
    it('should match a pattern in a string', () => {
      const text = 'abc';
      expect(regex.IsMatch(text)).toBe(true);
    });

    it('should not match a pattern in a string', () => {
      const text = 'def';
      expect(regex.IsMatch(text)).toBe(false);
    });

    it('should return the matched groups', () => {
      const text = 'abcd';
      expect(regex.Match(text)).toEqual(['abc', 'a', '', 'bc']);
    });

    // Add more complex tests for Match method
    it('should return multiple matched groups in a string', () => {
      const text = 'abc zbc';
      expect(regex.Match(text)).toEqual(['abc', 'a', '', 'bc']);
    });

    it('should handle nested groups correctly', () => {
      const text = 'zbc';
      expect(regex.Match(text)).toEqual(['zbc', 'z', 'z', 'bc']);
    });

    it('should handle optional groups correctly', () => {
      regex = new WebRoRegex('(a(b)?)');
      const text = 'ab';
      expect(regex.Match(text)).toEqual(['ab', 'ab', 'b']);
    });

    it('should handle non-capturing groups correctly', () => {
      regex = new WebRoRegex('(?:a)(bc)');
      const text = 'abc';
      expect(regex.Match(text)).toEqual(['abc', 'bc']);
    });

    it('should handle lookahead assertions correctly', () => {
      regex = new WebRoRegex('a(?=bc)');
      const text = 'abc';
      expect(regex.Match(text)).toEqual(['a']);
    });

    it('should handle lookbehind assertions correctly', () => {
      regex = new WebRoRegex('(?<=a)bc');
      const text = 'abc';
      expect(regex.Match(text)).toEqual(['bc']);
    });

    it('should return an empty array if no groups match', () => {
      const text = 'def';
      expect(regex.Match(text)).toEqual([]);
    });

    it('should replace a pattern in a string', () => {
      const text = 'abc';
      const replacement = 'xyz';
      expect(regex.Replace(text, replacement)).toBe('xyz');
    });

    it('should replace all occurrences of a pattern in a string', () => {
      const text = 'abc abc';
      const replacement = 'xyz';
      expect(regex.ReplaceAll(text, replacement)).toBe('xyz xyz');
    });

    // TODO:
    it.skip('should split a string by the pattern', () => {
      const text = 'abc def abc';
      regex = new WebRoRegex(' ');
      expect(regex.Split(text)).toEqual(['', ' def ']);
    });

    it('should return all matches in a string', () => {
      const text = 'abc abc';
      expect(regex.MatchAll(text)).toEqual([
        ['abc', 'a', 'bc'],
        ['abc', 'a', 'bc'],
      ]);
    });
  });

  describe('Advanced Regex Methods', () => {
    it('should throw an error for unsupported flags', () => {
      expect(() => new WebRoRegex('abc', 'x')).toThrow('x is not supported.');
    });

    // needs more attention
    it.skip('should parse replacement pattern correctly', () => {
      const text = 'abc';
      const replacement = '\\$&';
      expect(regex.Replace(text, replacement)).toBe('$abc');
    });
  });
});
