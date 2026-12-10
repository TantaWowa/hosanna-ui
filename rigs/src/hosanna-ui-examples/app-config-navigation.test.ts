import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AggregateViewTransitionType } from '@hs-src/hosanna-ui/hosanna-api';

interface ResolvedNavigationConfig {
  controls: {
    NavController: {
      transition: {
        default: {
          transitionType: AggregateViewTransitionType;
        };
      };
    };
  };
}

type JsonRecord = Record<string, unknown>;

function loadResolvedConfig(fileName: string): ResolvedNavigationConfig {
  const config = readConfig(fileName);
  const extendFile = config['$extendFile'];
  if (typeof extendFile !== 'string') {
    return config as unknown as ResolvedNavigationConfig;
  }

  const parentFileName = extendFile.replace('./', '');
  return deepMerge(loadResolvedConfig(parentFileName) as unknown as JsonRecord, omitExtendFile(config)) as unknown as ResolvedNavigationConfig;
}

function readConfig(fileName: string): JsonRecord {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'assets/meta', fileName), 'utf8')) as JsonRecord;
}

function omitExtendFile(config: JsonRecord): JsonRecord {
  const result: JsonRecord = {};
  for (const key in config) {
    if (key !== '$extendFile') {
      result[key] = config[key];
    }
  }
  return result;
}

function deepMerge(parent: JsonRecord, child: JsonRecord): JsonRecord {
  const merged: JsonRecord = { ...parent };
  for (const key in child) {
    const parentValue = merged[key];
    const childValue = child[key];
    merged[key] = isJsonRecord(parentValue) && isJsonRecord(childValue)
      ? deepMerge(parentValue, childValue)
      : childValue;
  }
  return merged;
}

function isJsonRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function getDefaultTransitionType(config: ResolvedNavigationConfig) {
  return config.controls.NavController.transition.default.transitionType;
}

describe('sample app navigation config', () => {
  it('uses fade as the base NavController transition for web and TV configs', () => {
    for (const fileName of ['app.config.json', 'app.config.web.json', 'app.config.tv.json']) {
      expect(getDefaultTransitionType(loadResolvedConfig(fileName))).toBe(AggregateViewTransitionType.Fade);
    }
  });


});
