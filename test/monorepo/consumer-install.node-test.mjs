import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const names = {
  tools: '@tantawowa/hosanna-tools',
  'eslint-plugin': '@tantawowa/hosanna-eslint-plugin',
  'supported-apis': '@tantawowa/hosanna-supported-apis',
};

function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'hosanna consumer packages '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = path.join(root, 'scripts/monorepo.mjs');
  write(script, fs.readFileSync(new URL('../../scripts/monorepo.mjs', import.meta.url)));
  write(path.join(root, 'monorepo.json'), JSON.stringify({ packages: Object.entries(names).map(([id, name]) => ({
    id, name, kind: 'npm', path: `packages/${id}`,
  })) }));
  for (const [id, name] of Object.entries(names)) {
    const directory = path.join(root, 'packages', id);
    write(path.join(directory, 'package.json'), JSON.stringify({
      name, version: '1.0.0', main: 'dist/index.js', files: ['dist'],
      ...(id === 'tools' ? {
        bin: { hst: 'dist/cli.js', 'hosanna-mcp': 'dist/mcp.js' },
        peerDependencies: { 'fixture-peer': '1.0.0' },
        devDependencies: { 'fixture-peer': '1.0.0' },
        scripts: { prepack: 'node prepack.cjs' },
      } : {}),
    }));
    write(path.join(directory, 'dist/index.js'), id === 'tools'
      ? "module.exports = { candidate: true, peer: require('fixture-peer') };\n"
      : "module.exports = 'candidate';\n");
    fs.mkdirSync(path.join(directory, 'node_modules'), { recursive: true });
  }
  const tools = path.join(root, 'packages/tools');
  write(path.join(tools, 'dist/cli.js'), "#!/usr/bin/env node\nconsole.log(require('./index.js').peer);\n");
  write(path.join(tools, 'dist/mcp.js'), "#!/usr/bin/env node\nconsole.log('candidate-mcp');\n");
  write(path.join(tools, 'prepack.cjs'), "require('node:fs').writeFileSync('prepack-ran', 'unexpected');\n");
  write(path.join(tools, 'node_modules/fixture-peer/package.json'), '{"name":"fixture-peer","version":"1.0.0"}');
  write(path.join(tools, 'node_modules/fixture-peer/index.js'), "module.exports = 'tools-private-peer';\n");
  const peer = path.join(root, 'host-peer');
  write(path.join(peer, 'package.json'), '{"name":"fixture-peer","version":"1.0.0"}');
  write(path.join(peer, 'index.js'), "module.exports = 'consumer-peer';\n");
  for (const id of ['eslint-plugin', 'supported-apis']) {
    write(path.join(root, 'published', id, 'package.json'), JSON.stringify({ name: names[id], version: '1.0.0' }));
    write(path.join(root, 'published', id, 'index.js'), "module.exports = 'published';\n");
  }
  const consumers = new Map();
  const consumer = (directory) => {
    const files = {
      'package.json': `${JSON.stringify({
        name: 'fixture-consumer', version: '1.0.0', private: true,
        dependencies: {
          [names.tools]: '1.0.0',
          'fixture-peer': `file:${peer}`,
          ...Object.fromEntries(['eslint-plugin', 'supported-apis'].map((id) => [names[id], `file:${path.join(root, 'published', id)}`])),
        },
      }, null, 4)}\n`,
      'package-lock.json': '{ "name": "fixture-consumer", "lockfileVersion": 3, "packages": {} }\n',
    };
    for (const [name, bytes] of Object.entries(files)) write(path.join(directory, name), bytes);
    fs.mkdirSync(path.join(directory, 'node_modules/@tantawowa'), { recursive: true });
    fs.mkdirSync(path.join(directory, 'node_modules/.bin'), { recursive: true });
    fs.symlinkSync(tools, path.join(directory, 'node_modules', names.tools), 'dir');
    fs.symlinkSync('../@tantawowa/hosanna-tools/dist/cli.js', path.join(directory, 'node_modules/.bin/hst'));
    consumers.set(directory, files);
    return directory;
  };
  const verify = (directory) => {
    const require = createRequire(path.join(directory, 'package.json'));
    const installed = path.join(directory, 'node_modules', names.tools);
    assert.equal(fs.lstatSync(installed).isSymbolicLink(), false);
    assert.deepEqual(require(names.tools), { candidate: true, peer: 'consumer-peer' });
    const packageRequire = createRequire(require.resolve(`${names.tools}/package.json`));
    assert.equal(packageRequire.resolve('fixture-peer'), require.resolve('fixture-peer'));
    for (const [binary, entry] of [['hst', 'cli.js'], ['hosanna-mcp', 'mcp.js']]) {
      const executable = path.join(directory, 'node_modules/.bin', binary);
      assert.equal(fs.realpathSync(executable), fs.realpathSync(path.join(installed, 'dist', entry)));
      fs.accessSync(executable, fs.constants.X_OK);
      const result = spawnSync(executable, { cwd: directory, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), binary === 'hst' ? 'consumer-peer' : 'candidate-mcp');
    }
    for (const id of ['eslint-plugin', 'supported-apis']) {
      assert.equal(fs.realpathSync(path.join(directory, 'node_modules', names[id])),
        fs.realpathSync(path.join(root, 'packages', id)));
    }
    for (const [name, bytes] of Object.entries(consumers.get(directory))) {
      assert.equal(fs.readFileSync(path.join(directory, name), 'utf8'), bytes, `${name} must be unchanged`);
    }
    assert.equal(fs.existsSync(path.join(tools, 'prepack-ran')), false);
    assert.deepEqual(fs.readdirSync(path.join(root, 'artifacts/monorepo-consumers/tools')), []);
  };
  const environment = { ...process.env, npm_config_offline: 'true', HUSKY: '0' };
  const invoke = (args) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: root, env: environment, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  };
  return { root, script, consumer, verify, invoke, environment };
}

