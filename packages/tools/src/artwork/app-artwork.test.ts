import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { prepareAppArtwork, validateAppArtworkManifest, type AppArtworkManifest, type AppArtworkPlatform } from './app-artwork.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('app artwork preparation', () => {
  it('exposes the same complete manifest schema to callers before local activation', () => {
    const value = { schemaVersion: 1, icon: 'icon.png', web: { loadingScreen: { image: 'loading.png', backgroundColor: '#123456' } } };
    expect(validateAppArtworkManifest(value)).toEqual(value);
    expect(() => validateAppArtworkManifest({ ...value, ios: { unexpected: 'ignored.png' } })).toThrow(/manifest.ios/);
    expect(() => validateAppArtworkManifest({ ...value, web: { loadingScreen: { image: 'loading.png' } } })).toThrow(/backgroundColor/);
  });

  it('preserves launch compositions and hashes their image and background independently of icons', async () => {
    const cwd = project();
    await picture(cwd, 'icon.png', 1024, 1024, '#224466');
    await picture(cwd, 'portrait.png', 360, 640, '#662244');
    const source = fs.readFileSync(path.join(cwd, 'portrait.png'));
    const value: AppArtworkManifest = { schemaVersion: 1, icon: 'icon.png', web: { loadingScreen: { image: 'portrait.png', backgroundColor: '#112233' } } };
    manifest(cwd, value);
    const first = await prepare(cwd, 'browser');
    const browser = first;
    expect(await sharp(path.join(cwd, browser.web!.loadingScreen!.source)).raw().toBuffer()).toEqual(await sharp(source).raw().toBuffer());
    value.web!.loadingScreen!.backgroundColor = '#332211';
    manifest(cwd, value);
    const second = await prepare(cwd, 'browser');
    expect(second.inputHash).not.toBe(first.inputHash);
    expect(fs.existsSync(path.join(cwd, first.web!.loadingScreen!.source))).toBe(true);
    value.web!.loadingScreen!.backgroundColor = '#112233';
    manifest(cwd, value);
    expect(await prepare(cwd, 'browser')).toEqual(first);
    expect(fs.readFileSync(path.join(cwd, 'portrait.png'))).toEqual(source);
  });

  it('switches apps without replacing source artwork and reuses verified deterministic outputs', async () => {
    const cwd = project();
    await picture(cwd, 'red/icon.png', 1024, 1024, '#cc0000');
    await picture(cwd, 'blue/icon.png', 1024, 1024, '#0000cc');
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png' }, 'red/artwork.json');
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png' }, 'blue/artwork.json');
    const originals = ['red/icon.png', 'blue/icon.png'].map(file => fs.readFileSync(path.join(cwd, file)));
    const red = await prepareAppArtwork({ cwd, app: 'red', platform: 'browser', manifest: 'red/artwork.json' });
    const blue = await prepareAppArtwork({ cwd, app: 'blue', platform: 'browser', manifest: 'blue/artwork.json' });
    expect(red.outputDir).not.toBe(blue.outputDir);
    const icon = (value: typeof red) => path.join(cwd, value.web!.icons[0].source);
    expect(await pixel(icon(red))).toEqual([204, 0, 0]);
    expect(await pixel(icon(blue))).toEqual([0, 0, 204]);
    expect(fs.readFileSync(path.join(cwd, 'red/icon.png'))).toEqual(originals[0]);
    expect(fs.readFileSync(path.join(cwd, 'blue/icon.png'))).toEqual(originals[1]);
    const mtime = fs.statSync(icon(red)).mtimeMs;
    expect(await prepareAppArtwork({ cwd, app: 'red', platform: 'browser', manifest: 'red/artwork.json' })).toEqual(red);
    expect(fs.statSync(icon(red)).mtimeMs).toBe(mtime);
  });

  it('changes the recipe identity when source bytes change and repairs incomplete cached output', async () => {
    const cwd = project();
    await picture(cwd, 'icon.png', 1024, 1024, '#bb2200');
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png' });
    const options = { cwd, app: 'demo', platform: 'browser' as const, manifest: 'artwork.json' };
    const first = await prepareAppArtwork(options);
    const icon = path.join(cwd, first.web!.icons[0].source);
    fs.writeFileSync(icon, 'corrupted output');
    const repaired = await prepareAppArtwork(options);
    expect(repaired.inputHash).toBe(first.inputHash);
    expect(await pixel(icon)).toEqual([187, 34, 0]);
    await picture(cwd, 'icon.png', 1024, 1024, '#00bb22');
    const second = await prepareAppArtwork(options);
    expect(second.inputHash).not.toBe(first.inputHash);
    expect(await pixel(icon)).toEqual([187, 34, 0]);
    expect(await pixel(path.join(cwd, second.web!.icons[0].source))).toEqual([0, 187, 34]);
    expect(fs.readdirSync(path.dirname(first.outputDir)).some(name => name.startsWith('.prepare-'))).toBe(false);
  });

  it('makes target-specific missing roles actionable without requiring unused target roles', async () => {
    const cwd = project();
    await picture(cwd, 'icon.png', 1024, 1024, '#224488');
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png' });
    await expect(prepare(cwd, 'browser')).resolves.toHaveProperty('web.icons');
    await expect(prepare(cwd, 'roku')).rejects.toThrow(/roku.channel.hd/);
  });

  it('returns browser source/public URL pairs and favicon; maskable requires its own explicit source', async () => {
    const cwd = project();
    await picture(cwd, 'icon.png', 1024, 1024, '#114488');
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png' });
    const ordinary = await prepare(cwd, 'browser');
    expect(ordinary.web!.icons.map(icon => [icon.sizes, icon.purpose])).toEqual([['192x192', 'any'], ['512x512', 'any']]);
    expect(ordinary.web!.favicon!.src).toBe(`/_hosanna/artwork/demo/${ordinary.inputHash}/favicon-32.png`);
    expect(await sharp(path.join(cwd, ordinary.web!.favicon!.source)).metadata()).toMatchObject({ width: 32, height: 32 });
    await picture(cwd, 'maskable.png', 512, 512, '#338844');
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png', web: { maskableIcon: 'maskable.png' } });
    const maskable = await prepare(cwd, 'browser');
    const maskableIcon = maskable.web!.icons.find(icon => icon.purpose === 'maskable')!;
    expect(await pixel(path.join(cwd, maskableIcon.source))).toEqual([51, 136, 68]);
  });

  it('keeps Roku channel and splash compositions distinct and supplies only declared resolutions', async () => {
    const cwd = project();
    await picture(cwd, 'poster.png', 290, 218, '#225588');
    await picture(cwd, 'poster-fhd.png', 540, 405, '#225588');
    await picture(cwd, 'splash-sd.png', 720, 480, '#882255');
    await picture(cwd, 'splash-hd.png', 1280, 720, '#882255');
    manifest(cwd, { schemaVersion: 1, roku: { channel: { hd: 'poster.png', fhd: 'poster-fhd.png' }, splash: { sd: 'splash-sd.png', hd: 'splash-hd.png' } } });
    const result = await prepare(cwd, 'roku');
    expect(Object.keys(result.roku!.manifestValues).sort()).toEqual(['mm_icon_focus_fhd', 'mm_icon_focus_hd', 'splash_screen_hd', 'splash_screen_sd']);
    const expectedSizes: Record<string, [number, number]> = { 'channel-hd.png': [290, 218], 'channel-fhd.png': [540, 405], 'splash-sd.png': [720, 480], 'splash-hd.png': [1280, 720] };
    for (const file of result.roku!.files) {
      expect(file.path).toMatch(/^images\/hst-artwork\/demo\/[a-f0-9]{64}\//);
      const metadata = await sharp(file.source).metadata();
      expect([metadata.width, metadata.height]).toEqual(expectedSizes[path.basename(file.path)]);
    }
  });

  it('requires Roku HD and FHD channel artwork and exact platform dimensions without inventing resolutions', async () => {
    const cwd = project();
    await picture(cwd, 'poster-hd.png', 290, 218, '#225588');
    await picture(cwd, 'poster-fhd.png', 540, 405, '#225588');
    await picture(cwd, 'splash-sd.png', 720, 480, '#882255');
    await picture(cwd, 'splash-hd.png', 1280, 720, '#882255');
    await picture(cwd, 'splash-fhd.png', 1920, 1080, '#882255');
    const channel = { hd: 'poster-hd.png', fhd: 'poster-fhd.png' };
    const splash = { sd: 'splash-sd.png', hd: 'splash-hd.png', fhd: 'splash-fhd.png' };
    const raw = (value: unknown) => fs.writeFileSync(path.join(cwd, 'artwork.json'), JSON.stringify(value));
    raw({ schemaVersion: 1, roku: { channel: { hd: channel.hd } } });
    await expect(prepare(cwd, 'roku')).rejects.toThrow(/missing required roku.channel.fhd.*540x405/);
    raw({ schemaVersion: 1, roku: { channel: { ...channel, sd: channel.hd } } });
    await expect(prepare(cwd, 'roku')).rejects.toThrow(/Unknown artwork field: roku.channel.sd/);
    raw({ schemaVersion: 1, roku: { channel, splash: { hd: splash.hd } } });
    await expect(prepare(cwd, 'roku')).rejects.toThrow(/missing required roku.splash.sd.*720x480/);
    raw({ schemaVersion: 1, roku: { channel, splash: { sd: splash.sd } } });
    await expect(prepare(cwd, 'roku')).rejects.toThrow(/roku.splash.hd is required/);
    for (const [role, resolution, size] of [['channel', 'hd', '290x218'], ['channel', 'fhd', '540x405'], ['splash', 'sd', '720x480'], ['splash', 'hd', '1280x720'], ['splash', 'fhd', '1920x1080']] as const) {
      raw({ schemaVersion: 1, roku: { channel, splash, [role]: { ...(role === 'channel' ? channel : splash), [resolution]: 'poster-hd.png' } } });
      if (role === 'channel' && resolution === 'hd') {
        raw({ schemaVersion: 1, roku: { channel: { ...channel, hd: 'poster-fhd.png' }, splash } });
      }
      await expect(prepare(cwd, 'roku')).rejects.toThrow(new RegExp(`roku\\.${role}\\.${resolution} must be exactly ${size}`));
    }
    manifest(cwd, { schemaVersion: 1, roku: { channel } });
    expect(Object.keys((await prepare(cwd, 'roku')).roku!.manifestValues)).toEqual(['mm_icon_focus_hd', 'mm_icon_focus_fhd']);
    manifest(cwd, { schemaVersion: 1, roku: { channel, splash } });
    expect((await prepare(cwd, 'roku')).roku!.manifestValues.splash_screen_fhd).toContain('splash-fhd.png');
  });

  it('rejects artwork that would require inventing a crop or upscaling', async () => {
    const cwd = project();
    await picture(cwd, 'splash.png', 1920, 1080, '#224466');
    manifest(cwd, { schemaVersion: 1, icon: 'splash.png' });
    await expect(prepare(cwd, 'browser')).rejects.toThrow(/must be square.*does not crop/);
    await picture(cwd, 'small.png', 128, 128, '#224466');
    manifest(cwd, { schemaVersion: 1, icon: 'small.png' });
    await expect(prepare(cwd, 'browser')).rejects.toThrow(/at least 512px/);
    fs.writeFileSync(path.join(cwd, 'broken.png'), 'not an image');
    manifest(cwd, { schemaVersion: 1, icon: 'broken.png' });
    await expect(prepare(cwd, 'browser')).rejects.toThrow(/invalid web.icon/);
  });

  it('rejects unsafe inputs and refuses output-directory symlinks', async () => {
    const cwd = project();
    const external = project();
    await picture(external, 'icon.png', 1024, 1024, '#224466');
    manifest(cwd, { schemaVersion: 1, icon: '../outside.png' });
    await expect(prepare(cwd, 'browser')).rejects.toThrow(/outside project root/);
    fs.symlinkSync(path.join(external, 'icon.png'), path.join(cwd, 'icon.png'));
    manifest(cwd, { schemaVersion: 1, icon: 'icon.png' });
    await expect(prepare(cwd, 'browser')).rejects.toThrow(/outside project root/);
    fs.unlinkSync(path.join(cwd, 'icon.png'));
    await picture(cwd, 'icon.png', 1024, 1024, '#224466');
    fs.symlinkSync(external, path.join(cwd, '.hosanna-tools'));
    await expect(prepare(cwd, 'browser')).rejects.toThrow(/output through a symbolic link/);
    await expect(prepareAppArtwork({ cwd, app: '../other', platform: 'browser', manifest: 'artwork.json' })).rejects.toThrow(/Invalid artwork app key/);
  });

});

function project(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hst-app-artwork-')));
  roots.push(root);
  return root;
}

function manifest(cwd: string, value: AppArtworkManifest, filename = 'artwork.json'): void {
  const file = path.join(cwd, filename);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

function prepare(cwd: string, platform: AppArtworkPlatform) {
  return prepareAppArtwork({ cwd, app: 'demo', platform, manifest: 'artwork.json' });
}

async function picture(cwd: string, filename: string, width: number, height: number, background: string): Promise<void> {
  const destination = path.join(cwd, filename);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  await sharp({ create: { width, height, channels: background.length > 7 ? 4 : 3, background } }).png().toFile(destination);
}

async function pixel(file: string): Promise<number[]> {
  const value = await sharp(file).removeAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  return [...value];
}
