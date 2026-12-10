import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('scroll jank telemetry compiler guards', () => {
  it('does not use a runtime telemetry guard in production source', () => {
    const offenders = productionTypeScriptFiles(join(process.cwd(), 'src'))
      .map((file) => {
        const source = readFileSync(file, 'utf8');
        const matches: string[] = [];

        const forbiddenPatterns = [
          'scrollJankTelemetryEnabled',
          'typeof __SCROLL_JANK_TELEMETRY__',
          '__SCROLL_JANK_TELEMETRY__ ?',
          '!__SCROLL_JANK_TELEMETRY__',
          '__SCROLL_JANK_TELEMETRY__ &&',
        ];

        for (const pattern of forbiddenPatterns) {
          if (source.includes(pattern)) {
            matches.push(pattern);
          }
        }

        return matches.length > 0
          ? `${relative(process.cwd(), file)}: ${matches.join(', ')}`
          : undefined;
      })
      .filter((file): file is string => file !== undefined);

    expect(offenders).toEqual([]);
  });
});

function productionTypeScriptFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stat = statSync(path);

    if (stat.isDirectory()) {
      files.push(...productionTypeScriptFiles(path));
      continue;
    }

    if (
      path.endsWith('.ts') &&
      !path.endsWith('.test.ts') &&
      !path.endsWith('.spec.ts') &&
      !path.endsWith('.d.ts')
    ) {
      files.push(path);
    }
  }

  return files;
}