test('packed tools use consumer peers, preserve manifests, and restore candidate dependency links', (t) => {
  const f = fixture(t);
  const consumer = f.consumer(path.join(f.root, 'app'));
  f.invoke(['link-consumer', consumer]);
  f.verify(consumer);
  // SDK dependency reconciliation can restore the published tools. A second
  // installation must still restore the exact candidate and its executables.
  fs.rmSync(path.join(consumer, 'node_modules', names.tools), { recursive: true });
  f.invoke(['link-consumer', consumer]);
  f.verify(consumer);
});

test('framework bootstrap linking installs tools with the framework peer runtime', (t) => {
  const f = fixture(t);
  f.consumer(f.root);
  f.invoke(['link-framework']);
  f.verify(f.root);
});

test('failed consumer installation cleans its archive and leaves manifests unchanged', (t) => {
  const f = fixture(t);
  const consumer = f.consumer(path.join(f.root, 'app'));
  const files = ['package.json', 'package-lock.json'].map((name) => [name, fs.readFileSync(path.join(consumer, name))]);
  fs.rmSync(path.join(f.root, 'host-peer'), { recursive: true });
  assert.throws(() => f.invoke(['link-consumer', consumer]), /ENOENT|ERESOLVE/);
  for (const [name, bytes] of files) assert.deepEqual(fs.readFileSync(path.join(consumer, name)), bytes);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'artifacts/monorepo-consumers/tools')), []);
});

test('candidate installation reads the consumer lock to retain unrelated pinned dependencies', (t) => {
  const f = fixture(t);
  const consumer = f.consumer(path.join(f.root, 'app'));
  const dependency = path.join(f.root, 'locked-dependency');
  write(path.join(dependency, 'package.json'), JSON.stringify({ name: 'fixture-locked-dependency', version: '1.0.0' }));
  write(path.join(dependency, 'index.js'), "module.exports = 'locked';\n");
  const pack = spawnSync('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', f.root], {
    cwd: dependency, env: f.environment, encoding: 'utf8',
  });
  assert.equal(pack.status, 0, pack.stderr);
  const [artifact] = JSON.parse(pack.stdout);
  const manifest = JSON.parse(fs.readFileSync(path.join(consumer, 'package.json'), 'utf8'));
  manifest.dependencies['fixture-locked-dependency'] = '^1.0.0';
  write(path.join(consumer, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  write(path.join(consumer, 'package-lock.json'), JSON.stringify({
    name: manifest.name, version: manifest.version, lockfileVersion: 3,
    packages: {
      '': { name: manifest.name, version: manifest.version, dependencies: manifest.dependencies },
      'node_modules/fixture-locked-dependency': {
        version: '1.0.0', resolved: `file:${path.join(f.root, artifact.filename)}`, integrity: artifact.integrity,
      },
    },
  }));
  const files = ['package.json', 'package-lock.json'].map((name) => [name, fs.readFileSync(path.join(consumer, name))]);
  // There is no installed copy or registry cache entry. Ignoring the lock
  // would request this fake package from the registry and fail offline.
  f.invoke(['link-consumer', consumer]);
  const installed = JSON.parse(fs.readFileSync(path.join(consumer, 'node_modules/fixture-locked-dependency/package.json'), 'utf8'));
  assert.equal(installed.version, '1.0.0');
  for (const [name, bytes] of files) assert.deepEqual(fs.readFileSync(path.join(consumer, name)), bytes);
});

test('concurrent consumer installations use isolated archives and clean their temporary directories', async (t) => {
  const f = fixture(t);
  const consumers = ['first', 'second'].map((name) => f.consumer(path.join(f.root, name)));
  await Promise.all(consumers.map((consumer) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [f.script, 'link-consumer', consumer], {
      cwd: f.root, env: f.environment, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (data) => { output += data; });
    child.stderr.on('data', (data) => { output += data; });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(output)));
  })));
  consumers.forEach(f.verify);
});
