module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  env: { node: true, es6: true },
  parserOptions: { ecmaVersion: 2020, sourceType: 'module' },
  ignorePatterns: ['out/**', 'node_modules/**'],
  overrides: [
    {
      files: ['src/**/*.ts'],
      rules: {
        curly: ['error', 'all'],
        eqeqeq: 'warn',
        'no-throw-literal': 'warn',
        semi: 'warn',
      },
    },
  ],
};