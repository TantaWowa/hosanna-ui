/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ViewStructPoolPropertySheet, { shouldUseViewStructPoolPropertySheet } from './index';
import type { IPoolInstanceDebugInfo } from '../../types/websocketResponses';

const baseRow = (over: Partial<IPoolInstanceDebugInfo>): IPoolInstanceDebugInfo => ({
  key: '__p_0',
  className: 'ButtonViewStruct',
  ...over,
});

describe('shouldUseViewStructPoolPropertySheet', () => {
  it('returns true when isViewStruct is set', () => {
    expect(shouldUseViewStructPoolPropertySheet(baseRow({ isViewStruct: true, hasRenderer: true }))).toBe(true);
  });

  it('returns true for *Struct class without renderer (legacy wire)', () => {
    expect(shouldUseViewStructPoolPropertySheet(baseRow({ className: 'ButtonViewStruct', hasRenderer: false }))).toBe(
      true
    );
  });

  it('returns false for normal mounted view row', () => {
    expect(
      shouldUseViewStructPoolPropertySheet(
        baseRow({ className: 'ButtonView', hasRenderer: true, isViewStruct: false })
      )
    ).toBe(false);
  });
});

describe('ViewStructPoolPropertySheet', () => {
  it('renders snapshot fields', () => {
    render(
      <ViewStructPoolPropertySheet
        row={baseRow({
          key: '__p_21',
          className: 'ButtonViewStruct',
          _hid: 'hs-abc',
          viewPhase: '3',
          hasParent: false,
          hasViewOwner: false,
          hasRenderer: false,
          isViewStruct: true,
        })}
      />
    );
    expect(screen.getByTestId('view-struct-pool-property-sheet')).toBeInTheDocument();
    expect(screen.getAllByText('ButtonViewStruct').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('__p_21')).toBeInTheDocument();
    expect(screen.getByText('hs-abc')).toBeInTheDocument();
  });
});
