import tseslint from 'typescript-eslint';
import hosanna from '@tantawowa/hosanna-eslint-plugin';

export default [
  { ignores: ['src/app/roku/**', 'src-generated/**', 'node_modules/**'] },
  ...tseslint.configs.recommended.map(config => ({ ...config, files: ['src/app/**/*.ts', 'src/index.ts'] })),
  {
    files: ['src/app/**/*.ts'],
    ignores: ['**/*.test.ts'],
    plugins: { '@hosanna-eslint': hosanna },
    rules: { ...hosanna.configs.recommended.rules },
  },
];
