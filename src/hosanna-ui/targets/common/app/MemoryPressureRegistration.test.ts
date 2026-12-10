import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const initializerPaths = [
  'src/hosanna-ui/targets/common/app/AppInitializer.ts',
  'src/hosanna-ui/targets/roku/app/TaskAppInitializer.roku.ts',
  'src/hosanna-ui/targets/web/app/TaskAppInitializer.web.ts',
];

describe('memory-pressure IoC registration', () => {
  it.each(initializerPaths)('registers an independent manager in %s', (path) => {
    const source = readFileSync(resolve(process.cwd(), path), 'utf8');

    expect(source).toContain("import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure'");
    expect(source).toContain("{ key: 'memoryPressureManager', clazz: HosannaMemoryPressureManager }");
  });

  it('registers memoryPressureResponder in AppInitializer and wires task GC in AsyncManager', () => {
    const appInitSource = readFileSync(
      resolve(process.cwd(), 'src/hosanna-ui/targets/common/app/AppInitializer.ts'),
      'utf8',
    );
    expect(appInitSource).toContain("{ key: 'memoryPressureResponder', clazz: MemoryPressureResponder }");

    const asyncManagerSource = readFileSync(
      resolve(process.cwd(), 'src/hosanna-ui/async/AsyncManager.ts'),
      'utf8',
    );
    expect(asyncManagerSource).toContain('attachTaskMemoryPressureGcListener(memoryPressureManager)');
  });
});
