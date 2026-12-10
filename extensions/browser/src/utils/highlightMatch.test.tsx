/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { highlightMatch } from './highlightMatch';

describe('highlightMatch', () => {
  it('should return original text when query is empty', () => {
    const result = highlightMatch('Hello World', '');
    expect(result).toBe('Hello World');
  });

  it('should return original text when query is undefined', () => {
    const result = highlightMatch('Hello World', undefined as any);
    expect(result).toBe('Hello World');
  });

  it('should return original text when text is empty', () => {
    const result = highlightMatch('', 'query');
    expect(result).toBe('');
  });

  it('should return original text when text is undefined', () => {
    const result = highlightMatch(undefined as any, 'query');
    expect(result).toBe(undefined);
  });

  it('should return original text when query is not found', () => {
    const result = highlightMatch('Hello World', 'xyz');
    expect(result).toBe('Hello World');
  });

  it('should highlight single occurrence at start of text', () => {
    const result = highlightMatch('Hello World', 'Hello');
    const { container } = render(result);
    expect(container).toHaveTextContent('Hello World');

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveStyle({
      background: '#fff3b0',
      color: 'black'
    });
    expect(span).toHaveTextContent('Hello');
  });

  it('should highlight single occurrence in middle of text', () => {
    const result = highlightMatch('Hello World', 'llo');
    const { container } = render(result);
    expect(container).toHaveTextContent('Hello World');

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('llo');
  });

  it('should highlight single occurrence at end of text', () => {
    const result = highlightMatch('Hello World', 'World');
    const { container } = render(result);
    expect(container).toHaveTextContent('Hello World');

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('World');
  });

  it('should be case insensitive', () => {
    const result = highlightMatch('Hello World', 'hello');
    const { container } = render(result);

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('Hello');
  });

  it('should handle multiple words in query', () => {
    const result = highlightMatch('Hello Beautiful World', 'beautiful world');
    const { container } = render(result);

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('Beautiful World');
  });

  it('should highlight first occurrence when multiple matches exist', () => {
    const result = highlightMatch('test test test', 'test');
    const { container } = render(result);

    const spans = container.querySelectorAll('span');
    expect(spans).toHaveLength(1);
    expect(spans[0]).toHaveTextContent('test');
  });

  it('should preserve text before and after highlight', () => {
    const result = highlightMatch('Hello Beautiful World', 'Beautiful');
    const { container } = render(result);

    expect(container).toHaveTextContent('Hello Beautiful World');

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('Beautiful');

    // Check that text is structured correctly
    const textNodes = container.textContent;
    expect(textNodes).toBe('Hello Beautiful World');
  });

  it('should handle special characters in query', () => {
    const result = highlightMatch('user@example.com', '@example');
    const { container } = render(result);

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('@example');
  });

  it('should handle query with spaces', () => {
    const result = highlightMatch('Hello World Test', 'World Test');
    const { container } = render(result);

    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveTextContent('World Test');
  });

  it('should handle empty string query with spaces in text', () => {
    const result = highlightMatch('Hello   World', '');
    expect(result).toBe('Hello   World');
  });
});
