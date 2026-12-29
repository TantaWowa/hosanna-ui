import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import * as ts from 'typescript';
import { resolve } from 'node:path';
import rule from './no-duplicate-sibling-id';

const root = resolve(__dirname, '../__test__/duplicate-sibling-id-fixture');
const input = root + '/input.ts';

const fixtures: Record<string, string> = {
  '/hosanna-ui/views/lib/view-api.ts': `
    export interface ViewState {
      id?: string;
      width?: number;
      height?: number;
      color?: string;
      opacity?: number;
      imageUri?: string;
      text?: string;
      translation?: number[];
    }
    export class ViewStruct<T = ViewState> {
      id(value: string): this { return this; }
      hidden(value: boolean): this { return this; }
      margin(value: number[]): this { return this; }
      children(value: ViewStruct[]): this { return this; }
      setState(value: Partial<T>): this { return this; }
    }
  `,
  '/hosanna-ui/views/lib/BaseView.ts': `
    import { ViewStruct } from './view-api';
    export class BaseView {
      protected getViews(): ViewStruct[] | undefined { return undefined; }
    }
  `,
  '/Views-generated-struct.ts': `
    import { ViewStruct, ViewState } from './hosanna-ui/views/lib/view-api';
    export class GeneratedBaseStruct<T extends ViewState = ViewState> extends ViewStruct<T> {}
    export declare function Rectangle(state?: ViewState): GeneratedBaseStruct;
    export declare function Image(state?: ViewState): GeneratedBaseStruct;
    export declare function Label(state?: ViewState): GeneratedBaseStruct;
    export declare function Button(state?: ViewState): GeneratedBaseStruct;
    export declare function Spacer(state?: ViewState): GeneratedBaseStruct;
    export declare function Group(children?: ViewStruct[], state?: ViewState): GeneratedBaseStruct;
    export declare function VGroup(children?: ViewStruct[], state?: ViewState): GeneratedBaseStruct;
    export declare function HGroup(children?: ViewStruct[], state?: ViewState): GeneratedBaseStruct;
    export declare function ScrollView(children?: ViewStruct[], state?: ViewState): GeneratedBaseStruct;
  `,
  '/barrel.ts': `export { Rectangle as Panel, Group } from './Views-generated-struct';`,
};

const imports = `
import { BaseView } from './hosanna-ui/views/lib/BaseView';
import { ViewStruct } from './hosanna-ui/views/lib/view-api';
import { Rectangle, Image, Label, Button, Spacer, Group, VGroup, HGroup, ScrollView } from './Views-generated-struct';
import { Panel } from './barrel';
`;

function lint(body: string, typed = true): Linter.LintMessage[] {
  const code = imports + body;
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.CommonJS,
    strict: true,
    types: [],
    noLib: true,
  };
  const host = ts.createCompilerHost(options, true);
  const files = new Map(Object.entries(fixtures).map(([filePath, source]) => [root + filePath, source]));
  files.set(input, code);
  host.getSourceFile = (name, version) => (
    files.has(name) ? ts.createSourceFile(name, files.get(name)!, version, true) : undefined
  );
  host.resolveModuleNames = (names, containing) => names.map(name => {
    const filename = resolve(containing, '..', name) + '.ts';
    return files.has(filename) ? { resolvedFileName: filename, extension: ts.Extension.Ts } : undefined;
  });
  const program = ts.createProgram([input], options, host);
  return new Linter().verify(code, [{
    files: ['**/*.ts'],
    languageOptions: { parser, parserOptions: typed ? { programs: [program] } : {} },
    plugins: { candidate: { rules: { check: rule } } },
    rules: { 'candidate/check': 'error' },
  }], { filename: input });
}

function view(body: string, members = ''): string {
  return `class SampleView extends BaseView { ${members} protected override getViews() { ${body} } }`;
}

