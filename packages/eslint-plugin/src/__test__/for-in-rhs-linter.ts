import { join } from 'node:path';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import node from '../rules/no-for-in-over-scenegraph-node';
import unsupported from '../rules/no-for-in-unsupported-rhs';

const root = join(__dirname, '../..');

export function lintForIn(code: string, typed = true) {
  const messages = new Linter({ cwd: root }).verify(code, [{
    files: ['**/*.ts'],
    languageOptions: {
      parser,
      parserOptions: typed ? { tsconfigRootDir: root, projectService: { allowDefaultProject: ['iteration.ts'] } } : {},
    },
    plugins: { hosanna: { rules: { node, unsupported } } },
    rules: { 'hosanna/node': 'warn', 'hosanna/unsupported': 'warn' },
  }], { filename: 'iteration.ts' });
  return messages.map(({ messageId, line, severity }) => [messageId, line, severity]);
}
