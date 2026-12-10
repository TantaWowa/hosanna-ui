import tseslint from 'typescript-eslint';
import hosanna from '@tantawowa/hosanna-eslint-plugin';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/library/**/*.ts'],
    ignores: ['**/*.test.ts'],
    plugins: { '@hosanna-eslint': hosanna },
    rules: { ...hosanna.configs.recommended.rules },
  },
];
