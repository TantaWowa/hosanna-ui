import {
  canonicalizeRunTargetKind,
  canonicalizeRunPlatform,
  isRunTargetInput,
  type RunPlatform,
} from '../run/types.js';
import type {
  HosannaTestConfig,
  HosannaTestTargetContext,
  HosannaTestTargetKind,
  HosannaTestTargetSelector,
  SecretDefinitions,
} from './types.js';

type TestEnvironment = {
  [key: string]: string | undefined;
  HS_TEST_PLATFORM?: string;
  HS_TEST_TARGET?: string;
};

function includes<T extends string>(expected: T | readonly T[] | undefined, actual: T | undefined): boolean {
  if (expected === undefined) return true;
  if (actual === undefined) return false;
  return (Array.isArray(expected) ? expected : [expected]).includes(actual);
}

export function resolveHosannaTestTarget(
  config: Pick<HosannaTestConfig<SecretDefinitions, Record<string, unknown>>, 'platform' | 'target' | 'appConfig'>,
  environment: TestEnvironment = process.env,
): HosannaTestTargetContext {
  const platformInput = config.platform ?? environment.HS_TEST_PLATFORM ?? 'browser';
  const targetInput = config.target ?? environment.HS_TEST_TARGET ?? 'web';
  const platform = canonicalizeRunPlatform(platformInput);
  if (!platform) {
    throw new Error(`Invalid Hosanna test platform: ${platformInput}`);
  }
  if (!isRunTargetInput(targetInput)) {
    throw new Error(`Invalid Hosanna test target: ${targetInput}`);
  }
  if (platform === 'browser' && canonicalizeRunTargetKind(targetInput) !== 'web') throw new Error('Browser tests require Roku web emulation.');
  return {
    platform,
    target: canonicalizeRunTargetKind(targetInput) as HosannaTestTargetKind,
    ...(config.appConfig ? { appConfig: config.appConfig } : {}),
  };
}

export function matchesHosannaTestTarget(
  target: HosannaTestTargetContext,
  selector: HosannaTestTargetSelector,
): boolean {
  return includes(selector.platform, target.platform) &&
    includes(selector.target, target.target) &&
    includes(selector.appConfig, target.appConfig);
}

export function createHosannaTestTarget(
  config: Pick<HosannaTestConfig<SecretDefinitions, Record<string, unknown>>, 'platform' | 'target' | 'appConfig'>,
  environment: TestEnvironment = process.env,
) {
  const current = resolveHosannaTestTarget(config, environment);
  return Object.freeze({
    current,
    matches: (selector: HosannaTestTargetSelector): boolean => matchesHosannaTestTarget(current, selector),
    isPlatform: (...platforms: RunPlatform[]): boolean => platforms.includes(current.platform),
    isTarget: (...targets: HosannaTestTargetKind[]): boolean => targets.includes(current.target),
  });
}
