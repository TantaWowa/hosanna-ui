import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  collectExternalSourceImports,
  validateConsumerDependencyContract,
} from './consumer-dependency-contract.mjs';
import { buildArtifact } from './package-source.mjs';
import { collectSourceArtifacts, matchFiles } from './source-artifact-manifest.mjs';

const ROOT = process.cwd();
const tempRoots: string[] = [];

function createContractFixture(source: string): string {
  const root = mkdtempSync(join(tmpdir(), 'hosanna-consumer-dependencies-'));
  tempRoots.push(root);
  mkdirSync(join(root, 'src'), { recursive: true });
  mkdirSync(join(root, 'distribution'), { recursive: true });
  writeFileSync(join(root, 'src/runtime.ts'), source);
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    dependencies: { external: '^1.0.0' },
    devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
  }));
  writeFileSync(join(root, 'hosanna-consumer-dependencies.json'), JSON.stringify({
    schemaVersion: 1,
    dependencies: { external: '^1.0.0' },
    devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
  }));
  writeFileSync(join(root, 'distribution/manifest.json'), JSON.stringify({
    fullSource: { artifact: 'full-source', include: ['**'], exclude: [] },
  }));
  return root;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop()!, { recursive: true, force: true });
  }
});

describe('Hosanna consumer dependency contract', () => {
  it('matches package metadata, shipped runtime imports, and npm source packaging', () => {
    expect(validateConsumerDependencyContract(ROOT)).toEqual([]);
  }, 30_000);

  it('keeps animated WebP source-owned without the retired decoder package or shim', () => {
    const retiredPackage = ['@lvcabral', 'libwebp'].join('/');
    const packageJson = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const packageLock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'));
    const consumerContract = JSON.parse(readFileSync(
      join(ROOT, 'hosanna-consumer-dependencies.json'),
      'utf8',
    ));

    expect(packageJson.dependencies).not.toHaveProperty(retiredPackage);
    expect(packageLock.packages['']).not.toHaveProperty(`dependencies.${retiredPackage}`);
    expect(packageLock.packages).not.toHaveProperty(`node_modules/${retiredPackage}`);
    expect(consumerContract.dependencies).not.toHaveProperty(retiredPackage);
    expect(collectExternalSourceImports(ROOT).map(({ packageName }) => packageName))
      .not.toContain(retiredPackage);
    expect(existsSync(join(
      ROOT,
      'src/hosanna-bridge-targets/web/sg',
      `${retiredPackage.split('/')[1]}.d.ts`,
    ))).toBe(false);
  }, 30_000);

  it('parses imports structurally while ignoring builtins, relatives, comments, and known aliases', () => {
    const fixture = createContractFixture(`
      import { Buffer } from 'buffer';
      import value from 'external/subpath';
      import fs from 'node:fs';
      import path from 'path/posix';
      import local from './local';
      import generated from '@hs-generated/example';
      // import fake from 'not-a-real-package';
      export { Buffer, value, fs, path, local, generated };
    `);
    writeFileSync(join(fixture, 'package.json'), JSON.stringify({
      dependencies: { buffer: '6.0.3', external: '^1.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));
    writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
      schemaVersion: 1,
      dependencies: { buffer: '6.0.3', external: '^1.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));

    expect(collectExternalSourceImports(fixture).map(({ packageName }) => packageName)).toEqual([
      'buffer',
      'external',
    ]);
    expect(validateConsumerDependencyContract(fixture)).toEqual([]);
  });

  it('fails when a new runtime import is undeclared or declared as development-only', () => {
    const fixture = createContractFixture(`
      import value from 'external';
      const missing = require('new-runtime-package');
      export { value, missing };
    `);
    writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
      schemaVersion: 1,
      dependencies: { external: '^1.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2', 'new-runtime-package': '^2.0.0' },
    }));
    writeFileSync(join(fixture, 'package.json'), JSON.stringify({
      dependencies: { external: '^1.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2', 'new-runtime-package': '^2.0.0' },
    }));

    expect(validateConsumerDependencyContract(fixture)).toEqual(expect.arrayContaining([
      expect.stringContaining('missing runtime dependency new-runtime-package'),
      expect.stringContaining('move it from devDependencies to dependencies'),
    ]));
  });

  it('fails when a new shipped type-only import is undeclared', () => {
    const fixture = createContractFixture(`
      import value from 'external';
      export { type ExtraType } from 'new-type-package';
      export default value;
    `);

    expect(validateConsumerDependencyContract(fixture)).toContainEqual(
      expect.stringContaining('missing type-only dependency new-type-package'),
    );
  });

  it('scans shipped declaration imports, import types, and triple-slash type references as type-only', () => {
    const fixture = createContractFixture(`import value from 'external'; export default value;`);
    writeFileSync(join(fixture, 'src/shipped-types.d.ts'), `
      /// <reference types="triple-reference-package" />
      import { ImportedType } from 'declaration-import-package';
      export type ReferencedType = import('declaration-import-type-package').ReferencedType;
      export type CombinedType = ImportedType & ReferencedType;
    `);

    const declarationImports = collectExternalSourceImports(fixture)
      .filter(({ file }) => file === 'src/shipped-types.d.ts')
      .map(({ packageName, syntax, typeOnly }) => ({ packageName, syntax, typeOnly }));
    expect(declarationImports).toEqual([
      {
        packageName: '@types/triple-reference-package',
        syntax: 'triple-slash-types',
        typeOnly: true,
      },
      {
        packageName: 'declaration-import-package',
        syntax: 'import',
        typeOnly: true,
      },
      {
        packageName: 'declaration-import-type-package',
        syntax: 'import-type',
        typeOnly: true,
      },
    ]);

    const errors = validateConsumerDependencyContract(fixture);
    for (const packageName of declarationImports.map(({ packageName }) => packageName)) {
      expect(errors).toContainEqual(expect.stringContaining(`missing type-only dependency ${packageName}`));
    }
  });

  it('rejects invalid npm registry package names', () => {
    for (const packageName of ['Bad Package', '@missing-scope-package', '_private-package', 'scope/name/extra']) {
      const fixture = createContractFixture(`import value from 'external'; export default value;`);
      const dependencies = {
        external: '^1.0.0',
        [packageName]: '^2.0.0',
      };
      writeFileSync(join(fixture, 'package.json'), JSON.stringify({
        dependencies,
        devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
      }));
      writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
        schemaVersion: 1,
        dependencies,
        devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
      }));

      expect(validateConsumerDependencyContract(fixture)).toContainEqual(
        expect.stringContaining(`invalid npm registry package name ${JSON.stringify(packageName)}`),
      );
    }
  });

  it('rejects non-registry dependency specs, aliases, tags, and nonsense versions', () => {
    const invalidVersions = [
      '../local-package',
      'file:../local-package',
      'https://example.com/package.tgz',
      'git+https://github.com/example/package.git',
      'workspace:*',
      'npm:real-package@^1.0.0',
      'latest',
      'definitely-not-semver',
    ];
    for (const version of invalidVersions) {
      const fixture = createContractFixture(`import value from 'external'; export default value;`);
      const dependencies = {
        external: '^1.0.0',
        'invalid-version-package': version,
      };
      writeFileSync(join(fixture, 'package.json'), JSON.stringify({
        dependencies,
        devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
      }));
      writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
        schemaVersion: 1,
        dependencies,
        devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
      }));

      expect(validateConsumerDependencyContract(fixture)).toContainEqual(
        expect.stringContaining(
          `dependencies.invalid-version-package must use a satisfiable registry semver version or range; got ${JSON.stringify(version)}`,
        ),
      );
    }
  });

  it('rejects a parseable but unsatisfiable semver range', () => {
    const fixture = createContractFixture(`import value from 'external'; export default value;`);
    const dependencies = {
      external: '^1.0.0',
      'impossible-range-package': '>2 <1',
    };
    writeFileSync(join(fixture, 'package.json'), JSON.stringify({
      dependencies,
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));
    writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
      schemaVersion: 1,
      dependencies,
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));

    expect(validateConsumerDependencyContract(fixture)).toContainEqual(
      'dependencies.impossible-range-package must use a satisfiable registry semver version or range; got ">2 <1"',
    );
  });

  it('rejects arbitrary manifest-only runtime dependencies', () => {
    const fixture = createContractFixture(`import value from 'external'; export default value;`);
    writeFileSync(join(fixture, 'package.json'), JSON.stringify({
      dependencies: { external: '^1.0.0', 'manifest-only': '^2.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));
    writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
      schemaVersion: 1,
      dependencies: { external: '^1.0.0', 'manifest-only': '^2.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));

    expect(validateConsumerDependencyContract(fixture)).toContainEqual(
      expect.stringContaining('manifest-only is not imported by shipped source'),
    );
  });

  it('rejects undeclared consumer type-package exceptions', () => {
    const fixture = createContractFixture(`import value from 'external'; export default value;`);
    writeFileSync(join(fixture, 'package.json'), JSON.stringify({
      dependencies: { external: '^1.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2', '@types/hls.js': '^1.0.0' },
    }));
    writeFileSync(join(fixture, 'hosanna-consumer-dependencies.json'), JSON.stringify({
      schemaVersion: 1,
      dependencies: { external: '^1.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2', '@types/hls.js': '^1.0.0' },
    }));

    expect(validateConsumerDependencyContract(fixture)).toContainEqual(
      expect.stringContaining(
        'development dependency @types/hls.js is not a shipped type-only import or documented consumer compile-time dependency',
      ),
    );
  });

  it('requires exact package versions', () => {
    const fixture = createContractFixture(`import value from 'external'; export default value;`);
    writeFileSync(join(fixture, 'package.json'), JSON.stringify({
      dependencies: { external: '^2.0.0' },
      devDependencies: { '@types/crypto-js': '^4.2.2', '@types/node': '^24.5.2' },
    }));

    const errors = validateConsumerDependencyContract(fixture);
    expect(errors).toContainEqual(expect.stringContaining('must match the canonical package.json version exactly'));
  });

  it('requires the npm SDK allowlist to select the consumer dependency contract', () => {
    const fixture = createContractFixture(`import value from 'external'; export default value;`);
    writeFileSync(join(fixture, 'distribution/manifest.json'), JSON.stringify({
      fullSource: { artifact: 'npm-sdk', include: ['src/**'], exclude: [] },
    }));
    expect(validateConsumerDependencyContract(fixture)).toContain(
      'source artifact npm-sdk must select hosanna-consumer-dependencies.json',
    );
    const manifest = JSON.parse(readFileSync(join(ROOT, 'distribution/manifest.json'), 'utf8'));
    const artifacts = collectSourceArtifacts(manifest);
    expect([...artifacts.keys()]).toEqual(['npm-sdk']);
    const selection = artifacts.get('npm-sdk')!;
    expect(matchFiles(['hosanna-consumer-dependencies.json'], selection.include, selection.exclude))
      .toEqual(['hosanna-consumer-dependencies.json']);
  });

  it('packs consumer runtime and type dependencies without monorepo development metadata', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'hosanna-source-artifact-'));
    tempRoots.push(outDir);
    const artifact = buildArtifact({
      files: ['hosanna-consumer-dependencies.json'],
      version: '0.0.0-test',
      outDir,
      commit: '0000000000000000000000000000000000000000',
    });
    const members = execFileSync('tar', ['-tzf', artifact.tarPath], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);

    expect(members).toContain('package/hosanna-consumer-dependencies.json');
    expect(
      JSON.parse(execFileSync('tar', ['-xOf', artifact.tarPath, 'package/hosanna-consumer-dependencies.json'], {
        encoding: 'utf8',
      })).schemaVersion,
    ).toBe(1);
    const packaged = JSON.parse(execFileSync('tar', ['-xOf', artifact.tarPath, 'package/package.json'], { encoding: 'utf8' }));
    const contract = JSON.parse(readFileSync(join(ROOT, 'hosanna-consumer-dependencies.json'), 'utf8'));
    expect(packaged.name).toBe('@tantawowa/hosanna-ui');
    expect(packaged.version).toBe('0.0.0-test');
    expect(packaged.license).toBe('Apache-2.0');
    expect(packaged.dependencies).toEqual({ ...contract.dependencies, ...contract.devDependencies });
    expect(packaged.devDependencies).toBeUndefined();
    expect(packaged.scripts).toBeUndefined();
    expect(packaged.private).toBeUndefined();
  });
});
