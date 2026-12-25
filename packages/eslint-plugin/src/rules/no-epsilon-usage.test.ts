import { RuleTester } from 'eslint';
import parser from '@typescript-eslint/parser';
import { wrapRuleWithHsDisable } from '../utils/hs-disable';
import epsilonUsage from './no-epsilon-usage';

const rule = wrapRuleWithHsDisable(epsilonUsage, 'no-epsilon-usage');
const ruleTester = new RuleTester({
  languageOptions: { ecmaVersion: 2020, sourceType: 'module', parser },
});

ruleTester.run('no-epsilon-usage', rule, {
  valid: [
    'const small = 1e-7;',
    'Number.MAX_VALUE;',
    'Number.MIN_VALUE;',
    'Number.POSITIVE_INFINITY;',
    'Number.NEGATIVE_INFINITY;',
    'Math.E;',
    'Math.PI;',
    'const Number = { EPSILON: 9 }; Number.EPSILON;',
    'function read(Number: { EPSILON: number }) { return () => () => Number.EPSILON; }',
    "import { Number } from './local'; Number.EPSILON;",
    '// hs:disable-next-line HS-1065\nconst epsilon = Number.EPSILON;',
  ],
  invalid: [
    'const epsilon = Number.EPSILON;',
    'function close(a, b) { return Math.abs(a - b) < Number.EPSILON; }',
    'const threshold = Number.EPSILON * 2;',
    'const result = calculate(Number.EPSILON);',
    'const config = { epsilon: Number.EPSILON };',
    'type Number = number; const read = () => Number.EPSILON;',
    '// hs:disable-next-line HS-1051\nconst epsilon = Number.EPSILON;',
  ].map(code => ({
    code,
    errors: [{
      message: 'Number.EPSILON is emitted as the exact BrightScript Double 2^-52. Float calculations can round away this increment.',
    }],
    output: null,
  })),
});