describe('no-duplicate-sibling-id', () => {
  it('flags Rectangle and Image with the same sibling id inside Group', () => {
    const messages = lint(view(`
      return [
        Group([
          Rectangle({
            id: 'dialogBackground',
            width: 1920,
            height: 1080,
          }),
          Image({
            id: 'dialogBackground',
            imageUri: 'pkg:/assets/example.9.png',
          }),
          VGroup([
            Label({ id: 'dialogTitle', text: 'Title' }),
          ]),
        ]),
      ];
    `));

    expect(messages).toHaveLength(1);
    expect(messages[0].messageId).toBe('duplicateSiblingId');
    expect(messages[0].message).toContain('Duplicate view id "dialogBackground"');
    expect(messages[0].message).toContain('subView');
    expect(messages[0].message).toContain('SceneGraph');
  });

  it.each([
    ['nested groups in one view', `return [Group([Button({ id: 'hab_3' }), HGroup([Button({ id: 'hab_3' })])])];`, 'hab_3'],
    ['separate groups in one view', `return [VGroup([Label({ id: 'title' })]).id('a'), Group().children([Image().id('title')])];`, 'title'],
    ['parent and child sharing an id', `return [Group([Label({ id: 'title' })]).id('title')];`, 'title'],
    ['getViews return array', `return [Rectangle({ id: 'bg' }), Image({ id: 'bg' })];`, 'bg'],
    ['VGroup child array', `return [VGroup([Label({ id: 'row' }), Button({ id: 'row' })])];`, 'row'],
    ['HGroup child array', `return [HGroup([Label({ id: 'col' }), Button({ id: 'col' })])];`, 'col'],
    ['ScrollView child array', `return [ScrollView([Label({ id: 'item' }), Image({ id: 'item' })])];`, 'item'],
    ['fluent children()', `return [Group().children([Rectangle({ id: 'bg' }), Image({ id: 'bg' })])];`, 'bg'],
    ['fluent .id() duplicates', `return [Group([Rectangle().id('dup'), Image().id('dup').hidden(false)])];`, 'dup'],
    ['mixed object then fluent .id()', `return [Group([Rectangle({ id: 'foo' }), Image({ imageUri: 'x' }).id('foo')])];`, 'foo'],
    ['mixed fluent .id() then object', `return [Group([Rectangle().id('foo'), Image({ id: 'foo' })])];`, 'foo'],
    ['fluent .id() overriding object id into collision', `return [Group([Rectangle({ id: 'bar' }), Image({ id: 'foo' }).id('bar')])];`, 'bar'],
    ['computed literal id property', `return [Group([Rectangle({ ['id']: 'bg' }), Image({ id: 'bg' })])];`, 'bg'],
    ['no-substitution template literal id', 'return [Group([Rectangle({ id: `bg` }), Image({ id: "bg" })])];', 'bg'],
    ['imported alias factory', `return [Group([Panel({ id: 'bg' }), Image({ id: 'bg' })])];`, 'bg'],
    ['container sharing id with sibling via state', `return [Group([Rectangle({ id: 'bg' }), VGroup([Label({ id: 'title' })], { id: 'bg' })])];`, 'bg'],
    ['container sharing id with sibling via fluent .id()', `return [Group([Rectangle({ id: 'bg' }), VGroup([Label({ id: 'title' })]).id('bg')])];`, 'bg'],
    ['duplicate inside single conditional spread branch', `return [VGroup([Label({ id: 'title' }), ...(this.flag ? [Label({ id: 'dup' }), Button({ id: 'dup' })] : [Spacer()])])];`, 'dup'],
    ['definite sibling colliding with later conditional spread', `return [VGroup([Label({ id: 'dup' }), ...(this.flag ? [Button({ id: 'dup' })] : [])])];`, 'dup'],
    ['conditional ternary colliding with later definite sibling', `return [this.flag ? Image({ id: 'bg' }) : Rectangle({ id: 'other' }), Label({ id: 'bg' })];`, 'bg'],
    ['definite ternary colliding with later sibling', `return [this.flag ? Image({ id: 'bg' }) : Rectangle({ id: 'bg' }), Label({ id: 'bg' })];`, 'bg'],
    ['single-use const children array', `const children = [Rectangle({ id: 'bg' }), Image({ id: 'bg' })]; return [Group(children)];`, 'bg'],
    ['single-use const sibling view', `const first = Rectangle({ id: 'bg' }); return [Group([first, Image({ id: 'bg' })])];`, 'bg'],
    ['setState fluent override creating duplicate', `return [Group([Rectangle({ id: 'bg' }), Image({ id: 'other' }).setState({ id: 'bg' })])];`, 'bg'],
  ])('reports %s', (_name, body, expectedId) => {
    const messages = lint(view(body, 'flag = true;'));
    expect(messages).toHaveLength(1);
    expect(messages[0].messageId).toBe('duplicateSiblingId');
    expect(messages[0].message).toContain(`"${expectedId}"`);
  });

  it('reports every duplicate when three siblings share the same id', () => {
    const messages = lint(view(`
      return [Group([Rectangle({ id: 'dup' }), Image({ id: 'dup' }), Label({ id: 'dup' })])];
    `));
    expect(messages.map(message => message.messageId)).toEqual(['duplicateSiblingId', 'duplicateSiblingId']);
  });

  it('reports both overwritten entries across three levels of children', () => {
    const messages = lint(view(`
      return [Group([Rectangle({ id: 'bg' }), VGroup([Rectangle({ id: 'bg' }), Group([Image({ id: 'bg' })])])])];
    `));
    expect(messages.map(message => message.messageId)).toEqual(['duplicateSiblingId', 'duplicateSiblingId']);
  });

  it('allows each component to declare its own private children', () => {
    expect(lint(`
      class FirstView extends BaseView { getViews() { return [Group([Label({ id: 'title' })])]; } }
      class SecondView extends BaseView { getViews() { return [Group([Label({ id: 'title' })])]; } }
    `)).toEqual([]);
  });

  it('reports duplicate sibling ids in arrow getViews property and helper methods', () => {
    const messages = lint(`
      class HelperView extends BaseView {
        getViews = () => [Rectangle({ id: 'rootDup' }), Image({ id: 'rootDup' })];
        private buildPanel() {
          return Group([Rectangle({ id: 'panelDup' }), Image({ id: 'panelDup' })]);
        }
      }
    `);
    expect(messages).toHaveLength(2);
    expect(messages[0].message).toContain('"rootDup"');
    expect(messages[1].message).toContain('"panelDup"');
  });

  it('accepts ComboBoxButton-style mutually exclusive ternary branches sharing an id', () => {
    const messages = lint(view(`
      return [
        this.backgroundUri
          ? Image({ id: 'backgroundImage', imageUri: this.backgroundUri })
          : Rectangle({ id: 'backgroundImage', color: '#000000' }),
        this.iconUri
          ? Image({ id: 'iconImage', imageUri: this.iconUri })
          : Label({ id: 'iconImage', text: 'v' }),
        Label({ id: 'label', text: 'Option' }),
      ];
    `, 'backgroundUri?: string; iconUri?: string;'));
    expect(messages).toEqual([]);
  });

  it.each([
    ['distinct sibling ids', `return [Group([Rectangle({ id: 'dialogScrim' }), Image({ id: 'dialogBackground' })])];`],
    ['nested alternatives', `return [this.flag ? Group([Label({ id: 'text' })]) : VGroup([Label({ id: 'text' })])];`],
    ['replacement child array', `return [Group([Label({ id: 'title' })]).children([]), Button({ id: 'title' })];`],
    ['mutually exclusive conditional spread branches', `return [VGroup([...(this.flag ? [Image({ id: 'hero' })] : [Rectangle({ id: 'hero' })])])];`],
    ['separate complementary conditional spreads', `return [VGroup([...(this.flag ? [Image({ id: 'hero' })] : []), ...(!this.flag ? [Rectangle({ id: 'hero' })] : [])])];`],
    ['separate conditional return statements', `if (this.flag) return [Image({ id: 'bg' })]; return [Rectangle({ id: 'bg' })];`],
    ['top-level ternary return', `return this.flag ? [Image({ id: 'bg' })] : [Rectangle({ id: 'bg' })];`],
    ['template expression dynamic ids', 'const i = 1; return [Group([Rectangle({ id: `item-${i}` }), Image({ id: `item-${i}` })])];'],
    ['variable dynamic ids', `const dynamicId = this.getId(); return [Group([Rectangle({ id: dynamicId }), Image({ id: dynamicId })])];`],
    ['fluent dynamic id', `return [Group([Rectangle().id(this.dynamicId), Image().id(this.dynamicId)])];`],
    ['fluent .id() overriding duplicate object id', `return [Group([Rectangle({ id: 'bg' }), Image({ id: 'bg' }).id('bgOverlay')])];`],
    ['fluent dynamic .id() overriding static object id', `return [Group([Rectangle({ id: 'bg' }), Image({ id: 'bg' }).id(this.dynamicId)])];`],
    ['opaque spread after object id', `return [Group([Rectangle({ id: 'bg' }), Image({ id: 'bg', ...this.extra })])];`],
    ['mutated const alias', `const second = Image({ id: 'bg' }); second.id('bgOverlay'); return [Group([Rectangle({ id: 'bg' }), second])];`],
    ['empty string and omitted ids', `return [Group([Spacer(), Spacer(), Rectangle({ id: '' }), Image({ id: '' })])];`],
    ['custom helper method accepting business id', `return [Group([this.renderCard({ id: 'promo' }), this.renderCard({ id: 'promo' })])];`],
  ])('accepts %s', (_name, body) => {
    const members = `
      flag = true;
      dynamicId = 'a';
      extra: Record<string, string> = {};
      getId(): string { return this.dynamicId; }
      renderCard(_opts: { id: string }): ViewStruct { return VGroup([Spacer()]); }
    `;
    expect(lint(view(body, members))).toEqual([]);
  });

  it('accepts same id in separate view methods and separate components', () => {
    const messages = lint(`
      class FirstView extends BaseView {
        protected override getViews() { return [Group([Rectangle({ id: 'bg' })])]; }
      }
      class SecondView extends BaseView {
        protected override getViews() { return [Group([Image({ id: 'bg' })])]; }
      }
    `);
    expect(messages).toEqual([]);
  });

  it('ignores non-Hosanna arrays and containers', () => {
    const messages = lint(`
      function LocalGroup(items: Array<{ id: string }>) { return items; }
      class Plain {
        getViews() {
          return [LocalGroup([{ id: 'bg' }, { id: 'bg' }])];
        }
      }
    `);
    expect(messages).toEqual([]);
  });

  it('skips cleanly without TypeScript program', () => {
    expect(lint(view(`return [Group([Rectangle({ id: 'bg' }), Image({ id: 'bg' })])];`), false)).toEqual([]);
  });
});
