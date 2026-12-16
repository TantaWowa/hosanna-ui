// This file is loaded only by the external, opt-in hardware experiment.
// Use the source and assets from the existing Roku sample screens.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const screens = ['BaseExampleScreen', 'collection-view/CollectionViewMixedCellStyleKeysRig',
  'collection-view/CollectionViewVerticalStickyFocusRectRig', 'collection-view/CollectionViewRepeatFocusHandoverRig'];

export async function stageSamples(checkout, dir) {
  const hsc = path.join(dir, 'hsc');
  const manifest = {};
  const files = new Map();
  const read = async relative => {
    const data = await readFile(path.join(checkout, relative));
    manifest[relative] = createHash('sha256').update(data).digest('hex');
    return data;
  };
  const inputs = [];
  for (const screen of screens) {
    const file = 'src/hosanna-ui-examples/rigs/' + screen + '.ts';
    const data = await read(file);
    await mkdir(path.dirname(path.join(hsc, file)), {recursive: true});
    await writeFile(path.join(hsc, file), data);
    inputs.push(data.toString());
  }
  const config = JSON.parse(await read('assets/meta/app.config.json'));
  const select = (obj, ...keys) => Object.fromEntries(keys.map(key => {
    if (!(key in obj)) throw new Error('Missing sample configuration ' + key);
    return [key, obj[key]];
  }));
  const { regular } = config.rows;
  const settings = {
    app: { language: 'en' },
    nodePoolPristineDefaults: config.nodePoolPristineDefaults,
    theme: select(config.theme, 'colors', 'fonts'),
    rows: { regular: select(regular, 'focusSettings', 'headerSettings', 'contentOffset', 'cellSize',
      'height', 'spacing', 'screenPosition', 'cellSettingsKey') },
    headerComponents: select(config.headerComponents, 'withBackground', 'supplementaryViewSample'),
    cells: select(config.cells, 'mixedRigImageOnly', 'mixedRigImageAndText', 'mixedRigTextOnly',
      'mixedFocusRigRailLinkButton', 'regular', 'focusTransitionRig', 'backgroundPlaceholderUri'),
    controls: { Button: select(config.controls.Button, 'default'), ComboBox: select(config.controls.ComboBox, 'default') },
  };
  inputs.push(JSON.stringify(settings));
  for (const input of inputs) {
    for (const [, raw] of input.matchAll(/pkg:\/(assets\/[\w./@-]+\.(?:jpg|png|ttf))/g)) {
      if (raw.includes('..')) throw new Error('Invalid asset path');
      const relative = raw.replace('@res', '-fhd');
      if (!files.has(relative)) files.set(relative, await read(relative));
    }
  }
  const target = path.join(hsc, 'src/live');
  await cp(path.join(import.meta.dirname, 'LiveScreen.ts'), path.join(target, 'LiveScreen.ts'));
  await writeFile(path.join(target, 'sky.json'), JSON.stringify(settings));
  await writeFile(path.join(dir, 'sample-inputs.json'), JSON.stringify(manifest, undefined, 2));
  return async pkg => {
    for (const [file, data] of files) {
      await mkdir(path.dirname(path.join(pkg, file)), {recursive: true});
      await writeFile(path.join(pkg, file), data);
    }
  };
}
