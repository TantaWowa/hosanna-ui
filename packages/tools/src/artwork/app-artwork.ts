import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import type { HosannaPwaIcon } from '../vite-pwa.js';

export type AppArtworkPlatform = 'browser' | 'roku';

/** Build-time sources. Paths are relative to this manifest, never runtime URLs. */
export interface AppArtworkManifest {
  schemaVersion: 1;
  icon?: string;
  roku?: {
    channel: { hd: string; fhd: string };
    splash?: { sd: string; hd: string; fhd?: string };
  };
  web?: { icon?: string; maskableIcon?: string; favicon?: string; loadingScreen?: { image: string; backgroundColor: string } };
}

export interface PrepareAppArtworkOptions {
  cwd: string;
  app: string;
  platform: AppArtworkPlatform;
  manifest: string;
}

export interface PreparedAppArtwork {
  schemaVersion: 1;
  app: string;
  platform: AppArtworkPlatform;
  manifestPath: string;
  inputHash: string;
  outputDir: string;
  receiptPath: string;
  roku?: { files: Array<{ source: string; path: string }>; manifestValues: Record<string, string> };
  web?: { icons: HosannaPwaIcon[]; favicon?: { source: string; src: string };
    loadingScreen?: { source: string; src: string; backgroundColor: string } };
}

interface ArtworkSource {
  path: string;
  contents: Buffer;
  sha256: string;
}

interface ArtworkImage extends ArtworkSource {
  width: number;
  height: number;
  opaque: boolean;
}

interface ArtworkReceipt {
  schemaVersion: 1;
  recipeVersion: number;
  app: string;
  platform: AppArtworkPlatform;
  inputHash: string;
  sources: Array<{ path: string; sha256: string }>;
  outputs: Array<{ path: string; sha256: string; bytes: number }>;
}

