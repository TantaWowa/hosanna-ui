import { describe, it, expect } from 'vitest';
import * as ts from 'typescript';
import { collectImports, ImportOrigin, renderImports, ImportInfo } from './import-utils';

const root = '/virtual/src';

describe('import-utils.collectImports', () => {
  it('collects type aliases defined in the source file with correct origin and path', () => {
    const fileName = `${root}/views/NavController.ts`;
    const src = `
      import { state, view } from '../../lib/decorators';
      import { IHosannaView, INavController, ViewState, ViewStruct } from '../lib/view-api';
      import { AggregateViewTransition } from './AggregateViewTransition';
      import { BaseAggregateViewView } from './BaseAggregateView';
      import { IAggregateView } from './IAggregateView';

      export type onLastViewRemovedHandler = (view: IHosannaView<ViewState>) => void;

      @view("NavController")
      export class NavControllerView extends BaseAggregateViewView<NavControllerState> implements IAggregateView, INavController {
        @state onLastViewRemoved: onLastViewRemovedHandler = () => { };
      }
    `;

    const sourceFile = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true);
    const imports = collectImports(sourceFile, root);

    // onLastViewRemovedHandler should be in the imports map
    expect(imports.has('onLastViewRemovedHandler')).toBe(true);

    const handlerImport = imports.get('onLastViewRemovedHandler')!;
    expect(handlerImport.typeName).toBe('onLastViewRemovedHandler');
    expect(handlerImport.origin).toBe(ImportOrigin.Source);
    // The path should be the absolute path of the source file
    expect(handlerImport.path).toBe(fileName);

    // BaseAggregateViewView should be in the imports map
    expect(imports.has('BaseAggregateViewView')).toBe(true);

    const baseViewImport = imports.get('BaseAggregateViewView')!;
    expect(baseViewImport.typeName).toBe('BaseAggregateViewView');
    expect(baseViewImport.path).toBe('./BaseAggregateView');
    expect(baseViewImport.origin).toBe(ImportOrigin.Source);
  });

  it('collects imported types from external modules correctly', () => {
    const fileName = `${root}/views/Button.ts`;
    const src = `
      import { ISGNGroup } from '../../../hosanna-bridge-targets/common/sg-api';
      import { ViewState } from '../lib/view-api';

      export interface ButtonState extends ViewState {
        text: string;
      }

      @view("Button")
      export class ButtonView {
        @state text: string = '';
        @state sgGroup: ISGNGroup;
      }
    `;

    const sourceFile = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true);
    const imports = collectImports(sourceFile, root);

    // ISGNGroup should be in the imports map with the correct path
    expect(imports.has('ISGNGroup')).toBe(true);

    const isgnGroupImport = imports.get('ISGNGroup')!;
    expect(isgnGroupImport.typeName).toBe('ISGNGroup');
    expect(isgnGroupImport.path).toBe('../../../hosanna-bridge-targets/common/sg-api');
    expect(isgnGroupImport.origin).toBe(ImportOrigin.Source);
  });

  it('collects imported types with correct origin', () => {
    const fileName = `${root}/views/TestView.ts`;
    const src = `
      import { state, view } from '../lib/decorators';
      import { BaseView } from '../views/lib/BaseView';
      import { CustomType } from './types';
      import { GeneratedType } from './TestView-generated-struct';

      export type LocalType = string;

      @view("TestView")
      export class TestViewView extends BaseView {
        @state customField: CustomType;
        @state generatedField: GeneratedType;
        @state localField: LocalType;
      }
    `;

    const sourceFile = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true);
    const imports = collectImports(sourceFile, root);

    // CustomType should be imported from source (./types doesn't contain -generated-)
    expect(imports.has('CustomType')).toBe(true);
    const customImport = imports.get('CustomType')!;
    expect(customImport.origin).toBe(ImportOrigin.Source);
    expect(customImport.path).toBe('./types');

    // GeneratedType should be imported from generated file
    expect(imports.has('GeneratedType')).toBe(true);
    const generatedImport = imports.get('GeneratedType')!;
    expect(generatedImport.origin).toBe(ImportOrigin.Generated);
    expect(generatedImport.path).toBe('./TestView-generated-struct');

    // LocalType should be from source
    expect(imports.has('LocalType')).toBe(true);
    const localImport = imports.get('LocalType')!;
    expect(localImport.origin).toBe(ImportOrigin.Source);
    expect(localImport.path).toBe(fileName);
  });

  it('handles types defined in source file correctly in subdirectory structure', () => {
    // Simulate the user's NavController example with proper subdirectory structure
    const fileName = `${root}/hosanna-ui/views/aggregate-views/NavController.ts`;
    const src = `
      // eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
      import { NavControllerViewStruct, NavController, NavControllerState } from '@hs-generated/hosanna-ui/views/aggregate-views/NavController-generated-struct';
      export { NavControllerViewStruct, NavController };
      import { state, view } from '../../lib/decorators';
      import { IHosannaView, INavController, ViewState, ViewStruct } from '../lib/view-api';
      import { AggregateViewTransition } from './AggregateViewTransition';
      import { BaseAggregateViewView } from './BaseAggregateView';
      import { IAggregateView } from './IAggregateView';

      export type onLastViewRemovedHandler = (view: IHosannaView<ViewState>) => void;

      @view("NavController")
      export class NavControllerView extends BaseAggregateViewView<NavControllerState> implements IAggregateView, INavController {
        @state onLastViewRemoved: onLastViewRemovedHandler = () => { };
      }
    `;

    const sourceFile = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true);
    const imports = collectImports(sourceFile, root);

    // onLastViewRemovedHandler should be in the imports map with source origin
    expect(imports.has('onLastViewRemovedHandler')).toBe(true);
    const handlerImport = imports.get('onLastViewRemovedHandler')!;
    expect(handlerImport.typeName).toBe('onLastViewRemovedHandler');
    expect(handlerImport.origin).toBe(ImportOrigin.Source);
    // The path should be the absolute path of the source file
    expect(handlerImport.path).toBe(fileName);
  });
});

