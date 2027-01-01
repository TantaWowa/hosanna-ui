import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { compileLibraries } from './libraries';

const manifest = strToU8('sg_component_libs_provided=Sample');
const base = strToU8('<component name="Base" extends="Group"/>');

it('qualifies forward references only inside the library and keeps the declared subtype', () => {
  const files = {
    'https://test.invalid/components.zip?rev=2': zipSync({
      manifest,
      'components/Card.xml': strToU8(`<component name="Card" extends="base">
        <interface><field id="title" type="string" alias="caption.text"/></interface>
        <children><Group><Base/><Label id="caption"/></Group></children>
      </component>`),
      'components/Base.xml': base,
      'source/main.brs': strToU8('this is not an entry point'),
    }),
    'image.png': new Uint8Array(),
  };
  const result = compileLibraries(files);
  const library = new Function('return ' + result.code)()['https://test.invalid/components.zip?rev=2'];
  expect(Object.keys(library)).toEqual(['sample:card', 'sample:base']);
  expect(library['sample:card'].spec).toMatchObject({
    name: 'Card',
    base: 'Sample:base',
    fields: [{ name: 'title', alias: 'caption.text' }],
    children: [{ type: 'Group', children: [{ type: 'Sample:Base' }, { type: 'Label' }] }],
  });
  expect(Object.keys(files)).toEqual(['image.png']);
});

it('isolates malformed libraries, missing imports and conflicting declarations without changing other ZIP data', () => {
  const files = {
    'bad.zip': strToU8('broken'),
    'data.zip': zipSync({ 'other.txt': strToU8('data') }),
    'missing.zip': zipSync({
      manifest,
      'components/Widget.xml': strToU8(
        '<component name="Widget" extends="Node"><script uri="missing.brs"/></component>'
      ),
    }),
    'duplicate.zip': zipSync({
      manifest,
      'components/Widget.xml': strToU8(`<component name="Widget" extends="Node">
        <script uri="script.brs"/><script uri="pkg:/components/Script.brs"/></component>`),
      'components/script.brs': strToU8('sub Init()\nend sub'),
      'components/Script.brs': strToU8('sub init()\nend sub'),
    }),
    'case.zip': zipSync({
      manifest,
      'components/A.xml': base,
      'components/B.xml': strToU8('<component name="BASE" extends="Group"/>'),
    }),
  };
  const libraries = new Function('return ' + compileLibraries(files).code)();
  expect(libraries['pkg:/bad.zip'].error).toMatch(/zip/i);
  expect(libraries['pkg:/data.zip'].error).toMatch(/sg_component_libs_provided/);
  expect(libraries['pkg:/missing.zip'].error).toBe('components/Widget.xml: Missing script components/missing.brs');
  expect(libraries['pkg:/duplicate.zip'].error).toBe('components/Script.brs: Duplicate function init');
  expect(libraries['pkg:/case.zip'].error).toBe('components/B.xml: Duplicate component base');
  expect(files['data.zip']).toBeDefined();
});
