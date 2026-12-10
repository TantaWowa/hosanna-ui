/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect } from 'vitest';
import {
  validateAppCommand,
  validateCollectionViewCommand,
  validateDataSourceCommand,
} from './CollectionViewDSLValidator';
import { DSLCommandNames, RowRelativePosition } from './CollectionViewDSLManagerAPI';

describe('CollectionViewDSLValidator', () => {
  describe('validateAppCommand', () => {
    it('should return valid for play with mediaId string', () => {
      const result = validateAppCommand(DSLCommandNames.Play, ['media123']);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for play with missing args', () => {
      const result = validateAppCommand(DSLCommandNames.Play, []);
      expect(result.valid).toBe(false);
      expect(result.message).toContain('mediaId');
    });

    it('should return invalid for play with wrong arg type', () => {
      const result = validateAppCommand(DSLCommandNames.Play, [123]);
      expect(result.valid).toBe(false);
    });

    it('should return valid for showScreen with screenClassName', () => {
      const result = validateAppCommand(DSLCommandNames.ShowScreen, ['TestScreen']);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for showScreen with missing args', () => {
      const result = validateAppCommand(DSLCommandNames.ShowScreen, []);
      expect(result.valid).toBe(false);
    });

    it('should return valid for showDialog with dialogClassName', () => {
      const result = validateAppCommand(DSLCommandNames.ShowDialog, ['ConfirmDialog']);
      expect(result.valid).toBe(true);
    });

    it('should return valid for customAction with actionName', () => {
      const result = validateAppCommand(DSLCommandNames.CustomAction, ['doSomething']);
      expect(result.valid).toBe(true);
    });

    it('should return invalid with unknownVerb for unknown app verb', () => {
      const result = validateAppCommand('unknownVerb' as any, []);
      expect(result.valid).toBe(false);
      expect(result.unknownVerb).toBe(true);
      expect(result.message).toContain('unknownVerb');
    });
  });

  describe('validateCollectionViewCommand', () => {
    it('should return valid for scrollToIndices with two numbers', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.ScrollToIndices, [1, 2]);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for scrollToIndices with missing args', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.ScrollToIndices, [1]);
      expect(result.valid).toBe(false);
    });

    it('should return invalid for scrollToIndices with wrong arg types', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.ScrollToIndices, ['a', 'b']);
      expect(result.valid).toBe(false);
    });

    it('should return valid for jumpToIndices with two numbers', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.JumpToIndices, [0, 5]);
      expect(result.valid).toBe(true);
    });

    it('should return valid for setContainerClippingRect with four numbers', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.SetContainerClippingRect, [10, 20, 30, 40]);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for setContainerClippingRect with insufficient args', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.SetContainerClippingRect, [10, 20]);
      expect(result.valid).toBe(false);
    });

    it('should return valid for focusRow with Previous', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.FocusRow, [RowRelativePosition.Previous]);
      expect(result.valid).toBe(true);
    });

    it('should return valid for focusRow with Next', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.FocusRow, [RowRelativePosition.Next]);
      expect(result.valid).toBe(true);
    });

    it('should return valid for focusRow with Current', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.FocusRow, [RowRelativePosition.Current]);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for focusRow with invalid position', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.FocusRow, ['invalid']);
      expect(result.valid).toBe(false);
      expect(result.message).toContain('Previous, Next, or Current');
    });

    it('should return invalid for focusRow with missing args', () => {
      const result = validateCollectionViewCommand(DSLCommandNames.FocusRow, []);
      expect(result.valid).toBe(false);
    });

    it('should return invalid with unknownVerb for unknown cv verb', () => {
      const result = validateCollectionViewCommand('unknownCvVerb' as any, []);
      expect(result.valid).toBe(false);
      expect(result.unknownVerb).toBe(true);
    });
  });

  describe('validateDataSourceCommand', () => {
    it('should return valid for setRowHidden with boolean', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowHidden, [true]);
      expect(result.valid).toBe(true);
    });

    it('should return valid for setRowHidden with false', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowHidden, [false]);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for setRowHidden with wrong arg type', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowHidden, ['true']);
      expect(result.valid).toBe(false);
    });

    it('should return valid for setRowFocusable with rowId and focusable', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowFocusable, ['row1', true]);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for setRowFocusable with missing rowId', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowFocusable, []);
      expect(result.valid).toBe(false);
    });

    it('should return invalid for setRowFocusable with missing focusable arg', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowFocusable, ['row1']);
      expect(result.valid).toBe(false);
      expect(result.message).toContain('focusable:boolean');
    });

    it('should return invalid for setRowFocusable with wrong focusable type', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowFocusable, ['row1', 'true']);
      expect(result.valid).toBe(false);
      expect(result.message).toContain('focusable');
    });

    it('should return valid for setRowFocusable with rowId and focusable false', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SetRowFocusable, ['row1', false]);
      expect(result.valid).toBe(true);
    });

    it('should return valid for selectTabItem with tabGroupName', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SelectTabItem, ['myTabGroup']);
      expect(result.valid).toBe(true);
    });

    it('should return invalid for selectTabItem with missing args', () => {
      const result = validateDataSourceCommand(DSLCommandNames.SelectTabItem, []);
      expect(result.valid).toBe(false);
    });

    it('should return valid for filterItems with rowId', () => {
      const result = validateDataSourceCommand(DSLCommandNames.FilterItems, ['targetRow']);
      expect(result.valid).toBe(true);
    });

    it('should return invalid with unknownVerb for unknown ds verb', () => {
      const result = validateDataSourceCommand('unknownDsVerb' as any, []);
      expect(result.valid).toBe(false);
      expect(result.unknownVerb).toBe(true);
    });
  });
});
