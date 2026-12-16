// This build runs only for the live Hermes experiment. The HSC application
// and Task have already been compiled from the unmodified source tree.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import ts from 'typescript';
import { prepareNavigation } from './prepare-navigation.mjs';

// These standalone hosts use local files and embed their configuration.
// The regular initializer also imports unrelated features. Keep their service
// registrations, but fail explicitly if a screen tries to start one.
const excluded = [
  'lib/debugger/(?:MCP)?RemoteDebugClient', 'lib/debug-overlay/HosannaDebugOverlay',
  'lib/app-debug-utils', 'lib/rive/RiveManager', 'lib/AppConfigAssetBundles',
  'lib/ConfigurationValidator', 'lib/assets/AssetBundleManager', 'lib/images/ImageCacher',
  'lib/video/ThumbnailManager', 'lib/video/live-playlist/LivePlaylistManager',
  'views/toasts/ToastManager', 'views/dialogs/DialogManager', 'views/aggregate-views/NavController',
];
const unavailable = new RegExp('/hosanna-ui/(?:' + excluded.join('|') + ')\\.ts$');
const liveHost = {
  name: 'live-host',
  setup(builder) {
    // The command implementations and their registry live exclusively in
    // AsyncManagerTask. BaseApp also imports that registry for full startup.
    // This host never initializes a command executor in the JS runtime.
    builder.onResolve({ filter: /^@hs-generated-async\/AsyncManager-generated-map$/ }, ({path}) =>
      ({ path, namespace: 'task-only' }));
    builder.onLoad({ filter: /.*/, namespace: 'task-only' }, () => ({
      loader: 'ts',
      contents: `export function __hosanna_integrateGeneratedInfo() {
        throw new Error("Only the HSC Task can install command handlers");
      }`,
    }));
    builder.onLoad({ filter: unavailable }, async ({ path: file }) => {
      const module = ts.createSourceFile(file, await readFile(file, 'utf8'), ts.ScriptTarget.Latest);
      const enums = module.statements.filter(ts.isEnumDeclaration).map(s => s.getText(module)).join('\n');
      const exports = module.statements
        .filter(s => (ts.isClassDeclaration(s) || ts.isFunctionDeclaration(s)) &&
          s.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword))
        .map(s => 'unsupported as ' + s.name.text);
      const message = path.basename(file) + ' is unavailable in the live Hermes host';
      return { loader: 'ts', contents: `${enums}
        function unsupported() { throw new Error(${JSON.stringify(message)}); }
        export { ${exports.join(', ')} };` };
    });
  },
};

// In the flat bundle every lazy function shares a scope with hundreds of
// variables. Have TypeScript emit those bindings as properties of one private
// namespace. It resolves references, including shadowed locals, for us.
export async function bundleScreen(options) {
  const { outputFiles } = await build({
    ...options, plugins: [liveHost], write: false, bundle: true, format: 'esm',
    keepNames: true, minifySyntax: true, target: 'es2020', supported: { 'import-meta': true },
    pure: ['console.debug', 'console.info', 'console.time', 'console.timeEnd', 'console.log'],
  });
  const file = prepareNavigation(ts.createSourceFile('screen.js', outputFiles[0].text, ts.ScriptTarget.ES2020));
  // A bare callback must stay a bare call. Moving it onto an object would
  // make that object its receiver. Leave those few variables local.
  const called = new Set();
  function visit(node) {
    if (ts.isCallExpression(node) || ts.isTaggedTemplateExpression(node)) {
      let callee = ts.isCallExpression(node) ? node.expression : node.tag;
      while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      if (ts.isIdentifier(callee)) called.add(callee.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  const names = [];
  const entry = [];
  const body = [];
  for (const stmt of file.statements) {
    if (ts.isExportDeclaration(stmt)) {
      if (stmt.moduleSpecifier || !stmt.exportClause || !ts.isNamedExports(stmt.exportClause)) {
        throw new Error('Expected named exports in the bundled screen');
      }
      for (const item of stmt.exportClause.elements) {
        names.push(item.name.text);
        entry.push(item.name.text + ': ' + (item.propertyName ?? item.name).text);
      }
    } else {
      const expose = ts.isVariableStatement(stmt) &&
        stmt.declarationList.declarations.every(d => ts.isIdentifier(d.name) && !called.has(d.name.text));
      body.push((expose ? 'export ' : '') + stmt.getText(file));
    }
  }
  const result = ts.transpileModule(`namespace LiveBindings {
    ${body.join('\n')}
    export const __entry = { ${entry.join(', ')} };
  }
  export const { ${names.join(', ')} } = LiveBindings.__entry;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, removeComments: true },
    reportDiagnostics: true,
  });
  if (result.diagnostics?.length) throw new Error(result.diagnostics[0].messageText);
  return { source: result.outputText };
}
