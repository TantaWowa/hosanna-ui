import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { checkedPath } from './input';

// HSC also uses its generated bridge files as static inputs. Keep the
// project's output intact and point those copies at this build's components.
// The temporary config is one directory below the app, like platforms/.
export function isolatedConfig(cwd: string, file: string, output: string) {
  const config = readSimulatorConfig(cwd, file);
  const original = resolve(cwd, 'platforms/roku/src/components');
  for (const rule of config.staticFiles ?? []) {
    if (typeof rule.src !== 'string') continue;
    const name = relative(original, resolve(cwd, rule.src));
    if (/^hs_bridge_\w+\.brs$/.test(name)) rule.src = join(output, name);
  }
  config.outDir = output;
  return config;
}

export function readSimulatorConfig(cwd: string, file: string) {
  const config = JSON.parse(readFileSync(join(cwd, checkedPath(cwd, resolve(cwd, file))), 'utf8'));
  const original = resolve(cwd, 'platforms/roku/src/components');
  if (config.cwd !== '..' || config.rootDir !== '..' || resolve(cwd, config.outDir) !== original)
    throw Error('Expected the app starter Roku layout. Use hst preview with the staged manifest for custom builds.');
  return config;
}
