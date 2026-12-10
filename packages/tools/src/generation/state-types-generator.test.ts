import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { StateTypesCollector } from './state-types-generator';
import { ViewIR } from './struct-generator';

describe('StateTypesCollector', () => {
  let collector: StateTypesCollector;

  beforeEach(() => {
    collector = new StateTypesCollector();
  });

  describe('collectViewState', () => {
    it('collects state fields from a simple view', () => {
      const viewIR: ViewIR = {
        viewName: 'Button',
        className: 'ButtonView',
        isAggregate: false,
        importFileName: './Button',
        stateFields: [
          { name: 'text', type: 'string', sourceLocation: { line: 1, column: 1 } },
          { name: 'color', type: 'string', sourceLocation: { line: 2, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/Button.ts'
      };

      collector.collectViewState(viewIR);

      expect(collector.getViewCount()).toBe(1);
      // We can't directly access private fields, but we can test through generateReflectionFile
      // For now, we'll test the full flow
    });

    it('converts TypeScript types to JavaScript types', () => {
      const viewIR: ViewIR = {
        viewName: 'TestView',
        className: 'TestViewView',
        isAggregate: false,
        importFileName: './TestView',
        stateFields: [
          { name: 'text', type: 'string', sourceLocation: { line: 1, column: 1 } },
          { name: 'count', type: 'number', sourceLocation: { line: 2, column: 1 } },
          { name: 'enabled', type: 'boolean', sourceLocation: { line: 3, column: 1 } },
          { name: 'items', type: 'string[]', sourceLocation: { line: 4, column: 1 } },
          { name: 'data', type: 'Record<string, any>', sourceLocation: { line: 5, column: 1 } },
          { name: 'custom', type: 'MyCustomType', sourceLocation: { line: 6, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/TestView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      expect(content).toContain('"text": { dataType: "string"');
      expect(content).toContain('"count": { dataType: "number"');
      expect(content).toContain('"enabled": { dataType: "boolean"');
      expect(content).toContain('"items": { dataType: "array"');
      expect(content).toContain('"data": { dataType: "object"');
      expect(content).toContain('"custom": { dataType: "object"');
      expect(content).toContain('defaultValue:');

      // Verify ViewState entry is present
      expect(content).toContain('"ViewState"');

      // Verify $extends field is present for root state
      expect(content).toContain('"TestView"');
      const testViewMatch = content.match(/"TestView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(testViewMatch).toBeTruthy();
      if (testViewMatch) {
        expect(testViewMatch[1]).toContain('"$extends": "ViewState"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });

  describe('mergeParentStateFields', () => {
    it('merges parent state fields into child view', () => {
      const parentIR: ViewIR = {
        viewName: 'BaseButton',
        className: 'BaseButtonView',
        isAggregate: false,
        importFileName: './BaseButton',
        stateFields: [
          { name: 'color', type: 'string', sourceLocation: { line: 1, column: 1 } },
          { name: 'size', type: 'number', sourceLocation: { line: 2, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/BaseButton.ts'
      };

      const childIR: ViewIR = {
        viewName: 'IconButton',
        className: 'IconButtonView',
        isAggregate: false,
        importFileName: './IconButton',
        stateFields: [
          { name: 'icon', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        parent: {
          baseStateInterfaceName: 'BaseButtonState',
          baseStructClassName: 'BaseButtonViewStruct',
          structImportPath: './BaseButton',
          stateImportPath: './BaseButton-generated-struct',
          sourceFilePath: '/test/BaseButton.ts'
        },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/IconButton.ts'
      };

      collector.collectViewState(parentIR);
      collector.collectViewState(childIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-merge';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Child should have its own field
      expect(content).toContain('"IconButton"');
      expect(content).toContain('"icon": { dataType: "string"');

      // Child should also have parent fields
      expect(content).toContain('"color": { dataType: "string"');
      expect(content).toContain('"size": { dataType: "number"');

      // Verify $extends fields
      const baseButtonMatch = content.match(/"BaseButton":\s*\{([\s\S]+?)\n\s*\}/);
      expect(baseButtonMatch).toBeTruthy();
      if (baseButtonMatch) {
        expect(baseButtonMatch[1]).toContain('"$extends": "ViewState"');
      }

      const iconButtonMatch = content.match(/"IconButton":\s*\{([\s\S]+?)\n\s*\}/);
      expect(iconButtonMatch).toBeTruthy();
      if (iconButtonMatch) {
        expect(iconButtonMatch[1]).toContain('"$extends": "BaseButton"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('child fields override parent fields with the same name', () => {
      const parentIR: ViewIR = {
        viewName: 'BaseView',
        className: 'BaseViewView',
        isAggregate: false,
        importFileName: './BaseView',
        stateFields: [
          { name: 'color', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/BaseView.ts'
      };

      const childIR: ViewIR = {
        viewName: 'ColoredView',
        className: 'ColoredViewView',
        isAggregate: false,
        importFileName: './ColoredView',
        stateFields: [
          { name: 'color', type: 'number', sourceLocation: { line: 1, column: 1 } } // Different type
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        parent: {
          baseStateInterfaceName: 'BaseViewState',
          baseStructClassName: 'BaseViewViewStruct',
          structImportPath: './BaseView',
          stateImportPath: './BaseView-generated-struct',
          sourceFilePath: '/test/BaseView.ts'
        },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/ColoredView.ts'
      };

      collector.collectViewState(parentIR);
      collector.collectViewState(childIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-override';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Child's field should override parent's field
      const coloredViewMatch = content.match(/"ColoredView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(coloredViewMatch).toBeTruthy();
      if (coloredViewMatch) {
        const coloredViewContent = coloredViewMatch[1];
        // Should have child's type (number), not parent's type (string)
        expect(coloredViewContent).toContain('"color": { dataType: "number"');
        expect(coloredViewContent).not.toContain('"color": { dataType: "string"');
        // Verify $extends
        expect(coloredViewContent).toContain('"$extends": "BaseView"');
      }

      // Verify parent extends ViewState
      const baseViewMatch = content.match(/"BaseView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(baseViewMatch).toBeTruthy();
      if (baseViewMatch) {
        expect(baseViewMatch[1]).toContain('"$extends": "ViewState"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('handles multi-level inheritance (grandparent → parent → child)', () => {
      const grandparentIR: ViewIR = {
        viewName: 'BaseControl',
        className: 'BaseControlView',
        isAggregate: false,
        importFileName: './BaseControl',
        stateFields: [
          { name: 'id', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/BaseControl.ts'
      };

      const parentIR: ViewIR = {
        viewName: 'Button',
        className: 'ButtonView',
        isAggregate: false,
        importFileName: './Button',
        stateFields: [
          { name: 'text', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        parent: {
          baseStateInterfaceName: 'BaseControlState',
          baseStructClassName: 'BaseControlViewStruct',
          structImportPath: './BaseControl',
          stateImportPath: './BaseControl-generated-struct',
          sourceFilePath: '/test/BaseControl.ts'
        },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/Button.ts'
      };

      const childIR: ViewIR = {
        viewName: 'IconButton',
        className: 'IconButtonView',
        isAggregate: false,
        importFileName: './IconButton',
        stateFields: [
          { name: 'icon', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        parent: {
          baseStateInterfaceName: 'ButtonState',
          baseStructClassName: 'ButtonViewStruct',
          structImportPath: './Button',
          stateImportPath: './Button-generated-struct',
          sourceFilePath: '/test/Button.ts'
        },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/IconButton.ts'
      };

      collector.collectViewState(grandparentIR);
      collector.collectViewState(parentIR);
      collector.collectViewState(childIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-multilevel';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Child should have all fields from grandparent, parent, and itself
      // Use a more flexible regex that handles multiline content
      const iconButtonMatch = content.match(/"IconButton":\s*\{([\s\S]+?)\n\s*\}/);
      expect(iconButtonMatch).toBeTruthy();
      if (iconButtonMatch) {
        const iconButtonContent = iconButtonMatch[1];
        expect(iconButtonContent).toContain('"id": { dataType: "string"'); // From grandparent
        expect(iconButtonContent).toContain('"text": { dataType: "string"'); // From parent
        expect(iconButtonContent).toContain('"icon": { dataType: "string"'); // From child
        // Verify $extends chain
        expect(iconButtonContent).toContain('"$extends": "Button"');
      }

      // Verify inheritance chain
      const baseControlMatch = content.match(/"BaseControl":\s*\{([\s\S]+?)\n\s*\}/);
      expect(baseControlMatch).toBeTruthy();
      if (baseControlMatch) {
        expect(baseControlMatch[1]).toContain('"$extends": "ViewState"');
      }

      const buttonMatch = content.match(/"Button":\s*\{([\s\S]+?)\n\s*\}/);
      expect(buttonMatch).toBeTruthy();
      if (buttonMatch) {
        expect(buttonMatch[1]).toContain('"$extends": "BaseControl"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('parent fields override grandparent fields in multi-level inheritance', () => {
      const grandparentIR: ViewIR = {
        viewName: 'Grandparent',
        className: 'GrandparentView',
        isAggregate: false,
        importFileName: './Grandparent',
        stateFields: [
          { name: 'value', type: 'string', sourceLocation: { line: 1, column: 1 } } // Grandparent has string
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/Grandparent.ts'
      };

      const parentIR: ViewIR = {
        viewName: 'Parent',
        className: 'ParentView',
        isAggregate: false,
        importFileName: './Parent',
        stateFields: [
          { name: 'value', type: 'number', sourceLocation: { line: 1, column: 1 } } // Parent overrides with number
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        parent: {
          baseStateInterfaceName: 'GrandparentState',
          baseStructClassName: 'GrandparentViewStruct',
          structImportPath: './Grandparent',
          stateImportPath: './Grandparent-generated-struct',
          sourceFilePath: '/test/Grandparent.ts'
        },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/Parent.ts'
      };

      const childIR: ViewIR = {
        viewName: 'Child',
        className: 'ChildView',
        isAggregate: false,
        importFileName: './Child',
        stateFields: [
          { name: 'extra', type: 'boolean', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        parent: {
          baseStateInterfaceName: 'ParentState',
          baseStructClassName: 'ParentViewStruct',
          structImportPath: './Parent',
          stateImportPath: './Parent-generated-struct',
          sourceFilePath: '/test/Parent.ts'
        },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/Child.ts'
      };

      collector.collectViewState(grandparentIR);
      collector.collectViewState(parentIR);
      collector.collectViewState(childIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-override-multilevel';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Parent should have its own type (number), not grandparent's type (string)
      const parentMatch = content.match(/"Parent":\s*\{([\s\S]+?)\n\s*\}/);
      expect(parentMatch).toBeTruthy();
      if (parentMatch) {
        const parentContent = parentMatch[1];
        // Parent should override grandparent's field type
        expect(parentContent).toContain('"value": { dataType: "number"'); // Parent's type
        expect(parentContent).not.toContain('"value": { dataType: "string"'); // Not grandparent's type
        expect(parentContent).toContain('"$extends": "Grandparent"');
      }

      // Child should inherit parent's type (number), not grandparent's type (string)
      const childMatch = content.match(/"Child":\s*\{([\s\S]+?)\n\s*\}/);
      expect(childMatch).toBeTruthy();
      if (childMatch) {
        const childContent = childMatch[1];
        // Child should inherit parent's overridden type
        expect(childContent).toContain('"value": { dataType: "number"'); // Parent's type (inherited)
        expect(childContent).not.toContain('"value": { dataType: "string"'); // Not grandparent's type
        expect(childContent).toContain('"extra": { dataType: "boolean"'); // Child's own field
        expect(childContent).toContain('"$extends": "Parent"');
      }

      // Verify grandparent extends ViewState
      const grandparentMatch = content.match(/"Grandparent":\s*\{([\s\S]+?)\n\s*\}/);
      expect(grandparentMatch).toBeTruthy();
      if (grandparentMatch) {
        expect(grandparentMatch[1]).toContain('"$extends": "ViewState"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('handles views with no parent', () => {
      const viewIR: ViewIR = {
        viewName: 'StandaloneView',
        className: 'StandaloneViewView',
        isAggregate: false,
        importFileName: './StandaloneView',
        stateFields: [
          { name: 'value', type: 'number', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/StandaloneView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-standalone';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      expect(content).toContain('"StandaloneView"');
      expect(content).toContain('"value": { dataType: "number"');

      // Verify root state extends ViewState
      const standaloneMatch = content.match(/"StandaloneView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(standaloneMatch).toBeTruthy();
      if (standaloneMatch) {
        expect(standaloneMatch[1]).toContain('"$extends": "ViewState"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('handles views with no state fields', () => {
      const viewIR: ViewIR = {
        viewName: 'EmptyView',
        className: 'EmptyViewView',
        isAggregate: false,
        importFileName: './EmptyView',
        stateFields: [],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/EmptyView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-empty';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      expect(content).toContain('"EmptyView"');

      // Verify empty view still has $extends
      const emptyViewMatch = content.match(/"EmptyView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(emptyViewMatch).toBeTruthy();
      if (emptyViewMatch) {
        expect(emptyViewMatch[1]).toContain('"$extends": "ViewState"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });

  describe('generateReflectionFile', () => {
    it('generates correct TypeScript file format', () => {
      const viewIR: ViewIR = {
        viewName: 'TestView',
        className: 'TestViewView',
        isAggregate: false,
        importFileName: './TestView',
        stateFields: [
          { name: 'name', type: 'string', sourceLocation: { line: 1, column: 1 } },
          { name: 'age', type: 'number', sourceLocation: { line: 2, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/TestView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-format';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Check file structure
      expect(content).toContain('// This file is auto-generated. Do not edit manually.');
      expect(content).toContain('export const stateTypes: Record<string, Record<string, { dataType: string; defaultValue: any } | string>>');
      expect(content).toContain('"TestView"');
      expect(content).toContain('"name": { dataType: "string"');
      expect(content).toContain('"age": { dataType: "number"');
      // Verify ViewState is present
      expect(content).toContain('"ViewState"');
      // Verify $extends is present
      const testViewMatch = content.match(/"TestView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(testViewMatch).toBeTruthy();
      if (testViewMatch) {
        expect(testViewMatch[1]).toContain('"$extends": "ViewState"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('sorts view names and field names for consistent output', () => {
      const view1: ViewIR = {
        viewName: 'ZebraView',
        className: 'ZebraViewView',
        isAggregate: false,
        importFileName: './ZebraView',
        stateFields: [
          { name: 'zebra', type: 'string', sourceLocation: { line: 1, column: 1 } },
          { name: 'alpha', type: 'string', sourceLocation: { line: 2, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/ZebraView.ts'
      };

      const view2: ViewIR = {
        viewName: 'AlphaView',
        className: 'AlphaViewView',
        isAggregate: false,
        importFileName: './AlphaView',
        stateFields: [
          { name: 'beta', type: 'string', sourceLocation: { line: 1, column: 1 } },
          { name: 'alpha', type: 'string', sourceLocation: { line: 2, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/AlphaView.ts'
      };

      collector.collectViewState(view1);
      collector.collectViewState(view2);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-sort';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Views should be sorted alphabetically
      const alphaIndex = content.indexOf('"AlphaView"');
      const zebraIndex = content.indexOf('"ZebraView"');
      expect(alphaIndex).toBeLessThan(zebraIndex);

      // Fields within each view should be sorted alphabetically
      const alphaViewMatch = content.match(/"AlphaView":\s*\{([\s\S]+?)\n\s*\}/);
      expect(alphaViewMatch).toBeTruthy();
      if (alphaViewMatch) {
        const alphaViewContent = alphaViewMatch[1];
        const alphaFieldIndex = alphaViewContent.indexOf('"alpha":');
        const betaFieldIndex = alphaViewContent.indexOf('"beta":');
        expect(alphaFieldIndex).not.toBe(-1);
        expect(betaFieldIndex).not.toBe(-1);
        expect(alphaFieldIndex).toBeLessThan(betaFieldIndex);
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('includes ViewState entry with all required fields', () => {
      const viewIR: ViewIR = {
        viewName: 'TestView',
        className: 'TestViewView',
        isAggregate: false,
        importFileName: './TestView',
        stateFields: [
          { name: 'text', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/TestView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-viewstate';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Verify ViewState entry exists
      expect(content).toContain('"ViewState"');

      // Verify ViewState has expected fields
      const viewStateMatch = content.match(/"ViewState":\s*\{([\s\S]+?)\n\s*\}/);
      expect(viewStateMatch).toBeTruthy();
      if (viewStateMatch) {
        const viewStateContent = viewStateMatch[1];
        // Check for some key ViewState fields
        expect(viewStateContent).toContain('"nextFocusMap"');
        expect(viewStateContent).toContain('"canReceiveFocus"');
        expect(viewStateContent).toContain('"id"');
        expect(viewStateContent).toContain('"opacity"');
        expect(viewStateContent).toContain('"width"');
        expect(viewStateContent).toContain('"height"');
        expect(viewStateContent).toContain('"visible"');
        expect(viewStateContent).toContain('"focusId"');
        expect(viewStateContent).toContain('"isInitialFocus"');
        expect(viewStateContent).toContain('"audioGuideItem"');
        expect(viewStateContent).toContain('"audioGuideHint"');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('ViewState fields have sensible default values', () => {
      const viewIR: ViewIR = {
        viewName: 'TestView',
        className: 'TestViewView',
        isAggregate: false,
        importFileName: './TestView',
        stateFields: [
          { name: 'text', type: 'string', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/TestView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-defaults-viewstate';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Verify ViewState entry exists
      const viewStateMatch = content.match(/"ViewState":\s*\{([\s\S]+?)\n\s*\}/);
      expect(viewStateMatch).toBeTruthy();
      if (viewStateMatch) {
        const viewStateContent = viewStateMatch[1];

        // Boolean fields - most default to false, except includeInLayout and visible
        expect(viewStateContent).toContain('"canReceiveFocus": { dataType: "boolean", defaultValue: false }');
        expect(viewStateContent).toContain('"isInitialFocus": { dataType: "boolean", defaultValue: false }');
        expect(viewStateContent).toContain('"isSkeleton": { dataType: "boolean", defaultValue: false }');
        expect(viewStateContent).toContain('"skeletonShimmer": { dataType: "boolean", defaultValue: false }');
        expect(viewStateContent).toContain('"includeInLayout": { dataType: "boolean", defaultValue: true }');
        expect(viewStateContent).toContain('"visible": { dataType: "boolean", defaultValue: true }');

        // Number fields with specific defaults
        expect(viewStateContent).toContain('"opacity": { dataType: "number", defaultValue: 1 }');
        expect(viewStateContent).toContain('"rotation": { dataType: "number", defaultValue: 0 }');
        expect(viewStateContent).toContain('"scrollablePositionX": { dataType: "number", defaultValue: 0 }');
        expect(viewStateContent).toContain('"scrollablePositionY": { dataType: "number", defaultValue: 0 }');

        // Number fields that default to undefined (optional dimensions)
        expect(viewStateContent).toContain('"width": { dataType: "number", defaultValue: undefined }');
        expect(viewStateContent).toContain('"height": { dataType: "number", defaultValue: undefined }');

        // Array fields
        expect(viewStateContent).toContain('"translation": { dataType: "array", defaultValue: [0,0] }');
        expect(viewStateContent).toContain('"skeletonViews": { dataType: "array", defaultValue: [] }');

        // String and object fields default to undefined
        expect(viewStateContent).toContain('"id": { dataType: "string", defaultValue: undefined }');
        expect(viewStateContent).toContain('"focusId": { dataType: "string", defaultValue: undefined }');
        expect(viewStateContent).toContain('"maskSettingsKey": { dataType: "string", defaultValue: undefined }');
        expect(viewStateContent).toContain('"styleKey": { dataType: "string", defaultValue: undefined }');
        expect(viewStateContent).toContain('"audioGuideHint": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"nextFocusMap": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"clippingRect": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"scale": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"scaleRotateCenter": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"viewStatus": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"style": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"customData": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"staticType": { dataType: "object", defaultValue: undefined }');
        expect(viewStateContent).toContain('"audioGuideItem": { dataType: "object", defaultValue: undefined }');
      }

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });

  describe('type conversion edge cases', () => {
    it('handles union types', () => {
      const viewIR: ViewIR = {
        viewName: 'UnionView',
        className: 'UnionViewView',
        isAggregate: false,
        importFileName: './UnionView',
        stateFields: [
          { name: 'value', type: 'string | number', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/UnionView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-union';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Union types should be converted to "object"
      expect(content).toContain('"value": { dataType: "object"');

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('handles Array<T> syntax', () => {
      const viewIR: ViewIR = {
        viewName: 'ArrayView',
        className: 'ArrayViewView',
        isAggregate: false,
        importFileName: './ArrayView',
        stateFields: [
          { name: 'items', type: 'Array<string>', sourceLocation: { line: 1, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/ArrayView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-array';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      expect(content).toContain('"items": { dataType: "array"');

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('extracts and serializes default values correctly', () => {
      const viewIR: ViewIR = {
        viewName: 'DefaultValueView',
        className: 'DefaultValueViewView',
        isAggregate: false,
        importFileName: './DefaultValueView',
        stateFields: [
          { name: 'text', type: 'string', defaultValue: 'hello', sourceLocation: { line: 1, column: 1 } },
          { name: 'count', type: 'number', defaultValue: 42, sourceLocation: { line: 2, column: 1 } },
          { name: 'enabled', type: 'boolean', defaultValue: true, sourceLocation: { line: 3, column: 1 } },
          { name: 'disabled', type: 'boolean', defaultValue: false, sourceLocation: { line: 4, column: 1 } },
          { name: 'nullValue', type: 'any', defaultValue: null, sourceLocation: { line: 5, column: 1 } },
          { name: 'undefinedValue', type: 'any', defaultValue: undefined, sourceLocation: { line: 6, column: 1 } },
          { name: 'emptyArray', type: 'any[]', defaultValue: [], sourceLocation: { line: 7, column: 1 } },
          { name: 'emptyObject', type: 'object', defaultValue: {}, sourceLocation: { line: 8, column: 1 } },
          { name: 'noDefault', type: 'string', sourceLocation: { line: 9, column: 1 } }
        ],
        classDeclarationLocation: { line: 1, column: 1 },
        usedImports: new Map(),
        exportedTypes: new Set(),
        typeParams: [],
        sourceAbsPath: '/test/DefaultValueView.ts'
      };

      collector.collectViewState(viewIR);
      collector.mergeParentStateFields();

      const tempDir = '/tmp/test-state-types-defaults';
      collector.generateReflectionFile(tempDir);

      const content = fs.readFileSync(path.join(tempDir, 'reflection', 'state-types.ts'), 'utf-8');

      // Check default values are serialized correctly
      expect(content).toContain('defaultValue: "hello"'); // String
      expect(content).toContain('defaultValue: 42'); // Number
      expect(content).toContain('defaultValue: true'); // Boolean true
      expect(content).toContain('defaultValue: false'); // Boolean false
      expect(content).toContain('defaultValue: null'); // Null
      expect(content).toContain('defaultValue: undefined'); // Undefined
      expect(content).toContain('defaultValue: []'); // Empty array
      expect(content).toContain('defaultValue: {}'); // Empty object
      expect(content).toContain('defaultValue: undefined'); // No default value

      // Cleanup
      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });
});

