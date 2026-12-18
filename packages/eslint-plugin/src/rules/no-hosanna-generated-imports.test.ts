import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import parser from '@typescript-eslint/parser';
import rule from './no-hosanna-generated-imports';

function lint(code: string) {
  return new Linter().verify(code, [{
    languageOptions: { parser },
    plugins: { hosanna: { rules: { 'no-hosanna-generated-imports': rule } } },
    rules: { 'hosanna/no-hosanna-generated-imports': 'error' },
  }]);
}

describe('no-hosanna-generated-imports', () => {
  it.each([
    "import { Button } from '@hs-src/hosanna-ui/views/controls/Button';",
    "import { Component } from 'react';",
    "import fs from 'fs';",
    "import { SomeUtil } from './utils/some-util';",
    "import type { ButtonProps } from '../types/button';",
    "import { AsyncManager } from '@hs-generated-async/AysyncManager';",
    "import { Counter } from '@hs-generated/solid/Counter';",
  ])('allows %s', code => {
    expect(lint(code)).toEqual([]);
  });

  it.each([
    "import { ButtonViewStruct } from '@hs-generated/hosanna-ui/views/controls/Button/Button-generated-struct';",
    "import { SomeStruct } from './my-generated-struct-file';",
    "import type { GeneratedType } from '@hs-generated/types/generated-types';",
    "import { CounterStruct } from '@hs-generated/solid/Counter-generated-struct';",
    "import { Counter } from '@hs-generated/solid-private/Counter';",
  ])('rejects %s', code => {
    expect(lint(code)).toMatchObject([{ messageId: 'noGeneratedImports' }]);
  });
});