const RECIPE_VERSION = 5;
const PLATFORMS: readonly string[] = ['browser', 'roku'];
const SAFE_APP = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Prepare one selected target without modifying supplied sources. */
export async function prepareAppArtwork(options: PrepareAppArtworkOptions): Promise<PreparedAppArtwork> {
  const cwd = fs.realpathSync(path.resolve(options.cwd));
  if (!SAFE_APP.test(options.app) || options.app === '.' || options.app === '..') {
    throw new Error(`Invalid artwork app key: ${JSON.stringify(options.app)}`);
  }
  if (!PLATFORMS.includes(options.platform)) throw new Error(`Unsupported artwork platform: ${options.platform}`);
  const manifestPath = insideFile(cwd, path.resolve(cwd, options.manifest), 'artwork manifest');
  const context = `Artwork for ${options.app} (${options.platform}), manifest ${manifestPath}`;
  const sources = new Map<string, ArtworkSource>();
  const read = (absolute: string): ArtworkSource => {
    const resolved = insideFile(cwd, absolute, context);
    const cached = sources.get(resolved);
    if (cached) return cached;
    const contents = fs.readFileSync(resolved);
    const source = { path: resolved, contents, sha256: digest(contents) };
    sources.set(resolved, source);
    return source;
  };
  let manifest: AppArtworkManifest;
  try {
    manifest = validateAppArtworkManifest(JSON.parse(read(manifestPath).contents.toString('utf8')));
  } catch (error) {
    throw new Error(`${context}: ${errorMessage(error)}`);
  }
  const image = async (role: string, source: string | undefined, square = false, opaque = false, minimum = 1): Promise<ArtworkImage> => {
    if (!source) throw new Error(`${context}: missing required ${role} source. Add ${role} to the artwork manifest.`);
    let decoded: ArtworkImage;
    try {
      const file = read(path.resolve(path.dirname(manifestPath), source));
      // A full decode catches truncated files that can still supply valid metadata.
      const { info, data } = await sharp(file.contents, { failOn: 'warning' }).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let isOpaque = true;
      for (let offset = 3; offset < data.length; offset += 4) {
        if (data[offset] !== 255) { isOpaque = false; break; }
      }
      decoded = { ...file, width: info.width, height: info.height, opaque: isOpaque };
    } catch (error) {
      throw new Error(`${context}: invalid ${role} source ${source}: ${errorMessage(error)}`);
    }
    if (square && decoded.width !== decoded.height) throw new Error(`${context}: ${role} must be square; got ${decoded.width}x${decoded.height}. Supply the approved composition; artwork preparation does not crop.`);
    if (Math.min(decoded.width, decoded.height) < minimum) throw new Error(`${context}: ${role} must be at least ${minimum}px in each dimension; got ${decoded.width}x${decoded.height}.`);
    if (opaque && !decoded.opaque) throw new Error(`${context}: ${role} must be opaque.`);
    return decoded;
  };

  const images = new Map<string, ArtworkImage>();
  if (options.platform === 'browser') {
    const icon = manifest.web?.icon ?? manifest.icon;
    images.set('icon', await image('web.icon (or icon)', icon, true, false, 512));
    images.set('favicon', await image('web.favicon (or web.icon/icon)', manifest.web?.favicon ?? icon, true, false, 32));
    if (manifest.web?.maskableIcon) images.set('maskable', await image('web.maskableIcon', manifest.web.maskableIcon, true, true, 512));
  } else if (options.platform === 'roku') {
    if (!manifest.roku?.channel?.hd) throw new Error(`${context}: missing required roku.channel.hd source. Supply channel artwork explicitly.`);
    if (!manifest.roku.channel.fhd) throw new Error(`${context}: missing required roku.channel.fhd source. Supply the approved 540x405 channel artwork explicitly.`);
    if (manifest.roku.splash && !manifest.roku.splash.sd) throw new Error(`${context}: missing required roku.splash.sd source. Supply the approved 720x480 splash composition.`);
    for (const role of ['channel', 'splash'] as const) {
      const values = manifest.roku?.[role];
      if (!values) continue;
      const dimensions: Record<string, [number, number]> = role === 'channel'
        ? { hd: [290, 218], fhd: [540, 405] }
        : { sd: [720, 480], hd: [1280, 720], fhd: [1920, 1080] };
      for (const [resolution, [width, height]] of Object.entries(dimensions)) {
        const source = (values as Record<string, string | undefined>)[resolution];
        if (!source) continue;
        const rolePath = `roku.${role}.${resolution}`;
        const decoded = await image(rolePath, source, false, true);
        if (decoded.width !== width || decoded.height !== height) throw new Error(`${context}: ${rolePath} must be exactly ${width}x${height}; got ${decoded.width}x${decoded.height} from ${source}. Supply the approved composition; artwork preparation does not crop.`);
        images.set(`${role}-${resolution}`, decoded);
      }
    }
  }

  const screen = options.platform === 'browser' ? manifest.web?.loadingScreen : undefined;
  if (screen) images.set('launch', await image('web.loadingScreen.image', screen.image));

  const sourceList = [...sources.values()].sort((a, b) => projectRelative(cwd, a.path).localeCompare(projectRelative(cwd, b.path)));
  const inputHash = digest(JSON.stringify({
    recipeVersion: RECIPE_VERSION, app: options.app, platform: options.platform,
    sources: sourceList.map(source => ({ path: projectRelative(cwd, source.path), sha256: source.sha256 })),
  }));
  const outputDir = path.join(cwd, '.hosanna-tools/artwork', options.app, options.platform, inputHash);
  ensureOutputParents(cwd, outputDir);
  const result = resultFor(cwd, options, manifestPath, inputHash, outputDir, images, screen?.backgroundColor);
  if (validReceipt(outputDir, inputHash)) return result;
  const temporary = fs.mkdtempSync(path.join(path.dirname(outputDir), '.prepare-'));
  try {
    const write = (relative: string, contents: string | Buffer) => {
      const destination = path.join(temporary, relative);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, contents);
    };
    const png = async (role: string, relative: string, width?: number, height = width, opaque = false) => {
      const source = images.get(role)!;
      let raster = sharp(source.contents, { failOn: 'warning' });
      if (width !== undefined) raster = raster.resize(width, height, { fit: 'fill' }); // callers validate matching aspect first
      if (opaque) raster = raster.removeAlpha();
      write(relative, await raster.png().toBuffer());
    };
    if (result.web) {
      await png('icon', 'web/icon-192.png', 192);
      await png('icon', 'web/icon-512.png', 512);
      await png('favicon', 'web/favicon-32.png', 32);
      if (images.has('maskable')) await png('maskable', 'web/icon-maskable-512.png', 512, 512, true);
    } else if (result.roku) {
      for (const key of images.keys()) await png(key, `roku/images/${key}.png`, undefined, undefined, true);
    }
    if (result.web?.loadingScreen) await png('launch', 'web/loading-screen.png');
    const receipt: ArtworkReceipt = {
      schemaVersion: 1, recipeVersion: RECIPE_VERSION, app: options.app, platform: options.platform, inputHash,
      sources: sourceList.map(source => ({ path: projectRelative(cwd, source.path), sha256: source.sha256 })),
      outputs: filesIn(temporary).map(file => {
        const contents = fs.readFileSync(file);
        return { path: projectRelative(temporary, file), sha256: digest(contents), bytes: contents.length };
      }),
    };
    write('receipt.json', json(receipt));
    // Never expose an incomplete directory. A concurrent identical preparation can win.
    if (fs.existsSync(outputDir)) {
      if (validReceipt(outputDir, inputHash)) return result;
      fs.rmSync(outputDir, { recursive: true, force: true });
    }
    try { fs.renameSync(temporary, outputDir); } catch (error) {
      if (!validReceipt(outputDir, inputHash)) throw error;
    }
    return result;
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

function resultFor(cwd: string, options: PrepareAppArtworkOptions, manifestPath: string, inputHash: string, outputDir: string, images: Map<string, ArtworkImage>, backgroundColor?: string): PreparedAppArtwork {
  const result: PreparedAppArtwork = { schemaVersion: 1, app: options.app, platform: options.platform, manifestPath, inputHash, outputDir, receiptPath: path.join(outputDir, 'receipt.json') };
  if (options.platform === 'browser') {
    const publicRoot = `/_hosanna/artwork/${options.app}/${inputHash}`;
    const icon = (filename: string, size: number, purpose: string): HosannaPwaIcon => ({ source: projectRelative(cwd, path.join(outputDir, 'web', filename)), src: `${publicRoot}/${filename}`, sizes: `${size}x${size}`, type: 'image/png', purpose });
    result.web = {
      icons: [icon('icon-192.png', 192, 'any'), icon('icon-512.png', 512, 'any'),
        ...(images.has('maskable') ? [icon('icon-maskable-512.png', 512, 'maskable')] : [])],
      favicon: { source: projectRelative(cwd, path.join(outputDir, 'web/favicon-32.png')), src: `${publicRoot}/favicon-32.png` },
      ...(backgroundColor ? { loadingScreen: { source: projectRelative(cwd, path.join(outputDir, 'web/loading-screen.png')), src: `${publicRoot}/loading-screen.png`, backgroundColor } } : {}),
    };
  } else {
    const files: NonNullable<PreparedAppArtwork['roku']>['files'] = [];
    const manifestValues: Record<string, string> = {};
    for (const key of images.keys()) {
      const [role, resolution] = key.split('-');
      const packagePath = `images/hst-artwork/${options.app}/${inputHash}/${key}.png`;
      files.push({ source: path.join(outputDir, 'roku/images', `${key}.png`), path: packagePath });
      manifestValues[`${role === 'channel' ? 'mm_icon_focus' : 'splash_screen'}_${resolution}`] = `pkg:/${packagePath}`;
    }
    result.roku = { files, manifestValues };
  }
  return result;
}

/** Validate the generic local manifest shape before an app-owned downloader activates it. */
export function validateAppArtworkManifest(value: unknown): AppArtworkManifest {
  const object = checkedObject(value, 'manifest', ['schemaVersion', 'icon', 'roku', 'web']);
  if (object.schemaVersion !== 1) throw new Error('schemaVersion must be 1.');
  checkSource(object, 'icon', 'icon');
  for (const [section, fields] of Object.entries({ roku: ['channel', 'splash'], web: ['icon', 'maskableIcon', 'favicon', 'loadingScreen'] })) {
    if (object[section] === undefined) continue;
    const values = checkedObject(object[section], section, fields);
    for (const field of fields) {
      if (field === 'loadingScreen') {
        if (values[field] === undefined) continue;
        const screen = checkedObject(values[field], 'web.loadingScreen', ['image', 'backgroundColor']);
        checkSource(screen, 'image', 'web.loadingScreen.image');
        if (!screen.image) throw new Error('web.loadingScreen.image is required.');
        if (typeof screen.backgroundColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(screen.backgroundColor)) throw new Error('web.loadingScreen.backgroundColor must be an opaque #RRGGBB color.');
      } else if (section === 'roku') {
        if (values[field] === undefined) continue;
        const resolutions = checkedObject(values[field], `roku.${field}`, field === 'channel' ? ['hd', 'fhd'] : ['sd', 'hd', 'fhd']);
        for (const resolution of ['sd', 'hd', 'fhd']) checkSource(resolutions, resolution, `roku.${field}.${resolution}`);
        if (!resolutions.hd) throw new Error(`roku.${field}.hd is required when ${field} is configured.`);
      } else checkSource(values, field, `${section}.${field}`);
    }
  }
  return object as unknown as AppArtworkManifest;
}

function checkedObject(value: unknown, label: string, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  for (const key of Object.keys(value)) if (!keys.includes(key)) throw new Error(`Unknown artwork field: ${label}.${key}`);
  return value as Record<string, unknown>;
}

function checkSource(object: Record<string, unknown>, key: string, label: string): void {
  const value = object[key];
  if (value === undefined) return;
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.includes('\0') || /^(?:[a-z]+:|\/|\\)/i.test(value)) throw new Error(`${label} must be a non-empty relative local source path.`);
}