describe('import-utils.renderImports', () => {
  it('renders imports for types defined in source files correctly', () => {
    const rootProjectPath = '/virtual/src';
    const sourceAbsPath = '/virtual/src/hosanna-ui/views/aggregate-views/NavController.ts';

    // Simulate the usedImports map that would be created for the NavController example
    const usedImports = new Map<string, ImportInfo>([
      ['onLastViewRemovedHandler', {
        typeName: 'onLastViewRemovedHandler',
        path: './NavController',
        origin: ImportOrigin.Source
      }],
      ['ViewState', {
        typeName: 'ViewState',
        path: '@hs-src/hosanna-ui/views/lib/view-api',
        origin: ImportOrigin.Source
      }]
    ]);

    const exportedTypes = new Set<string>();

    const importLines = renderImports(usedImports, rootProjectPath, sourceAbsPath, exportedTypes);

    // Should generate the correct import for onLastViewRemovedHandler
    // Since it's defined in the same file, it should use a relative import
    expect(importLines).toContain("import { onLastViewRemovedHandler } from './NavController';");
    expect(importLines).toContain("import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';");

    // Should NOT generate imports from @hs-generated
    const generatedImports = importLines.filter(line => line.includes('@hs-generated'));
    expect(generatedImports.length).toBe(0);
  });

  it('renders imports for types from generated files correctly', () => {
    const rootProjectPath = '/virtual/src';
    const sourceAbsPath = '/virtual/src/hosanna-ui/views/aggregate-views/NavController.ts';

    // Simulate imports that should come from generated files
    const usedImports = new Map<string, ImportInfo>([
      ['SomeGeneratedType', {
        typeName: 'SomeGeneratedType',
        path: './NavController-generated-struct',
        origin: ImportOrigin.Generated
      }]
    ]);

    const exportedTypes = new Set<string>();
    const importLines = renderImports(usedImports, rootProjectPath, sourceAbsPath, exportedTypes);

    // Should generate the correct import for generated types
    expect(importLines).toContain("import { SomeGeneratedType } from '@hs-generated/hosanna-ui/views/aggregate-views/NavController-generated-struct';");
  });

  it('renders @hs-src imports for inheritance types in generated files', () => {
    const rootProjectPath = '/virtual/src';
    const sourceAbsPath = '/virtual/src/src-generated/runtime/client1/launchVideo/LaunchVideoScreen-generated-struct.ts';

    // Simulate imports from inheritance - relative import from source file
    const usedImports = new Map<string, ImportInfo>([
      ['Client1ViewDismissEvent', {
        typeName: 'Client1ViewDismissEvent',
        path: '../lib/view/Client1View',
        origin: ImportOrigin.Source
      }]
    ]);

    const exportedTypes = new Set<string>();
    const importLines = renderImports(usedImports, rootProjectPath, sourceAbsPath, exportedTypes);

    // Should import using @hs-src alias for inheritance types in generated files
    expect(importLines).toContain("import { Client1ViewDismissEvent } from '@hs-src/client1/lib/view/Client1View';");
  });

  it('converts absolute paths to relative paths for generated types imported from generated struct files', () => {
    const rootProjectPath = '/virtual/src';
    // Source file is a generated struct file importing from another generated struct file
    const sourceAbsPath = '/virtual/src/src-generated/runtime/views/OtherView-generated-struct.ts';

    // Simulate importing a generated type (e.g., MyViewState) from another generated struct file
    // This happens when a type is locally defined in MyView-generated-struct.ts and imported elsewhere
    // importInfo.path is absolute (as set by collectImports for locally-defined types)
    // importInfo.origin is Source (because it's locally defined in the source file)
    const usedImports = new Map<string, ImportInfo>([
      ['MyViewState', {
        typeName: 'MyViewState',
        path: '/virtual/src/src-generated/runtime/views/MyView-generated-struct.ts', // Absolute path
        origin: ImportOrigin.Source
      }]
    ]);

    const exportedTypes = new Set<string>();
    const importLines = renderImports(usedImports, rootProjectPath, sourceAbsPath, exportedTypes);

    // Should convert absolute path to relative path
    // The import should NOT contain an absolute path
    expect(importLines.length).toBeGreaterThan(0);
    const myViewStateImport = importLines.find(line => line.includes('MyViewState'));
    expect(myViewStateImport).toBeDefined();
    expect(myViewStateImport).not.toContain('/virtual/src');
    // Should be a relative import like './MyView-generated-struct' or '../views/MyView-generated-struct'
    expect(myViewStateImport).toMatch(/^import \{ MyViewState \} from '\.\/.*MyView-generated-struct';$/);
  });
});
