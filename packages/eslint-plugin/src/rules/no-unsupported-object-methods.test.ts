import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import { wrapRuleWithHsDisable } from '../utils/hs-disable';
import objectMethods from './no-unsupported-object-methods';

const rule = wrapRuleWithHsDisable(objectMethods, 'no-unsupported-object-methods');
const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2020, sourceType: 'module', parser },
});

ruleTester.run('no-unsupported-object-methods', rule, {
  valid: [
    'Object.keys(obj);',
    'Object.values(obj);',
    'Object.entries(obj);',
    'Object.assign({}, obj);',
    'Object.defineProperty(obj, "key", {});',
    'Object.defineProperties(obj, {});',
    'Object.getOwnPropertyNames(obj);',
    'Object.is(obj1, obj2);',
    'const Object = { freeze: (value: number) => value }; Object.freeze(1);',
    'function read(Object: { create(): number }) { return () => Object.create(); }',
    '// hs:disable-next-line HS-1051\nObject.freeze(obj);',
  ],
  invalid: [
    {
      code: 'Object.create(null);',
      errors: [{ messageId: 'unsupportedObjectMethod', data: { method: 'create' } }],
    },
    {
      code: 'Object.freeze(obj);',
      errors: [{ messageId: 'unsupportedObjectMethod', data: { method: 'freeze' } }],
    },
    {
      code: '// hs:disable-next-line HS-1065\nObject.freeze(obj);',
      errors: [{ messageId: 'unsupportedObjectMethod', data: { method: 'freeze' }, line: 2 }],
    },
  ],
});
