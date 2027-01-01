import { describe, it, expect } from 'vitest';
import { strToU8 } from 'fflate';
import { PreviewCompiler } from './compiler';
import { compileComponents } from './components';

describe('SceneGraph script spaces', () => {
  const component = (name: string, initial: number) =>
    strToU8(`<component name="${name}" extends="Group" initialFocus="child">
 <script type="text/brightscript" uri="pkg:/components/shared.brs"/>
 <script type="text/brightscript"><![CDATA[
 sub init()
   m.value = ${initial}
 end sub
 ]]></script>
 <script type="text/brightscript" uri="./SHARED.brs"/>
 </component>`);
  it('binds repeated imports once per component and resolves calls on each instance', () => {
    const compiler = new PreviewCompiler();
    const output = compileComponents(
      {
        'components/one.xml': component('One', 1),
        'components/two.xml': component('Two', 2),
        'components/shared.brs': strToU8('sub reset()\n init()\nend sub'),
      },
      compiler
    );
    expect(compiler.functions).toBe(3);
    const components = new Function('"use strict";' + compiler.code + '\nreturn ' + output.code)();
    expect(components.one.spec.initialFocus).toBe('child');
    const states = [{}, {}, {}];
    for (const [index, component] of [components.one, components.two, components.one].entries()) {
      const { reset } = component.bind({
        global: states[index],
        set: (o, k, v) => (o[k] = v),
        *result(x) {
          return yield* x;
        },
      });
      reset().next();
    }
    expect(states).toEqual([{ value: 1 }, { value: 2 }, { value: 1 }]);
  });
  it.each([false, true])('uses bs_const=%s in inline and imported scripts with legacy line endings', enabled => {
    const compiler = new PreviewCompiler("' Legacy comment\r\nbs_const=Active=" + enabled + ';Other=false');
    const output = compileComponents(
      {
        'components/Flags.xml': strToU8(
          `<component name="Flags" extends="Group">
          <script uri="flags.brs"/>
          <script type="text/brightscript"><![CDATA[
          function inlineValue()
            #if ACTIVE
              return "enabled"
            #else
              return "disabled"
            #end if
          end function
          ]]></script>
          </component>`.replaceAll('\n', '\r')
        ),
        'components/flags.brs': strToU8(
          `function imported()
            #if other
              #error unused
            #else if active
              return 1
            #else
              return 0
            #end if
          end function`.replaceAll('\n', '\r\n')
        ),
      },
      compiler
    );
    const components = new Function('"use strict";' + compiler.code + '\nreturn ' + output.code)();
    const { inlinevalue, imported } = components.flags.bind({});
    expect(inlinevalue().next().value).toBe(enabled ? 'enabled' : 'disabled');
    expect(imported().next().value).toBe(enabled ? 1 : 0);
    expect(compiler.code).not.toContain(enabled ? 'disabled' : 'enabled');
  });
  it('reports the original XML line for an active conditional error after a CR-only comment', () => {
    const files = {
      'components/Flags.xml': strToU8(
        `<component name="Flags" extends="Group">
        <script><![CDATA[
          ' note
          #if true
          #error active
          #end if
        ]]></script></component>`.replaceAll('\n', '\r')
      ),
    };
    expect(() => compileComponents(files, new PreviewCompiler())).toThrow(
      'components/Flags.xml:5:11\n     #error active'
    );
  });
  it('preserves the declared component name and alwaysNotify when normalizing lookup keys', () => {
    const compiler = new PreviewCompiler();
    const output = compileComponents(
      {
        'components/item.xml': strToU8(`<component name="ListItem" extends="Group">
          <interface><field id="MyField" type="integer" alwaysNotify="True" />
          <field id="normal" type="boolean" /></interface></component>`),
      },
      compiler
    );
    const components = new Function('"use strict"; return ' + output.code)();
    expect(components.listitem.spec).toMatchObject({
      name: 'ListItem',
      fields: [
        { name: 'myfield', alwaysNotify: true },
        { name: 'normal', alwaysNotify: false },
      ],
    });
  });
  it('identifies missing script imports and duplicate names', () => {
    const compiler = new PreviewCompiler();
    expect(() => compileComponents({ 'components/a.xml': component('A', 1) }, compiler)).toThrow(
      'components/a.xml: Missing script components/shared.brs'
    );
    expect(() =>
      compileComponents(
        { 'components/a.xml': component('A', 1), 'components/shared.brs': strToU8('sub Init()\nend sub') },
        compiler
      )
    ).toThrow(/Duplicate function init/);
  });
  it('matches unambiguous package paths and decodes XML text once, preserving explicit line breaks', () => {
    const files = {
      'components/a.xml': strToU8(
        '<component name="A" extends="Group"><script uri="content/shared.brs"/>' +
          '<children><Label text="A\nB&#xA;\r\n  &#xA;&#8195;&amp;lt;&lt;&#x1F4FA;"/></children></component>'
      ),
      'components/Content/Shared.brs': strToU8('sub init()\nend sub'),
    };
    const compile = (overrides = {}) => compileComponents({ ...files, ...overrides }, new PreviewCompiler());
    expect(compile().code).toContain(JSON.stringify('A\nB\n\n  \n\u2003&lt;<📺'));
    const duplicate = { 'components/CONTENT/shared.brs': strToU8('') };
    expect(() => compile(duplicate)).toThrow(/Ambiguous script/);
    expect(() => compile({ ...duplicate, 'components/content/shared.brs': strToU8('') })).not.toThrow();
  });
});

it('reports a component cycle before binding any instances', () => {
  expect(() =>
    compileComponents(
      {
        'components/a.xml': strToU8('<component name="A" extends="B"/>'),
        'components/b.xml': strToU8('<component name="B" extends="a"/>'),
      },
      new PreviewCompiler()
    )
  ).toThrow(/Cyclic component inheritance: a/);
});

it('shows malformed XML and inline script locations without inventing a line for an unknown token', () => {
  const compile = (text: string) => compileComponents({ 'components/Bad.xml': strToU8(text) }, new PreviewCompiler());
  const start = '<component name="Demo" extends="Scene">\r\n';
  expect(() =>
    compile(start + '<script><![CDATA[sub Failure()\r\n    value = )\r\nend sub]]></script></component>')
  ).toThrow('Failure (pkg:/components/Bad.xml:3:13)\n     value = )');
  expect(() => compile(start + ' <children>\r\n  <List attr/>\r\n </children></component>')).toThrow(
    'pkg:/components/Bad.xml:3:13\n     <List attr/>'
  );
  expect(() => compile(start + '</component')).toThrow(/Syntax error:.*\n\npkg:\/components\/Bad.xml$/);
});