function validReceipt(outputDir: string, inputHash: string): boolean {
  try {
    if (fs.lstatSync(outputDir).isSymbolicLink()) return false;
    const receipt = JSON.parse(fs.readFileSync(path.join(outputDir, 'receipt.json'), 'utf8')) as ArtworkReceipt;
    if (receipt.recipeVersion !== RECIPE_VERSION || receipt.inputHash !== inputHash || !Array.isArray(receipt.outputs) || !receipt.outputs.length) return false;
    const actual = filesIn(outputDir).filter(file => path.basename(file) !== 'receipt.json');
    if (actual.length !== receipt.outputs.length) return false;
    return receipt.outputs.every(output => {
      const file = insideFile(outputDir, path.resolve(outputDir, output.path), 'generated artwork');
      const contents = fs.readFileSync(file);
      return contents.length === output.bytes && digest(contents) === output.sha256;
    });
  } catch { return false; }
}

function ensureOutputParents(cwd: string, outputDir: string): void {
  let current = cwd;
  for (const segment of path.relative(cwd, outputDir).split(path.sep)) {
    current = path.join(current, segment);
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error(`Refusing artwork output through a symbolic link: ${current}`);
  }
  fs.mkdirSync(path.dirname(outputDir), { recursive: true });
}

function insideFile(root: string, file: string, label: string): string {
  assertInside(root, file, label);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`${label}: file not found: ${file}`);
  const real = fs.realpathSync(file);
  assertInside(root, real, label);
  return real;
}

function assertInside(root: string, candidate: string, label: string): void {
  const relative = path.relative(root, candidate);
  if (relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) return;
  throw new Error(`${label}: path is outside project root: ${candidate}`);
}

function filesIn(root: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(root, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Artwork directories must not contain symbolic links: ${file}`);
    if (entry.isDirectory()) files.push(...filesIn(file));
    else if (entry.isFile()) files.push(file);
  }
  return files;
}

function digest(contents: string | Buffer): string { return crypto.createHash('sha256').update(contents).digest('hex'); }
function json(value: unknown): string { return `${JSON.stringify(value, undefined, 2)}\n`; }
function projectRelative(root: string, file: string): string { return path.relative(root, file).split(path.sep).join('/'); }
function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error); }
