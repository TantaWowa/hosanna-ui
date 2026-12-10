import type {
  HosannaTestConfig,
  ResolvedSecret,
  ResolvedSecrets,
  SecretDefinitions,
  SecretReference,
} from './types.js';

export function defineHosannaTestConfig<
  TSecrets extends SecretDefinitions = SecretDefinitions,
  TServices extends Record<string, unknown> = Record<string, unknown>,
>(config: HosannaTestConfig<TSecrets, TServices>): HosannaTestConfig<TSecrets, TServices> {
  return config;
}

export function resolveHosannaTestTimeoutMs(config: Pick<HosannaTestConfig, 'timeoutMs'>): number {
  const environmentTimeout = Number(process.env.HS_TEST_TIMEOUT_MS);
  return Number.isFinite(environmentTimeout) && environmentTimeout > 0
    ? environmentTimeout
    : config.timeoutMs ?? 60_000;
}

export function envSecret(environmentVariable: string): SecretReference {
  if (!environmentVariable.trim()) {
    throw new Error('envSecret requires a non-empty environment variable name.');
  }
  return Object.freeze({
    kind: 'environment-secret' as const,
    environmentVariable: environmentVariable.trim(),
  });
}

class EnvironmentSecret implements ResolvedSecret {
  readonly label: string;

  constructor(private readonly reference: SecretReference) {
    this.label = `<secret:${reference.environmentVariable}>`;
  }

  reveal(): string {
    const value = process.env[this.reference.environmentVariable];
    if (value == null || value === '') {
      throw new Error(`Required test secret ${this.reference.environmentVariable} is not set.`);
    }
    return value;
  }

  toString(): string {
    return this.label;
  }

  toJSON(): string {
    return this.label;
  }
}

export function resolveSecrets<T extends SecretDefinitions>(definitions?: T): ResolvedSecrets<T> {
  const result: Record<string, ResolvedSecret> = {};
  for (const [name, reference] of Object.entries(definitions ?? {})) {
    result[name] = new EnvironmentSecret(reference);
  }
  return Object.freeze(result) as ResolvedSecrets<T>;
}

export function redactSecrets(value: string, definitions?: SecretDefinitions): string {
  let redacted = value;
  for (const reference of Object.values(definitions ?? {})) {
    const secret = process.env[reference.environmentVariable];
    if (secret) {
      redacted = redacted.split(secret).join(`<secret:${reference.environmentVariable}>`);
    }
  }
  return redacted;
}

