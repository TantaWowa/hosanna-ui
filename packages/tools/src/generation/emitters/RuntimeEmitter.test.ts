import { expect, it } from 'vitest';
import { RuntimeEmitter } from './RuntimeEmitter';
import { ImportOrigin } from '../import-utils';
import { OutputLocator } from '../OutputLocator';
import { GenerationMode, ViewIR } from '../struct-generator';

it('emits extensionless implementation imports accepted by TypeScript compilation', () => {
  const ir: ViewIR = {
    viewName: 'Proof', className: 'ProofView', isAggregate: false,
    importFileName: './Proof', stateFields: [],
    classDeclarationLocation: { line: 1, column: 1 }, usedImports: new Map(),
    exportedTypes: new Set(), typeParams: [], sourceAbsPath: '/app/src/views/Proof.ts',
  };
  const locator = new OutputLocator({ namespaces: { app: '/app/src' },
    out: { runtime: '/app/src-generated/runtime', types: '/app/src-generated/types' } });
  const text = new RuntimeEmitter().emit(ir, locator, { mode: GenerationMode.Runtime })[0].contents;
  expect(text).toContain("import { ProofView } from '@hs-src/views/Proof';");
  expect(text).not.toMatch(/from ['"][^'"]+\.ts['"]/);
});

it('imports a parent event used by a child state field from the source module', () => {
  const locator = new OutputLocator({ namespaces: { app: '/app/src' },
    out: { runtime: '/app/src-generated/runtime', types: '/app/src-generated/types' } });
  const ir: ViewIR = {
    viewName: 'Detail', className: 'DetailView', isAggregate: false,
    importFileName: './Detail', sourceAbsPath: '/app/src/views/Detail.ts', typeParams: [],
    classDeclarationLocation: { line: 1, column: 1 }, exportedTypes: new Set(),
    parent: { baseStructClassName: 'PanelViewStruct', baseStateInterfaceName: 'PanelState',
      sourceFilePath: '/app/src/views/Panel.ts', structImportPath: './Panel-generated-struct',
      stateImportPath: './Panel-generated-struct' },
    usedImports: new Map([['DismissEvent', { typeName: 'DismissEvent', path: './Panel', origin: ImportOrigin.Source }]]),
    stateFields: [{ name: 'onDismiss', type: '(event: DismissEvent) => void', sourceLocation: { line: 2, column: 1 } }],
  };
  const text = new RuntimeEmitter().emit(ir, locator, { mode: GenerationMode.Runtime })[0].contents;
  expect(text).toContain("import { DismissEvent } from '@hs-src/views/Panel';");
  expect(text).not.toContain("import { DismissEvent } from './Panel-generated-struct';");
});
