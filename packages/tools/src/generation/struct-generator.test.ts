import { describe, it, expect } from 'vitest';
import { generateStructForSource, generateStructForFile, GenerationMode } from './struct-generator';

const root = '/virtual/src';

describe('struct-generator.generateStructForSource', () => {
  it('generates struct and state interface for a simple view with one state field', () => {
    const fileName = `${root}/views/Rectangle.ts`;
    const src = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      @view('Rectangle')
      export class RectangleView<T extends RectangleState = RectangleState> extends BaseView<T> {
        @state color = '#000000';
      }
    `;

    const output = generateStructForSource(src, fileName, root);
    expect(output).toBeTruthy();
    const text = output as string;
    expect(text).toContain("export class RectangleViewStruct<T extends RectangleState = RectangleState> extends _RectangleViewStruct<T>");
    expect(text).toContain("class _RectangleViewStruct<T extends RectangleState = RectangleState> extends ViewStruct<RectangleState>");
    expect(text).toContain("color(color: string)");
    expect(text).toContain("export interface RectangleState extends ViewState");
    expect(text).toContain("export function Rectangle<T extends RectangleState = RectangleState>(");
  });

  it('always imports ViewStruct and ViewState in runtime files', () => {
    const fileName = `${root}/views/SimpleView.ts`;
    const src = `
      import { view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';

      @view('SimpleView')
      export class SimpleViewView extends BaseView {
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should import ViewStruct and ViewState (may be in a combined import)
    expect(text).toContain("ViewStruct");
    expect(text).toContain("ViewState");
    // Should import from the view-api path (either relative or aliased depending on locator config)
    expect(text).toContain("hosanna-ui/views/lib/view-api");
    // Should not have incorrect paths with extra segments
    expect(text).not.toContain("hosanna-list/src/hosanna-ui/views/lib/view-api");
    expect(text).not.toContain("src/hosanna-ui/views/lib/view-api");
  });

  it('uses correct instance pool casting in createHosannaView method', () => {
    const fileName = `${root}/views/TestView.ts`;
    const src = `
      import { view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';

      @view('TestView')
      export class TestViewView extends BaseView {
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should cast to IReusable as the user specified
    expect(text).toContain("TestViewView as unknown as new() => IReusable");
    expect(text).toContain("get('TestViewView'");
  });

  it('imports types used in generic type parameter constraints', () => {
    const fileName = `${root}/views/GenericView.ts`;
    const src = `
      import { view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      export interface ISGNGroup {
        id: string;
      }

      @view('GenericView')
      export class GenericViewView<T extends ViewState = ViewState, R extends ISGNGroup = ISGNGroup> extends BaseView<T> {
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should import ISGNGroup since it's used in generic constraint
    expect(text).toContain("import { ISGNGroup }");
    // Should have the correct generic signature (preserving the original constraints)
    expect(text).toMatch(/export class _GenericViewViewStruct<T extends ViewState = ViewState, R extends ISGNGroup = ISGNGroup>/);
    expect(text).toMatch(/export class GenericViewViewStruct<T extends ViewState = ViewState, R extends ISGNGroup = ISGNGroup>/);
  });

  it('imports both types from intersection types in state fields', () => {
    const fileName = `${root}/views/IntersectionView.ts`;
    const src = `
      import { view, state } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';
      import type { IIdentifiable } from '../types/identifiable';
      import type { JsonData } from '../types/json';

      @view('IntersectionView')
      export class IntersectionViewView extends BaseView {
        @state rawItem?: IIdentifiable & JsonData;
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should import both IIdentifiable and JsonData since they're used in the intersection type
    expect(text).toContain("import { IIdentifiable }");
    expect(text).toContain("import { JsonData }");
    // Should preserve the intersection type in the generated state interface
    expect(text).toMatch(/rawItem\?:\s*IIdentifiable\s*&\s*JsonData/);
    // Should preserve the intersection type in the struct method signature
    expect(text).toMatch(/rawItem\(rawItem:\s*IIdentifiable\s*&\s*JsonData\)/);
  });

  it('does not import the current view state interface since it is defined in the generated file', () => {
    const fileName = `${root}/views/SelfReferencingView.ts`;
    const src = `
      import { view, state } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      @view('SelfReferencingView')
      export class SelfReferencingViewView extends BaseView<SelfReferencingViewState> {
        @state selfRef: string = 'test';
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should NOT import SelfReferencingViewState since it's defined in this file
    expect(text).not.toContain("import { SelfReferencingViewState }");
    // Should still define the interface
    expect(text).toContain("export interface SelfReferencingViewState extends ViewState");
  });

  it('imports type aliases defined in the source file from the correct location', () => {
    const fileName = `${root}/views/TypeAliasView.ts`;
    const src = `
      import { view, state } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      export type CustomHandler = (value: string) => void;

      @view('TypeAliasView')
      export class TypeAliasViewView extends BaseView<TypeAliasViewState> {
        @state handler?: CustomHandler;
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should import CustomHandler from the source file location
    expect(text).toContain("import { CustomHandler } from './TypeAliasView'");
    // Should not import from generated file location
    expect(text).not.toContain("@hs-generated");
    // Should still define the state interface that uses the type alias
    expect(text).toContain("export interface TypeAliasViewState extends ViewState");
    expect(text).toContain("handler?: CustomHandler");
  });

  it('generates correct generic type arguments in aggregate view factory functions', () => {
    const fileName = `${root}/views/AggregateView.ts`;
    const src = `
      import { aggregateView } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      export interface ISGNGroup {
        id: string;
      }

      @aggregateView('AggregateView')
      export class AggregateViewView<T extends ViewState = ViewState, R extends ISGNGroup = ISGNGroup> extends BaseView<T> {
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;
    // Should have correct generic type arguments in the factory function, not full declarations
    expect(text).toContain("get<AggregateViewViewStruct<T, R>>");
    expect(text).toContain("new() => IReusable");
    // Should not have full type parameter declarations in the get<> generic arguments
    const getCallMatch = text.match(/get<([^>]+)>/);
    expect(getCallMatch).toBeTruthy();
    const getCallGenericArgs = getCallMatch![1];
    expect(getCallGenericArgs).not.toContain("extends");
    expect(getCallGenericArgs).not.toContain("=");
  });

  it('generates aggregate view factory with children signature when @aggregateView is used', () => {
    const fileName = `${root}/views/Container.ts`;
    const src = `
      import { aggregateView } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      @aggregateView('Container')
      export class ContainerView<T extends ContainerState = ContainerState> extends BaseView<T> {
      }
    `;

    const output = generateStructForSource(src, fileName, root);
    expect(output).toBeTruthy();
    const text = output as string;
    expect(text).toContain("export function Container<T extends ContainerState = ContainerState>(children: ViewStruct<ViewState>[])");
    expect(text).toContain("export interface ContainerState extends ViewState");
  });

  it('does not import generic parameter T, but does import generic arg base type and propagates generics', () => {
    const fileName = `${root}/views/MultiStateControl.ts`;
    const src = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct, ViewEventHandler } from '../hosanna-ui/views/lib/view-api';
      import { MultiStateControlEvent } from './events';

      @view('MultiStateControl')
      export class MultiStateControlView<T> extends BaseView<MultiStateControlState<T>> {
        @state onChange?: ViewEventHandler<MultiStateControlEvent<T>>;
      }
    `;

    const output = generateStructForSource(src, fileName, root);
    expect(output).toBeTruthy();
    const text = output as string;

    // Should import the base type used inside the generic argument
    expect(text).toContain("import { MultiStateControlEvent } from './events';");

    // Must not try to import the generic parameter symbol itself
    expect(text).not.toMatch(/import\s*\{[^}]*\bT\b[^}]*\}\s*from/);

    // Sanity check: the generated method should still reference the generic form
    expect(text).toContain('ViewEventHandler<MultiStateControlEvent<T>>');

    // State interface becomes generic (with default for T)
    expect(text).toContain('export interface MultiStateControlState<T = any> extends ViewState');

    // _Struct and exported struct mirror generics and use generic state
    expect(text).toContain('export class _MultiStateControlViewStruct<T> extends ViewStruct<MultiStateControlState<T>>');
    expect(text).toContain('export class MultiStateControlViewStruct<T> extends _MultiStateControlViewStruct<T>');

    // Factory mirrors generics
    expect(text).toContain('export function MultiStateControl<T>(state?: MultiStateControlState<T>): MultiStateControlViewStruct<T>');

    // Only one const view assignment inside createHosannaView
    const viewAssigns = text.match(/const view\s*=\s*AppUtils\.resolve/g) || [];
    expect(viewAssigns.length).toBe(1);
  });

  it('extends parent _Struct with proper generic state argument when inheriting', () => {
    const fileName = `${root}/views/AccountFlowIdentityScreen.ts`;
    const srcBase = `
      import { view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      @view('BaseAccountFlowScreen')
      export class BaseAccountFlowScreenView<T extends BaseAccountFlowScreenState = BaseAccountFlowScreenState> extends BaseView<T> {}
      export interface BaseAccountFlowScreenState extends ViewState {}
    `;

    const srcChild = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseAccountFlowScreenView } from './AccountFlowIdentityScreen';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      export enum AccountFlowIdentityType { Code = 'code', Password = 'password' }

      @view('AccountFlowIdentityScreen')
      export class AccountFlowIdentityScreenView extends BaseAccountFlowScreenView<AccountFlowIdentityScreenState> {
        @state screenType: AccountFlowIdentityType = AccountFlowIdentityType.Code;
      }
      export interface AccountFlowIdentityScreenState extends ViewState { screenType?: AccountFlowIdentityType }
    `;

    const outBase = generateStructForSource(srcBase, `${root}/views/AccountFlowIdentityScreen.ts`, root)!;
    expect(outBase).toBeTruthy();

    const outChild = generateStructForSource(srcChild, fileName, root, (p) => {
      if (p.endsWith('AccountFlowIdentityScreen.ts')) return srcBase;
      return undefined;
    }, (p) => p.endsWith('AccountFlowIdentityScreen.ts'))!;

    expect(outChild).toBeTruthy();
    const text = outChild as string;
    expect(text).toMatch(/class _AccountFlowIdentityScreenViewStruct\s*extends\s*_BaseAccountFlowScreenViewStruct<\s*AccountFlowIdentityScreenState\s*>/);
    // Ensure builder writes into child state fields
    expect(text).toContain('this.state.screenType = screenType');
    // Factory returns correctly typed struct and uses typed ctor cast
    expect(text).toContain('export function AccountFlowIdentityScreen(state?: AccountFlowIdentityScreenState): AccountFlowIdentityScreenViewStruct');
    // Ensure the get() factory cast is to IReusable
    expect(text).toMatch(/get<AccountFlowIdentityScreenViewStruct>\("AccountFlowIdentityScreenViewStruct",\s*AccountFlowIdentityScreenViewStruct\s+as unknown as new\(\) =>\s*IReusable\)/);
  });

  it('imports symbols used in generic parameter defaults/constraints (e.g., ISGNGroup) and keeps them in struct generics', () => {
    const fileName = `${root}/views/Button.ts`;
    const src = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct, ViewEvent, ViewEventHandler } from '../hosanna-ui/views/lib/view-api';
      import { ISGNGroup } from '../hosanna-bridge-targets/common/sg-api';

      export interface ButtonEvent extends ViewEvent<ButtonView<any, any>> {}

      @view('Button')
      export class ButtonView<T extends ButtonState = ButtonState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
        @state text: string = '';
      }
      export interface ButtonState extends ViewState { text?: string }
    `;

    const output = generateStructForSource(src, fileName, root);
    expect(output).toBeTruthy();
    const text = output as string;

    // ISGNGroup is imported
    expect(text).toMatch(/import\s*\{\s*ISGNGroup\s*\}\s*from\s*'\.\.[^']*\/sg-api';/);

    // Struct preserves both T and R generics from the view (with constraints/defaults)
    expect(text).toMatch(/export class _ButtonViewStruct<\s*T extends ButtonState = ButtonState,\s*R extends ISGNGroup = ISGNGroup\s*>/);
    expect(text).toContain('extends ViewStruct<ButtonState>');
  });

  it('does not import its own generated State interface to avoid import/local conflicts', () => {
    const fileName = `${root}/views/BaseAccountFlowScreen.ts`;
    const src = `
      import { view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      @view('BaseAccountFlowScreen')
      export class BaseAccountFlowScreenView<T extends BaseAccountFlowScreenState = BaseAccountFlowScreenState> extends BaseView<T> {}
      export interface BaseAccountFlowScreenState extends ViewState {}
    `;

    const output = generateStructForSource(src, fileName, root)!;
    expect(output).toBeTruthy();
    const text = output as string;

    // In the generated file content, ensure we do NOT import BaseAccountFlowScreenState from itself
    const stateImportRegex = /import\s*\{\s*BaseAccountFlowScreenState\s*\}\s*from\s*'\.\/BaseAccountFlowScreen-generated-struct'/;
    expect(text).not.toMatch(stateImportRegex);
    // But the interface should still be declared in the file
    expect(text).toContain('export interface BaseAccountFlowScreenState extends ViewState');
  });

  it('does not emit a duplicate lone ViewState import when consolidated view-api import exists', () => {
    const fileName = `${root}/views/DuplicateImportCheck.ts`;
    const src = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      @view('DuplicateImportCheck')
      export class DuplicateImportCheckView<T extends DuplicateImportCheckState = DuplicateImportCheckState> extends BaseView<T> {
        @state foo: string = '';
      }
      export interface DuplicateImportCheckState extends ViewState { foo?: string }
    `;

    const output = generateStructForSource(src, fileName, root)!;
    expect(output).toBeTruthy();
    const text = output as string;

    // The consolidated import from view-api should be present and include at least the core symbols
    const consolidated = /import\s*\{\s*FocusChildChangeEvent\s*,\s*ViewStruct\s*,\s*ViewState(?:\s*,\s*\w+)*\s*\}\s*from\s*'.*\/views\/lib\/view-api';/;
    expect(text).toMatch(consolidated);

    // There must NOT be a separate lone import line for ViewState
    const loneViewStateImport = /^import\s*\{\s*ViewState\s*\}\s*from\s*['"].*\/views\/lib\/view-api['"];?/m;
    expect(text).not.toMatch(loneViewStateImport);
  });

  it('hardens against duplicate imports when original view imports ViewState and ViewStruct and extends BaseView<ViewState>', () => {
    const fileName = `${root}/hosanna-ui-examples/rigs/BaseExampleScreen.ts`;
    const src = `
      import { BaseExampleScreenViewStruct, BaseExampleScreen } from './BaseExampleScreen-generated-struct';
      export { BaseExampleScreenViewStruct, BaseExampleScreen };
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';
      import { Key } from '../hosanna-bridge-lib/api';
      import { KeyEvent } from '../hosanna-bridge-lib/IFocusManager';

      @view('BaseExampleScreen')
      export class BaseExampleScreenView<T extends ViewState> extends BaseView<T> {
        @state handleBackButton: boolean = true;

        protected override getViews(): ViewStruct<ViewState>[] {
          return [];
        }

        override onKeyEvent(keyEvent: KeyEvent): void {
          if (keyEvent.key === Key.Back && this.handleBackButton && keyEvent.isKeyPress) {
            keyEvent.preventDefault = true;
            this.dismiss();
          }
          super.onKeyEvent(keyEvent);
        }
      }
    `;

    const out = generateStructForSource(src, fileName, root)!;
    expect(out).toBeTruthy();
    const text = out as string;
    // Only the consolidated import from view-api must exist
    const consolidated = /import\s*\{\s*FocusChildChangeEvent\s*,\s*ViewStruct\s*,\s*ViewState(?:\s*,\s*\w+)*\s*\}\s*from\s*'.*\/views\/lib\/view-api';/;
    expect(text).toMatch(consolidated);
    // No separate additional imports from view-api should exist
    const anyExtraFromViewApi = /^import\s*\{[^}]*\}\s*from\s*['"].*\/views\/lib\/view-api['"];?/m;
    const matches = text.match(new RegExp(anyExtraFromViewApi, 'gm')) || [];
    expect(matches.length).toBe(1);
  });

  it('avoids duplicate ViewState import when using T extends ViewState and deep import paths', () => {
    const fileName = `${root}/hosanna-ui-examples/rigs/BaseExampleScreen.ts`;
    const src = `
      import { BaseExampleScreenViewStruct, BaseExampleScreen } from './BaseExampleScreen-generated-struct';
      export { BaseExampleScreenViewStruct, BaseExampleScreen };
      import { state, view } from '../../hosanna-ui/lib/decorators';
      import { BaseView } from '../../hosanna-ui/views/lib/BaseView';
      import { ViewState, ViewStruct } from '../../hosanna-ui/views/lib/view-api';
      import { Key } from '../../hosanna-bridge-lib/api';
      import { KeyEvent } from '../../hosanna-bridge-lib/IFocusManager';

      @view('BaseExampleScreen')
      export class BaseExampleScreenView<T extends ViewState> extends BaseView<T> {
        @state handleBackButton: boolean = true;

        protected override getViews(): ViewStruct<ViewState>[] {
          return [];
        }

        override onKeyEvent(keyEvent: KeyEvent): void {
          if (keyEvent.key === Key.Back && this.handleBackButton && keyEvent.isKeyPress) {
            keyEvent.preventDefault = true;
            this.dismiss();
          }
          super.onKeyEvent(keyEvent);
        }
      }
    `;

    const out = generateStructForSource(src, fileName, root)!;
    expect(out).toBeTruthy();
    const text = out as string;

    // Only the consolidated import from view-api must exist
    const consolidated = /import\s*\{\s*FocusChildChangeEvent\s*,\s*ViewStruct\s*,\s*ViewState(?:\s*,\s*\w+)*\s*\}\s*from\s*'.*\/views\/lib\/view-api';/;
    expect(text).toMatch(consolidated);

    // No additional imports from view-api should exist (i.e., no lone ViewState import)
    const anyFromViewApi = /^import\s*\{[^}]*\}\s*from\s*['"].*\/views\/lib\/view-api['"];?/m;
    const matches = text.match(new RegExp(anyFromViewApi, 'gm')) || [];
    expect(matches.length).toBe(1);
  });

  it('does not incorrectly import type aliases defined in source file from generated location', () => {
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

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;

    // Should import onLastViewRemovedHandler from the source file with relative path
    expect(text).toContain("import { onLastViewRemovedHandler } from './NavController';");

    // Should not import from @hs-generated for this type
    expect(text).not.toContain("@hs-generated/NavController");

    // Should still define the state interface that uses the type alias
    expect(text).toContain("export interface NavControllerState extends ViewState");
    expect(text).toContain("onLastViewRemoved?: onLastViewRemovedHandler");
  });

  it('correctly resolves inheritance chain for state interfaces', () => {
    // Mock file system for testing inheritance resolution
    const mockFiles: Map<string, string> = new Map();

    // Create BaseAggregateView source
    const baseSrc = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { IHosannaView, ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';

      export type onViewRemovedHandler = (view: IHosannaView<ViewState>) => void;
      export type onViewAddedHandler = (view: IHosannaView<ViewState>) => void;

      export interface BaseAggregateViewState extends ViewState {
        initialView?: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined;
        onViewRemoved?: onViewRemovedHandler;
        onViewAdded?: onViewAddedHandler;
      }

      @view('BaseAggregateView')
      export class BaseAggregateViewView<T extends BaseAggregateViewState> extends BaseView<T> {
        @state initialView?: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined;
        @state onViewRemoved?: onViewRemovedHandler;
        @state onViewAdded?: onViewAddedHandler;
      }
    `;

    const baseFileName = `${root}/views/BaseAggregateView.ts`;
    mockFiles.set(baseFileName, baseSrc);

    // Create NavController source
    const navSrc = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { IHosannaView, ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';
      import { BaseAggregateViewView } from './BaseAggregateView';

      export type onLastViewRemovedHandler = (view: IHosannaView<ViewState>) => void;

      @view("NavController")
      export class NavControllerView extends BaseAggregateViewView<NavControllerState> {
        @state onLastViewRemoved: onLastViewRemovedHandler = () => { };
      }
    `;

    const navFileName = `${root}/views/NavController.ts`;
    mockFiles.set(navFileName, navSrc);

    // Mock file system functions
    const mockReadFile = (filePath: string) => mockFiles.get(filePath);
    const mockFileExists = (filePath: string) => mockFiles.has(filePath);

    const navOutput = generateStructForSource(navSrc, navFileName, root, mockReadFile, mockFileExists, { mode: GenerationMode.Runtime });
    expect(navOutput).toBeTruthy();
    const text = navOutput as string;

    // NavControllerState should extend BaseAggregateViewState, not ViewState
    expect(text).toContain("export interface NavControllerState extends BaseAggregateViewState");
    expect(text).toContain("onLastViewRemoved?: onLastViewRemovedHandler");
  });

  it('correctly resolves inheritance chain for type definitions', () => {
    // Mock file system for testing inheritance resolution in type definitions
    const mockFiles: Map<string, string> = new Map();

    // Create BaseAggregateView source
    const baseSrc = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { IHosannaView, ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';

      export type onViewRemovedHandler = (view: IHosannaView<ViewState>) => void;
      export type onViewAddedHandler = (view: IHosannaView<ViewState>) => void;

      export interface BaseAggregateViewState extends ViewState {
        initialView?: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined;
        onViewRemoved?: onViewRemovedHandler;
        onViewAdded?: onViewAddedHandler;
      }

      @view('BaseAggregateView')
      export class BaseAggregateViewView<T extends BaseAggregateViewState> extends BaseView<T> {
        @state initialView?: IHosannaView<ViewState> | ViewStruct<ViewState> | undefined;
        @state onViewRemoved?: onViewRemovedHandler;
        @state onViewAdded?: onViewAddedHandler;
      }
    `;

    const baseFileName = `${root}/views/BaseAggregateView.ts`;
    mockFiles.set(baseFileName, baseSrc);

    // Create NavController source
    const navSrc = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { IHosannaView, ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';
      import { BaseAggregateViewView } from './BaseAggregateView';

      export type onLastViewRemovedHandler = (view: IHosannaView<ViewState>) => void;

      @view("NavController")
      export class NavControllerView extends BaseAggregateViewView<NavControllerState> {
        @state onLastViewRemoved: onLastViewRemovedHandler = () => { };
      }
    `;

    const navFileName = `${root}/views/NavController.ts`;
    mockFiles.set(navFileName, navSrc);

    // Mock file system functions
    const mockReadFile = (filePath: string) => mockFiles.get(filePath);
    const mockFileExists = (filePath: string) => mockFiles.has(filePath);

    // Use the legacy implementation which generates both runtime and types
    const navOutput = generateStructForSource(navSrc, navFileName, root, mockReadFile, mockFileExists);
    expect(navOutput).toBeTruthy();
    const text = navOutput as string;

    // The legacy implementation generates runtime code
    // Check that the runtime code shows the correct inheritance

    // NavControllerState should extend BaseAggregateViewState
    expect(text).toContain("export interface NavControllerState extends BaseAggregateViewState");

    // Should include NavController-specific state fields
    expect(text).toContain("onLastViewRemoved?: onLastViewRemovedHandler;");
  });

  it('does not contain circular imports from source files', () => {
    const fileName = `${root}/views/ButtonRig.ts`;
    const src = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '../hosanna-ui/views/lib/view-api';

      @view('ButtonRig')
      export class ButtonRigView extends BaseView<ButtonRigState> {
        @state text: string = '';
      }
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;

    // Should contain import of the view class for createHosannaView method
    expect(text).toContain("import { ButtonRigView } from './ButtonRig';");

    // Should NOT contain any @hs-src imports for view classes (only relative imports)
    expect(text).not.toContain("@hs-src/");

    // Should still contain necessary imports for ViewStruct, ViewState, etc.
    expect(text).toContain("ViewStruct");
    expect(text).toContain("ViewState");

    // Should use override keyword on createHosannaView since ViewStruct has this method
    expect(text).toContain("override createHosannaView(): any");
  });

  it('correctly extends ImageView struct when view inherits from ImageView', () => {
    // Mock file system for testing ImageView inheritance
    const mockFiles: Map<string, string> = new Map();

    // Create ImageView source (pretending it's a view class)
    const imageViewSrc = `
      import { view } from '../../lib/decorators';
      import { BaseView } from '../lib/BaseView';
      import type { ViewState } from '../lib/view-api';

      @view('Image')
      export class ImageView<T extends ImageState = ImageState> extends BaseView<T> {
      }

      export interface ImageState extends ViewState {
        uri?: string;
      }
    `;

    const imageViewFileName = `${root}/hosanna-ui/views/primitives/Image.ts`;
    mockFiles.set(imageViewFileName, imageViewSrc);

    // Create EPGCurrentTimeMarkerView source
    const epgSrc = `
      import { EPGCurrentTimeMarkerViewStruct, EPGCurrentTimeMarker, EPGCurrentTimeMarkerState } from './EPGCurrentTimeMarker-generated-struct';
      export { EPGCurrentTimeMarkerViewStruct, EPGCurrentTimeMarker };
      import { state, view } from '../../hosanna-ui/lib/decorators';
      import { ImageView } from '../../hosanna-ui/views/primitives/Image';
      import { roLongInteger } from '../../hosanna-bridge-targets/common/sg-api';
      import { getNowTimeInSeconds } from '../utils/timeDateUtils';
      import { ViewPhase } from '../../hosanna-ui/lib/renderer-api';
      import { EPG_SECONDS_TO_PIXELS } from '../lib/client1-api';

      @view('EPGCurrentTimeMarker')
      export class EPGCurrentTimeMarkerView extends ImageView<EPGCurrentTimeMarkerState> {
        @state startTime: roLongInteger = 0 as roLongInteger; // in UTC seconds
      }
    `;

    const epgFileName = `${root}/live/view/EPGCurrentTimeMarker.ts`;
    mockFiles.set(epgFileName, epgSrc);

    // Mock file system functions
    const mockReadFile = (filePath: string) => mockFiles.get(filePath);
    const mockFileExists = (filePath: string) => mockFiles.has(filePath);

    const epgOutput = generateStructForSource(epgSrc, epgFileName, root, mockReadFile, mockFileExists, { mode: GenerationMode.Runtime });
    expect(epgOutput).toBeTruthy();
    const text = epgOutput as string;

    // Should extend _ImageViewStruct, not ViewStruct
    expect(text).toContain('extends _ImageViewStruct<EPGCurrentTimeMarkerState>');

    // Should import the ImageView struct classes
    expect(text).toContain('import { _ImageViewStruct }');
    expect(text).toContain('import { ImageState }');

    // State interface should extend ImageState, not ViewState
    expect(text).toContain('export interface EPGCurrentTimeMarkerState extends ImageState');
    expect(text).toContain('startTime?: roLongInteger;');
  });

  it('correctly resolves @hs-src aliases when inheriting from parent views', () => {
    // This test demonstrates the real-world issue with @hs-src alias resolution
    const mockFiles: Map<string, string> = new Map();

    // Create ImageView source (using @hs-src alias like in real hosanna-ui)
    const imageViewSrc = `
      import { view } from '@hs-src/hosanna-ui/lib/decorators';
      import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
      import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

      @view('Image')
      export class ImageView<T extends ImageState = ImageState> extends BaseView<T> {
      }

      export interface ImageState extends ViewState {
        uri?: string;
      }
    `;

    const imageViewFileName = `${root}/hosanna-ui/views/primitives/Image.ts`;
    mockFiles.set(imageViewFileName, imageViewSrc);

    // Create EPGCurrentTimeMarkerView source (using @hs-src alias like in real client1 project)
    const epgSrc = `
      import { EPGCurrentTimeMarkerViewStruct, EPGCurrentTimeMarker, EPGCurrentTimeMarkerState } from '@hs-generated/client1/live/view/EPGCurrentTimeMarker-generated-struct';
      export { EPGCurrentTimeMarkerViewStruct, EPGCurrentTimeMarker };
      import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
      import { ImageView } from '@hs-src/hosanna-ui/views/primitives/Image';
      import { roLongInteger } from '@hs-src/hosanna-bridge-targets/common/sg-api';

      @view('EPGCurrentTimeMarker')
      export class EPGCurrentTimeMarkerView extends ImageView<EPGCurrentTimeMarkerState> {
        @state startTime: roLongInteger = 0 as roLongInteger; // in UTC seconds
      }
    `;

    const epgFileName = `${root}/client1/live/view/EPGCurrentTimeMarker.ts`;
    mockFiles.set(epgFileName, epgSrc);

    // Mock file system functions
    const mockReadFile = (filePath: string) => mockFiles.get(filePath);
    const mockFileExists = (filePath: string) => mockFiles.has(filePath);

    const epgOutput = generateStructForSource(epgSrc, epgFileName, root, mockReadFile, mockFileExists, { mode: GenerationMode.Runtime });
    expect(epgOutput).toBeTruthy();
    const text = epgOutput as string;

    // Should extend _ImageViewStruct, not ViewStruct (this currently fails due to @hs-src resolution bug)
    expect(text).toContain('extends _ImageViewStruct<EPGCurrentTimeMarkerState>');

    // Should import the ImageView struct classes
    expect(text).toContain('import { _ImageViewStruct }');
    expect(text).toContain('import { ImageState }');

    // State interface should extend ImageState, not ViewState
    expect(text).toContain('export interface EPGCurrentTimeMarkerState extends ImageState');
  });

  it('includes ViewEventHandler in consolidated view-api import when used', () => {
    const fileName = `${root}/views/Button.ts`;
    const src = `
      import { ButtonViewStruct, Button, ButtonState } from './Button-generated-struct';
      export { ButtonViewStruct, Button };
      import { layoutState, state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import { ViewEvent, ViewEventHandler, ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      export interface ButtonEvent extends ViewEvent<ButtonView> {}

      @view('Button')
      export class ButtonView<T extends ButtonState = ButtonState> extends BaseView<T> {
        @state onPress?: ViewEventHandler<ButtonEvent>;
      }
      export interface ButtonState extends ViewState {}
    `;

    const out = generateStructForSource(src, fileName, root)!;
    expect(out).toBeTruthy();
    const text = out as string;

    // Consolidated import should include ViewEventHandler
    const viewApiConsolidated = /import\s*\{[^}]*\bViewEventHandler\b[^}]*\}\s*from\s*'.*\/views\/lib\/view-api';/;
    expect(text).toMatch(viewApiConsolidated);
  });

  it('does not add duplicate struct imports when they already exist', () => {
    // Helper function to check if a view struct is already imported
    const hasViewStructImport = (content: string, viewName: string): boolean => {
      const viewStructRegex = new RegExp(`import\\s*{[^}]*\\b${viewName}ViewStruct\\b[^}]*}`, 's');
      return viewStructRegex.test(content);
    };

    // Test content with existing HeroRowViewStruct import
    const contentWithImport = `      import { HeroRowViewStruct, HeroRow, HeroRowState } from '@hs-generated/views/HeroRow-generated-struct';
      export { HeroRowViewStruct, HeroRow };
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      export interface HeroRowState extends ViewState {
        title?: string;
      }

      @view('HeroRow')
      export class HeroRowView extends BaseView<HeroRowState> {
        @state title: string = '';
      }
    `;

    // Test content without HeroRowViewStruct import
    const contentWithoutImport = `      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      export interface HeroRowState extends ViewState {
        title?: string;
      }

      @view('HeroRow')
      export class HeroRowView extends BaseView<HeroRowState> {
        @state title: string = '';
      }
    `;

    // Simulate the logic from updateOriginalFile
    const importStatement = `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { HeroRowViewStruct, HeroRow } from '@hs-generated/views/HeroRow-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { HeroRowState } from '@hs-generated/views/HeroRow-generated-struct';
`;

    // For content with existing import, should not add the import
    let updatedContent = contentWithImport;
    if (!hasViewStructImport(updatedContent, 'HeroRow')) {
      updatedContent = importStatement + updatedContent;
    }
    expect(updatedContent).toBe(contentWithImport); // Should be unchanged

    // For content without import, should add the import
    updatedContent = contentWithoutImport;
    if (!hasViewStructImport(updatedContent, 'HeroRow')) {
      updatedContent = importStatement + updatedContent;
    }
    expect(updatedContent).toBe(importStatement + contentWithoutImport); // Should have import added

    // Test edge cases
    expect(hasViewStructImport(contentWithImport, 'HeroRow')).toBe(true);
    expect(hasViewStructImport(contentWithoutImport, 'HeroRow')).toBe(false);
    expect(hasViewStructImport(contentWithImport, 'Button')).toBe(false); // Different view
  });

  it('generates aggregate view with ViewStruct<ViewState>[] parameter using new RuntimeEmitter', () => {
    const fileName = `${root}/views/TestAggregate.ts`;
    const src = `
      import { aggregateView } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      @aggregateView('TestAggregate')
      export class TestAggregateView extends BaseView<TestAggregateState> {
      }

      export interface TestAggregateState extends ViewState {}
    `;

    const output = generateStructForSource(src, fileName, root, undefined, undefined, { mode: GenerationMode.Runtime });
    expect(output).toBeTruthy();
    const text = output as string;

    // This should use ViewStruct<ViewState>[] not just ViewStruct[]
    expect(text).toContain("export function TestAggregate(children: ViewStruct<ViewState>[])");
    expect(text).toContain("export interface TestAggregateState extends ViewState");
  });

  it('includes State interface in export statement when updating source files', () => {
    const fileName = `${root}/views/TestView.ts`;
    const src = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewStruct } from '../hosanna-ui/views/lib/view-api';

      @view('TestView')
      export class TestViewView<T extends TestViewState = TestViewState> extends BaseView<T> {
        @state testField = 'test';
      }
    `;

    // Generate the struct
    const output = generateStructForSource(src, fileName, root);
    expect(output).toBeTruthy();
    const generatedText = output as string;

    // Simulate what updateOriginalFile does - add export statement if missing
    const hasExportStatement = (content: string): boolean => {
      const exportRegex = /export\s*{[^}]*\b\w+ViewStruct\b[^}]*}/;
      return exportRegex.test(content);
    };

    const targetViewName = 'TestView';
    const exportStatement = `export { ${targetViewName}ViewStruct, ${targetViewName} };\n`;

    let updatedContent = generatedText;
    if (!hasExportStatement(updatedContent)) {
      updatedContent = exportStatement + updatedContent;
    }

    // The export statement should not include the State interface (imported as type only)
    expect(updatedContent).toContain(`export { TestViewViewStruct, TestView };`);
    // Check that the export statement specifically does not include State
    const exportLines = updatedContent.split('\n').filter(line => line.trim().startsWith('export {'));
    expect(exportLines.some(line => line.includes('TestViewState'))).toBe(false);
  });

  it('preserves concrete type arguments from parent classes in generated structs', () => {
    // This test reproduces the SortToggle issue where a child class extends
    // a parent class with concrete type arguments, and the generated struct
    // should preserve those concrete types instead of creating generic parameters

    const fileNameParent = `${root}/controls/MultiStateControl.ts`;
    const srcParent = `
      import { state, view } from '../hosanna-ui/lib/decorators';
      import { BaseView } from '../hosanna-ui/views/lib/BaseView';
      import type { ViewState, ViewEventHandler } from '../hosanna-ui/views/lib/view-api';

      export enum SortingOptions { Ascending = 'asc', Descending = 'desc', None = 'none' }

      export interface MultiStateControlEvent<T> {
        stateOption: T;
      }

      @view('MultiStateControl')
      export class MultiStateControlView<T> extends BaseView<MultiStateControlState<T>> {
        @state onChange?: ViewEventHandler<MultiStateControlEvent<T>>;
      }

      export interface MultiStateControlState<T> extends ViewState {
        onChange?: ViewEventHandler<MultiStateControlEvent<T>>;
      }
    `;

    const fileNameChild = `${root}/controls/SortToggle.ts`;
    const srcChild = `
      import { view } from '../hosanna-ui/lib/decorators';
      import { MultiStateControlView, SortingOptions } from './MultiStateControl';

      @view('SortToggle')
      export class SortToggleView extends MultiStateControlView<SortingOptions> {
      }
    `;

    // Generate parent struct first
    const outParent = generateStructForSource(srcParent, fileNameParent, root);
    expect(outParent).toBeTruthy();

    // Generate child struct with parent available for resolution
    const outChild = generateStructForSource(srcChild, fileNameChild, root, (p) => {
      if (p.endsWith('MultiStateControl.ts')) return srcParent;
      return undefined;
    }, (p) => p.endsWith('MultiStateControl.ts'));

    expect(outChild).toBeTruthy();
    const text = outChild as string;

    // The internal struct should extend the parent struct with the concrete type argument
    // NOT with a generic T parameter like SortToggleState
    expect(text).toContain('export class _SortToggleViewStruct extends _MultiStateControlViewStruct<SortingOptions>');

    // Should not extend with SortToggleState (the old buggy behavior)
    expect(text).not.toContain('_MultiStateControlViewStruct<SortToggleState>');

    // Should not create a generic T parameter for SortToggle
    expect(text).not.toMatch(/class SortToggleViewStruct<T[^>]*> extends/);

    // Factory function should return the correctly typed struct (no generic parameters since it uses concrete types)
    expect(text).toContain('export function SortToggle(state?: SortToggleState): SortToggleViewStruct');
  });
});