import tseslint from 'typescript-eslint';
import hosanna from '@tantawowa/hosanna-eslint-plugin';

export default [
  { ignores: ['src-generated/**', 'node_modules/**'] },
  ...tseslint.configs.recommended.map(config => ({ ...config, files: ['src/library/**/*.ts'] })),
  {
    files: ['src/library/**/*.ts'],
    ignores: ['**/*.test.ts'],
    plugins: { '@hosanna-eslint': hosanna },
    rules: { ...hosanna.configs.recommended.rules },
  },
];
