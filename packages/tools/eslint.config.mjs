import globals from 'globals';
import pluginJs from '@eslint/js';
import tseslint from 'typescript-eslint';
import unusedImports from 'eslint-plugin-unused-imports';

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    ignores: [
      '**/.claude/**',
      'node_modules/**',
      'dist/**',
      'templates/**', // Generated apps use the starter's own ESLint configuration.
      'src-generated/**',
      '**/*.d.ts',
      '**/*-generated-*.ts',
      'src/AsyncManager-generated-map.ts',
      'src/AsyncManagerCommands.ts',
      'src/**/*.test.ts',
      'platforms/**/*',
      'src/**/*.spec.ts',
      '__test_files__/**',
      '**/*.css',
      '**/*.json',
      '**/*.svg',
      '**/*.xml',
      '**/*.mjs',
      '**/.DS_Store',
      'get-testbox.cjs',
    ],
  },
  {
    files: ['src/**/*.ts'],
  },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      globals: globals.browser,
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.json',
        // eslint-disable-next-line no-undef
        tsconfigRootDir: process.cwd(),
      },
    },
    plugins: {
      'unused-imports': unusedImports,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'none', // Ignore unused function parameters
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'no-unused-vars': 'off', // Disable ESLint's default no-unused-vars since we're using typescript-eslint
      'unused-imports/no-unused-imports': 'error', // Still enforce unused imports
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all', // Check for unused variables (excluding function params)
          varsIgnorePattern: '^_',
          args: 'none', // Ignore unused function parameters
          argsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
        vi: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
];