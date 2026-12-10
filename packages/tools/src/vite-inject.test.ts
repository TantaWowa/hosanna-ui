import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  hosannaInjectPlugin,
  resolveLazyInjectFromHsconfig,
  transformEagerInjectSource,
} from './vite-inject.js';

const tempDirs: string[] = [];

function createTempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-vite-inject-'));
  tempDirs.push(dir);
  return dir;
}

describe('hosannaInjectPlugin', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  describe('resolveLazyInjectFromHsconfig', () => {
    it('defaults to false when no hsconfig exists or lazyInject is unset', () => {
      const root = createTempProject();
      expect(resolveLazyInjectFromHsconfig(root)).toBe(false);

      fs.mkdirSync(path.join(root, 'platforms'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'platforms/hsconfig-roku.dev.json'),
        JSON.stringify({ transpileOptions: { logLevel: 'info' } }),
      );
      expect(resolveLazyInjectFromHsconfig(root)).toBe(false);
    });

    it('reads transpileOptions.lazyInject from default and explicit hsconfig paths', () => {
      const root = createTempProject();
      fs.mkdirSync(path.join(root, 'platforms'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'platforms/hsconfig-roku.dev.json'),
        '{\n  // JSONC comment\n  "transpileOptions": { "lazyInject": true }\n}\n',
      );
      expect(resolveLazyInjectFromHsconfig(root)).toBe(true);

      fs.writeFileSync(
        path.join(root, 'platforms/custom.json'),
        JSON.stringify({ transpileOptions: { lazyInject: false } }),
      );
      expect(resolveLazyInjectFromHsconfig(root, 'platforms/custom.json')).toBe(false);

      process.env.HS_HSCONFIG = 'platforms/custom.json';
      expect(resolveLazyInjectFromHsconfig(root)).toBe(false);
    });
  });

  describe('transformEagerInjectSource', () => {
    it('rewrites all @inject properties to eager AppUtils.resolve initializers when lazyInject is false', () => {
      const source = [
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class Demo {',
        '  @inject() private timerService!: TimerService;',
        "  @inject('hosannaDevice') protected device!: IHosannaDevice;",
        '  @inject({ eager: true }) fontManager!: FontManager;',
        "  @inject('focusManager', { eager: false }) appFocus?: IFocusManager;",
        '  @inject()',
        '  readonly multiline!: IMulti;',
        '}',
      ].join('\n');

      const result = transformEagerInjectSource(source, { lazyInject: false });
      expect(result).not.toBeNull();
      const code = result!.code;

      expect(code).not.toContain('@inject');
      expect(code).toContain('private timerService: TimerService = __hsInjectAppUtils.resolve("timerService");');
      expect(code).toContain('protected device: IHosannaDevice = __hsInjectAppUtils.resolve("hosannaDevice");');
      expect(code).toContain('fontManager: FontManager = __hsInjectAppUtils.resolve("fontManager");');
      expect(code).toContain('appFocus?: IFocusManager = __hsInjectAppUtils.resolve("focusManager");');
      expect(code).toContain('readonly multiline: IMulti = __hsInjectAppUtils.resolve("multiline");');
      expect(code).toContain('import { AppUtils as __hsInjectAppUtils } from "@hs-src/hosanna-bridge-core/AppUtils";');
      // Preserves line numbers for original declarations
      const origLines = source.split('\n');
      const outLines = code.split('\n');
      expect(outLines[2]).toContain('timerService');
      expect(outLines[7]).toContain('readonly multiline');
      expect(outLines.length).toBeGreaterThanOrEqual(origLines.length);
    });

    it('keeps non-eager @inject decorators intact when lazyInject is true while rewriting eager: true', () => {
      const source = [
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class Mixed {',
        '  @inject() lazyDefault!: Svc;',
        "  @inject('lazyKey') lazyKeyed!: Svc;",
        '  @inject({ eager: false }) explicitLazy!: Svc;',
        '  @inject({ eager: true }) eagerDefault!: Svc;',
        "  @inject('eagerKey', { eager: true }) eagerKeyed!: Svc;",
        '}',
      ].join('\n');

      const result = transformEagerInjectSource(source, { lazyInject: true });
      expect(result).not.toBeNull();
      const code = result!.code;

      expect(code).toContain('@inject() lazyDefault!: Svc;');
      expect(code).toContain("@inject('lazyKey') lazyKeyed!: Svc;");
      expect(code).toContain('@inject({ eager: false }) explicitLazy!: Svc;');
      expect(code).toContain('eagerDefault: Svc = __hsInjectAppUtils.resolve("eagerDefault");');
      expect(code).toContain('eagerKeyed: Svc = __hsInjectAppUtils.resolve("eagerKey");');
    });

    it('returns null when lazyInject is true and no property opts into eager', () => {
      const source = [
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class LazyOnly {',
        '  @inject() service!: Svc;',
        "  @inject('auth', { eager: false }) auth!: Svc;",
        '}',
      ].join('\n');

      expect(transformEagerInjectSource(source, { lazyInject: true })).toBeNull();
    });

    it('skips files without Hosanna decorator imports, static fields, and preserves sibling decorators', () => {
      const unrelated = [
        "import { inject } from 'inversify';",
        'export class External { @inject("token") svc!: unknown; }',
      ].join('\n');
      expect(transformEagerInjectSource(unrelated, { lazyInject: false })).toBeNull();

      const withSibling = [
        "import { inject } from '@hs-src/hosanna-bridge-lib/decorators';",
        'export class WithOther {',
        '  @custom()',
        '  @inject() svc!: Svc;',
        '  @inject() static ignored!: Svc;',
        '}',
      ].join('\n');
      const result = transformEagerInjectSource(withSibling, { lazyInject: false });
      expect(result).not.toBeNull();
      expect(result!.code).toContain('@custom()');
      expect(result!.code).toContain('svc: Svc = __hsInjectAppUtils.resolve("svc");');
      expect(result!.code).toContain('@inject() static ignored!: Svc;');
      expect(result!.code).toContain('import { AppUtils as __hsInjectAppUtils } from "@hs-src/hosanna-bridge-core/AppUtils";');
    });

    it('resolves sibling ./AppUtils when importing ./decorators inside hosanna-bridge-core', () => {
      const dir = createTempProject();
      fs.writeFileSync(path.join(dir, 'AppUtils.ts'), 'export class AppUtils {}');
      fs.writeFileSync(path.join(dir, 'decorators.ts'), 'export function inject() {}');
      const filePath = path.join(dir, 'TimerService.ts');
      const source = [
        "import { inject } from './decorators';",
        'export class TimerService { @inject({ eager: true }) private systemService!: ISystemService; }',
      ].join('\n');

      const result = transformEagerInjectSource(source, { lazyInject: true, filePath });
      expect(result).not.toBeNull();
      expect(result!.code).toContain('import { AppUtils as __hsInjectAppUtils } from "./AppUtils";');
    });

    it('skips files and members excluded from Roku or under hosanna-bridge-targets/web', () => {
      const fileExcluded = [
        '// hs:exclude-from-platform roku',
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class WebHelper { @inject() svc!: Svc; }',
      ].join('\n');
      expect(transformEagerInjectSource(fileExcluded, { lazyInject: false })).toBeNull();

      const webBridgeShim = [
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class VirtualBrsComponent { @inject() protected hosannaDevice!: IHosannaDevice; }',
      ].join('\n');
      expect(
        transformEagerInjectSource(webBridgeShim, {
          lazyInject: false,
          filePath: '/repo/src/hosanna-bridge-targets/web/brs/VirtualBrsComponent.ts',
        }),
      ).toBeNull();

      const memberExcluded = [
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class BaseViewLike {',
        '  // hs:exclude-from-platform roku',
        '  @inject() nodePool!: INodePool;',
        '  other = 1; // hs:exclude-from-platform roku',
        '  @inject() kept!: IKept;',
        '}',
        '// hs:exclude-from-platform roku',
        'export class ExcludedClass {',
        '  @inject() skippedClassSvc!: Svc;',
        '}',
      ].join('\n');
      const result = transformEagerInjectSource(memberExcluded, { lazyInject: false });
      expect(result).not.toBeNull();
      expect(result!.code).toContain('@inject() nodePool!: INodePool;');
      expect(result!.code).toContain('kept: IKept = __hsInjectAppUtils.resolve("kept");');
      expect(result!.code).toContain('@inject() skippedClassSvc!: Svc;');
    });
  });

  describe('plugin hooks', () => {
    it('reads hsconfig on configResolved and transforms matching TypeScript files', () => {
      const root = createTempProject();
      fs.mkdirSync(path.join(root, 'platforms'), { recursive: true });
      fs.writeFileSync(
        path.join(root, 'platforms/hsconfig-roku.dev.json'),
        JSON.stringify({ transpileOptions: { lazyInject: true } }),
      );

      const plugin = hosannaInjectPlugin();
      plugin.configResolved?.({ root });

      const source = [
        "import { inject } from '@hs-src/hosanna-bridge-core/decorators';",
        'export class View {',
        '  @inject() lazySvc!: Svc;',
        '  @inject({ eager: true }) eagerSvc!: Svc;',
        '}',
      ].join('\n');

      expect(plugin.transform(source, path.join(root, 'src/View.d.ts'))).toBeNull();
      expect(plugin.transform(source, path.join(root, 'src/View.js'))).toBeNull();

      const transformed = plugin.transform(source, path.join(root, 'src/View.ts?import'));
      expect(transformed).not.toBeNull();
      expect(transformed!.code).toContain('@inject() lazySvc!: Svc;');
      expect(transformed!.code).toContain('eagerSvc: Svc = __hsInjectAppUtils.resolve("eagerSvc");');
    });
  });
});
