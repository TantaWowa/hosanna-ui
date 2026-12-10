import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

type TargetAlias =
  | '@hs-platform/PlatformSGVideo'
  | '@hs-platform/PlatformVideoSlot'
  | '@hs-platform/PlatformRoAudioGuide'
  | '@hs-platform/PlatformRoDeviceInfo'
  | '@hs-platform/PlatformWebVideoRuntime';

function pathsFor(configName: string): Record<TargetAlias, string[]> {
  const config = JSON.parse(readFileSync(resolve(process.cwd(), configName), 'utf8')) as {
    compilerOptions: { paths: Record<TargetAlias, string[]> };
  };
  return config.compilerOptions.paths;
}

describe('Roku browser simulator aliases', () => {

  it.each([
    ['tsconfig.browser.json', {
      '@hs-platform/PlatformSGVideo': './src/hosanna-bridge-targets/web/sg/WebSGVideo.ts',
      '@hs-platform/PlatformVideoSlot': './src/hosanna-bridge-targets/web/sg/WebVideoSlot.ts',
      '@hs-platform/PlatformRoAudioGuide': './src/hosanna-bridge-targets/web/brs/WebRoAudioGuide.ts',
      '@hs-platform/PlatformRoDeviceInfo': './src/hosanna-bridge-targets/web/brs/WebRoDeviceInfo.ts',
      '@hs-platform/PlatformWebVideoRuntime': './src/hosanna-bridge-targets/web/lib/video/WebVideoRuntime.browser.ts',
    }],
  ] as const)('%s selects only its target-owned platform constructors', (configName, expected) => {
    const paths = pathsFor(configName);
    for (const [alias, path] of Object.entries(expected)) {
      expect(paths[alias as TargetAlias]).toEqual([path]);
    }
  });
});
