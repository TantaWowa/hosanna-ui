import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const bindings = manifest.hosannaSolid.bindings;

function values(program, file) {
  const checker = program.getTypeChecker();
  const module = checker.getSymbolAtLocation(program.getSourceFile(file));
  return checker.getExportsOfModule(module)
    .filter(symbol => symbol.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Alias))
    .map(symbol => symbol.name).sort();
}

test('each public value declares one binding, including re-exported declarations', () => {
  const entry = resolve(manifest.types);
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, types: [],
  });
  assert.deepEqual(values(program, entry), Object.keys(bindings).sort());
  assert.equal(new Set(Object.keys(bindings).map(key => key.toLowerCase())).size, Object.keys(bindings).length);
});

for (const [label, root] of [['workspace', '../../src'], ['installed', 'node_modules/@tantawowa/hosanna-ui/src']]) {
  test('all bindings exist in the ' + label + ' framework', () => {
    const targets = Object.entries(bindings).map(([name, target]) => {
      assert.match(target, /^@hs-src\/hosanna-solid\/[\w-]+(?:#[a-zA-Z_]\w*)?$/);
      const [module, exported = name] = target.split('#');
      const file = resolve(root, module.slice('@hs-src/'.length) + '.ts');
      assert.ok(existsSync(file), target);
      return { file, exported, name };
    });
    const files = [...new Set(targets.map(({ file }) => file))];
    const program = ts.createProgram(files, { noLib: true, noResolve: true, types: [] });
    for (const { file, exported, name } of targets) {
      assert.ok(values(program, file).includes(exported), name + ' requires ' + bindings[name]);
    }
  });
}

test('the app can resolve the Roku JSX, grid and Hermes tools from one install', () => {
  for (const name of ['solid', 'components', 'navigation', 'interfaces', 'rsg-ts', 'flex-grid', 'tooling']) {
    const pkg = '@roku-sdk/' + name;
    const dependency = JSON.parse(readFileSync('node_modules/' + pkg + '/package.json', 'utf8'));
    assert.equal(dependency.version, manifest.dependencies[pkg], pkg);
  }
  assert.ok(existsSync('node_modules/.bin/rk'));
});
