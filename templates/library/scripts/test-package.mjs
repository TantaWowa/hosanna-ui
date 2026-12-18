import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const name = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).name;
const temporary = mkdtempSync(join(tmpdir(), 'hosanna-library-consumer-'));
const compilerArg = process.argv.indexOf('--compiler');
const compiler = compilerArg === -1 ? undefined : process.argv[compilerArg + 1];
if (compilerArg !== -1 && !compiler) throw new Error('--compiler requires the path to an installed hsc executable.');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
try {
  const packed = JSON.parse(execFileSync(npm, ['pack', '--json', '--pack-destination', temporary], { cwd: root, encoding: 'utf8' }));
  assert.ok(packed[0].files.some(file => file.path === 'LICENSE-HOSANNA-STARTER.txt'), 'The package must include the starter notice.');
  assert.ok(packed[0].files.every(file => !/\.test\.ts$/.test(file.path)), 'The published package must exclude tests.');
  writeFileSync(join(temporary, 'package.json'), JSON.stringify({ private: true }));
  execFileSync(npm, ['install', '--ignore-scripts', '--no-audit', '--no-fund', join(temporary, packed[0].filename)], { cwd: temporary, stdio: 'inherit' });
  const require = createRequire(join(temporary, 'consumer.cjs'));
  const { CounterService } = require(name);
  const counter = new CounterService();
  assert.equal(counter.increment(), 1);
  assert.equal(counter.increment(), 2);
  counter.reset();
  assert.equal(counter.getCount(), 0);
  assert.equal(new CounterService().getCount(), 0);

  writeFileSync(join(temporary, 'consumer.ts'), `import { CounterService } from '${name}/source';
const value: number = new CounterService().increment();
void value;
`);
  execFileSync(process.execPath, [resolve(root, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--target', 'ES2020', '--module', 'ESNext', '--moduleResolution', 'bundler', '--skipLibCheck', 'consumer.ts'], { cwd: temporary, stdio: 'inherit' });
  if (compiler) {
    // Install this library's SDK version, then integrate it through HST.
    execFileSync(npm, ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--install-links', resolve(root, 'node_modules/@tantawowa/hosanna-ui')], { cwd: temporary, stdio: 'inherit' });
    execFileSync(process.execPath, [resolve(root, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js'), 'sdk:install'], { cwd: temporary, stdio: 'inherit' });
    mkdirSync(join(temporary, 'src/library-dependencies'), { recursive: true });
    symlinkSync(`../../node_modules/${name}/src`, join(temporary, 'src/library-dependencies/shared'), 'dir');
    mkdirSync(join(temporary, 'src/consumer'), { recursive: true });
    writeFileSync(join(temporary, 'src/consumer/CounterConsumer.ts'), `import { CounterService } from '@hs-src/library-dependencies/shared';
import { node } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
interface ICounterConsumer extends ISGNNode { probe(): number; }
@node('CounterConsumer', 'Node')
export class CounterConsumer extends HsSGNode<ICounterConsumer> {
  probe(): number {
    const counter = new CounterService();
    counter.increment();
    return counter.increment();
  }
}
`);
    writeFileSync(join(temporary, 'tsconfig.roku.json'), JSON.stringify({
      compilerOptions: {
        target: 'ES2020', module: 'CommonJS', noEmit: true, experimentalDecorators: true,
        skipLibCheck: true, strict: true, baseUrl: '.', paths: { '@hs-src/*': ['./src/*'] },
      },
      include: ['src/consumer/**/*.ts', 'src/library-dependencies/**/*.ts', 'src/hosanna-ui/globals.d.ts'],
      exclude: ['**/*.test.ts'],
    }));
    mkdirSync(join(temporary, 'platforms'));
    writeFileSync(join(temporary, 'platforms/hsconfig-roku.json'), JSON.stringify({
      isVirtualBuild: false, isWritingFiles: true, generateReflectionData: true,
      libraryMode: 'standalone', libraryName: 'LibraryConsumer', libraryVersion: '0.1.0', includeHosannaCore: false,
      outDir: './dist/components', tsConfig: './tsconfig.roku.json', rootDir: '..', cwd: '..',
      files: ['src/hosanna-bridge-lib/decorators.ts', 'src/hosanna-bridge-lib/node-library.ts', 'src/hosanna-bridge-targets/common/sg-api.ts', 'src/consumer/**/*.ts', 'src/library-dependencies/**/*.ts'],
      excludedFiles: ['**/*.test.ts', 'src/hosanna-ui/**', 'src/hosanna-list/**', 'node_modules/**'],
      sourceGenerationOptions: { platform: 'roku', sourceMode: 'bundle', bundlePath: '', bundleFileTemplate: 'source_${index}.brs' },
      buildFlags: { ROKU: true, WEB: false, DEV: true },
    }));
    execFileSync(resolve(compiler), ['--project', 'platforms/hsconfig-roku.json'], { cwd: temporary, stdio: 'inherit' });
    const output = readFileSync(join(temporary, 'dist/components/source_0.brs'), 'utf8');
    assert.match(output, /module\.CounterService = function/, 'Roku output must contain the installed library implementation.');
    const definitions = new Set([...output.matchAll(/function\s+(__hs_m_\w+)\(/g)].map(match => match[1]));
    for (const [, reference] of output.matchAll(/(__hs_m_\w+)\(\)/g)) {
      assert.ok(definitions.has(reference), `Roku output references missing module ${reference}`);
    }
    console.log('Packed library passed the linked-source Roku compiler consumer check.');
  }
  console.log('Packed library passed JavaScript execution and TypeScript source-consumer checks.');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
