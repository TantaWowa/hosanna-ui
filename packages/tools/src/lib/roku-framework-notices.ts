import fs from 'fs';
import path from 'path';
import { satisfies } from 'semver';
import { resolveInstalledFramework } from '../updater/npm-framework.js';

/** Package the exact notices from the app's SDK, including npm-linked checkouts. */
export function rokuFrameworkNotices(cwd: string): { src: string; dest: string }[] {
  const framework = resolveInstalledFramework(cwd, { optional: true });
  if (!framework) return [];

  return ['LICENSE', 'NOTICE'].flatMap(name => {
    const src = path.join(framework.packageRoot, name);
    const stat = fs.lstatSync(src, { throwIfNoEntry: false });
    // The public SDK first included NOTICE in 2.6.0. Always retain it when present.
    if (!stat && name === 'NOTICE' && satisfies(framework.version, '>=2.0.0 <2.6.0')) return [];
    if (!stat?.isFile() || !stat.size) {
      throw new Error(`Hosanna UI ${framework.version} needs a non-empty ${name} file at ${src}. Reinstall the SDK before packaging.`);
    }
    return { src, dest: `assets/licenses/hosanna-ui/${name}.txt` };
  });
}
