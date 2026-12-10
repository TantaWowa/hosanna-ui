import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('native fixture prepares without shape compiler dependencies or image assets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'native-button-fixture-'));
  try {
    const inputs = ['generate-native-fixture.mjs', 'shadow-effect-fixtures.mjs', 'shadow-source.json'];
    for (const name of inputs) await copyFile(new URL(name, import.meta.url), join(directory, name));
    await mkdir(join(directory, 'app'));
    execFileSync(process.execPath, ['generate-native-fixture.mjs'], { cwd: directory });
    assert.deepEqual(await readdir(join(directory, 'app')), ['native-shadows.json']);
    const native = JSON.parse(await readFile(join(directory, 'app/native-shadows.json'), 'utf8'));
    const source = JSON.parse(await readFile(join(directory, 'shadow-source.json'), 'utf8'));
    assert.equal(native.presets.length, source.presets.length);
    function inspect(value) {
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        assert(!['compiled', 'uri', 'maskUri', 'icon', 'mask'].includes(key), `Asset dependency: ${key}`);
        inspect(child);
      }
    }
    inspect(native);
    native.presets.forEach((preset, index) => {
      assert.equal(preset.id, source.presets[index].id);
      for (const key of ['width', 'height', 'cornerRadius', 'fillColor', 'strokeColor', 'strokeWidth']) {
        assert.equal(preset.surface[key], source.presets[index].surface[key], `${preset.id}: ${key}`);
      }
    });
    assert.equal(native.presets.find(preset => preset.id === 'offer-arrow-button').nativeArrow, true);
    assert.equal(native.presets.find(preset => preset.id === 'watch-full-video-dark-pill').outerShadows.length, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
