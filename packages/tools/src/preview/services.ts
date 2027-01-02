import { lstatSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { checkedPath, PreviewInputError } from './input';

export const REDACTED_VALUE = '[REDACTED]';

export const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
  'x-xsrf-token',
  'x-session-token',
  'x-amz-security-token',
]);

export const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'api_key',
  'apikey',
  'key',
  'secret',
  'client_secret',
  'password',
  'passwd',
  'auth',
  'authorization',
  'session',
  'session_id',
  'sig',
  'signature',
]);

export const SENSITIVE_BODY_KEYS = new Set([
  'password',
  'passwd',
  'secret',
  'client_secret',
  'clientsecret',
  'token',
  'access_token',
  'accesstoken',
  'refresh_token',
  'refreshtoken',
  'id_token',
  'idtoken',
  'api_key',
  'apikey',
  'authorization',
  'cookie',
  'creditcard',
  'credit_card',
  'cardnumber',
  'card_number',
  'cvv',
  'cvc',
  'ssn',
]);

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const CREDENTIAL_VALUE_PATTERN = /^(?:bearer|basic)\s+\S+/i;
const VALID_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

export type PreviewServiceErrorKind = 'network' | 'timeout' | 'reset';

export interface PreviewFixtureResponse {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  json?: unknown;
  bodyFile?: string;
  delayMs?: number;
  error?: PreviewServiceErrorKind | { kind: PreviewServiceErrorKind; message?: string };
}

export interface PreviewFixtureRule {
  id?: string;
  method?: string | string[];
  url: string;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  bodyContains?: string;
  preset?: string;
  response?: PreviewFixtureResponse;
  responses?: PreviewFixtureResponse[];
  cycle?: boolean;
}

export interface PreviewFixtureConfig {
  fixtures?: PreviewFixtureRule[];
  recordings?: string[];
  devEndpoints?: string[];
}

export interface PreviewRecordingEntry {
  request: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
  };
  response: {
    status: number;
    headers?: Record<string, string>;
    body?: string;
    delayMs?: number;
  };
}

export interface PreviewRecording {
  version?: 1;
  redacted: true;
  recordedAt?: string;
  entries: PreviewRecordingEntry[];
}

export interface RawPreviewRecording {
  version?: number;
  redacted?: boolean;
  recordedAt?: string;
  entries: PreviewRecordingEntry[];
}

export interface PreviewServiceRequest {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
}

export type PreviewServiceSource = 'fixture' | 'recording' | 'resources' | 'dev-endpoint' | 'mismatch';

export interface PreviewServiceResult {
  ok: boolean;
  kind: 'response' | 'mismatch' | 'error' | 'aborted';
  source: PreviewServiceSource;
  status: number;
  headers: Record<string, string>;
  body: string;
  failureReason?: string;
  errorKind?: PreviewServiceErrorKind;
  matchedId?: string;
}

export interface SessionServiceHistoryEntry {
  method: string;
  url: string;
  source: PreviewServiceSource;
  kind: PreviewServiceResult['kind'];
  status: number;
  matchedId?: string;
  errorKind?: PreviewServiceErrorKind;
}

export interface SessionServiceState {
  sequenceCounts: Map<string, number>;
  history: SessionServiceHistoryEntry[];
}

interface CompiledResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  delayMs: number;
  error?: { kind: PreviewServiceErrorKind; message: string };
}

export interface CompiledRule {
  key: string;
  id?: string;
  source: 'fixture' | 'recording';
  methods: Set<string> | '*';
  urlExact?: string;
  urlPrefix?: string;
  ignoreSensitiveQuery: boolean;
  query?: Record<string, string>;
  headers?: Record<string, string>;
  bodyContains?: string;
  preset?: string;
  responses: CompiledResponse[];
  cycle: boolean;
}

export interface LoadedPreviewServiceConfig {
  rules: CompiledRule[];
  devEndpoints: string[];
}

export interface PreviewServiceRouterOptions {
  fixtures?: string;
  recordings?: string[];
  devEndpoints?: string[];
  resources?: string;
  extraConfig?: LoadedPreviewServiceConfig;
}

export interface PreviewServiceRouter {
  readonly hasConfiguredSources: boolean;
  readonly devEndpoints: readonly string[];
  dispatch(
    request: PreviewServiceRequest,
    state: SessionServiceState,
    presetName?: string,
    signal?: AbortSignal
  ): Promise<PreviewServiceResult>;
}

export function createSessionServiceState(): SessionServiceState {
  return { sequenceCounts: new Map(), history: [] };
}

export function resetSessionServiceState(state: SessionServiceState): void {
  state.sequenceCounts.clear();
  state.history.length = 0;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeHeaderMap(headers?: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  for (const [name, value] of Object.entries(headers)) {
    result[name.toLowerCase()] = String(value);
  }
  return result;
}

function isRedactedOrEmpty(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || trimmed === REDACTED_VALUE;
}

export function redactUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username) parsed.username = REDACTED_VALUE;
    if (parsed.password) parsed.password = REDACTED_VALUE;
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
        parsed.searchParams.set(key, REDACTED_VALUE);
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function stripSensitiveHeaders(headers?: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  for (const [name, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADER_NAMES.has(name.toLowerCase())) continue;
    result[name.toLowerCase()] = String(value);
  }
  return result;
}

export function redactJsonValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return CREDENTIAL_VALUE_PATTERN.test(value.trim()) ? REDACTED_VALUE : value;
  }
  if (Array.isArray(value)) {
    return value.map(item => redactJsonValue(item));
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (SENSITIVE_BODY_KEYS.has(key.toLowerCase())) {
        out[key] = REDACTED_VALUE;
      } else {
        out[key] = redactJsonValue(item);
      }
    }
    return out;
  }
  return value;
}

function redactBodyText(body?: string): string | undefined {
  if (body === undefined) return undefined;
  const trimmed = body.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.stringify(redactJsonValue(JSON.parse(body)));
    } catch {
      // Fall through to plain-text bearer/basic redaction when body is not valid JSON.
    }
  }
  return body.replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, REDACTED_VALUE);
}

/**
 * Produce a safe, redacted recording copy without modifying the original input.
 */
export function redactRecording(raw: RawPreviewRecording): PreviewRecording {
  if (!isPlainRecord(raw) || !Array.isArray(raw.entries)) {
    throw new PreviewInputError('Expected recording JSON with an entries array.');
  }
  const entries: PreviewRecordingEntry[] = raw.entries.map((entry, index) => {
    if (!isPlainRecord(entry) || !isPlainRecord(entry.request) || !isPlainRecord(entry.response)) {
      throw new PreviewInputError(`Invalid recording entry at index ${index}.`);
    }
    return {
      request: {
        method: String(entry.request.method || 'GET').toUpperCase(),
        url: redactUrl(String(entry.request.url || '')),
        ...(entry.request.headers ? { headers: stripSensitiveHeaders(entry.request.headers) } : {}),
        ...(entry.request.body !== undefined ? { body: redactBodyText(String(entry.request.body)) } : {}),
      },
      response: {
        status: Number(entry.response.status ?? 200),
        ...(entry.response.headers ? { headers: stripSensitiveHeaders(entry.response.headers) } : {}),
        ...(entry.response.body !== undefined ? { body: redactBodyText(String(entry.response.body)) } : {}),
        ...(entry.response.delayMs !== undefined ? { delayMs: Number(entry.response.delayMs) } : {}),
      },
    };
  });
  return {
    version: 1,
    redacted: true,
    ...(raw.recordedAt ? { recordedAt: String(raw.recordedAt) } : {}),
    entries,
  };
}

function assertCleanHeaders(headers: Record<string, string> | undefined, context: string, allowRedacted: boolean): void {
  if (!headers) return;
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase();
    const text = String(value);
    if (SENSITIVE_HEADER_NAMES.has(lower)) {
      if (!allowRedacted || !isRedactedOrEmpty(text)) {
        throw new PreviewInputError(
          `Refused sensitive header "${name}" in ${context}. Remove credentials or redact recordings before loading.`
        );
      }
    }
    if (CREDENTIAL_VALUE_PATTERN.test(text.trim())) {
      throw new PreviewInputError(
        `Refused credential token in header "${name}" of ${context}. Keep credentials out of preview fixtures and recordings.`
      );
    }
  }
}

function assertCleanUrl(rawUrl: string, context: string, allowRedacted: boolean): URL {
  const withoutWildcard = rawUrl.endsWith('*') ? rawUrl.slice(0, -1) : rawUrl;
  let parsed: URL;
  try {
    parsed = new URL(withoutWildcard);
  } catch {
    throw new PreviewInputError(`Invalid URL "${rawUrl}" in ${context}.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new PreviewInputError(`Unsupported URL protocol "${parsed.protocol}" in ${context}. Use http:// or https://.`);
  }
  if (parsed.username || parsed.password) {
    if (!allowRedacted || !isRedactedOrEmpty(parsed.username) || !isRedactedOrEmpty(parsed.password)) {
      throw new PreviewInputError(`Refused credentials in URL of ${context}.`);
    }
  }
  for (const [key, value] of parsed.searchParams.entries()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      if (!allowRedacted || !isRedactedOrEmpty(value)) {
        throw new PreviewInputError(
          `Refused sensitive query parameter "${key}" in ${context}. Remove or redact credentials before loading.`
        );
      }
    }
  }
  return parsed;
}

function assertCleanJsonValue(value: unknown, context: string, allowRedacted: boolean, path = ''): void {
  if (typeof value === 'string') {
    if (CREDENTIAL_VALUE_PATTERN.test(value.trim())) {
      throw new PreviewInputError(`Refused credential token at ${path || 'body'} in ${context}.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertCleanJsonValue(item, context, allowRedacted, `${path}[${index}]`));
    return;
  }
  if (isPlainRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      const next = path ? `${path}.${key}` : key;
      if (SENSITIVE_BODY_KEYS.has(key.toLowerCase())) {
        if (typeof item === 'string' && allowRedacted && isRedactedOrEmpty(item)) continue;
        throw new PreviewInputError(
          `Refused sensitive field "${next}" in ${context}. Use redacted recordings or synthetic non-credential fields.`
        );
      }
      assertCleanJsonValue(item, context, allowRedacted, next);
    }
  }
}

function assertCleanBody(body: string | undefined, context: string, allowRedacted: boolean): void {
  if (!body) return;
  const trimmed = body.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      assertCleanJsonValue(JSON.parse(body), context, allowRedacted);
      return;
    } catch (error) {
      if (error instanceof PreviewInputError) throw error;
    }
  }
  if (/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/i.test(body)) {
    throw new PreviewInputError(`Refused credential token in body of ${context}.`);
  }
}

export function validateDevEndpoint(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('*')) {
    throw new PreviewInputError(`Invalid opt-in development endpoint "${rawUrl}". Provide an explicit loopback URL.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new PreviewInputError(`Invalid opt-in development endpoint "${rawUrl}".`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new PreviewInputError(`Development endpoint must use http:// or https://: ${rawUrl}`);
  }
  if (parsed.username || parsed.password) {
    throw new PreviewInputError(`Development endpoint must not include credentials: ${rawUrl}`);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new PreviewInputError(
      `Development endpoints must target a loopback host (127.0.0.1, localhost, or ::1): ${rawUrl}`
    );
  }
  parsed.search = '';
  parsed.hash = '';
  const normalized = parsed.toString();
  return normalized.length > parsed.origin.length + 1 && normalized.endsWith('/')
    ? normalized.slice(0, -1)
    : normalized;
}

function matchesDevEndpoint(targetUrl: string, endpointPrefix: string): boolean {
  let target: URL;
  let endpoint: URL;
  try {
    target = new URL(targetUrl);
    endpoint = new URL(endpointPrefix);
  } catch {
    return false;
  }
  if (target.origin !== endpoint.origin) return false;
  const prefixPath = endpoint.pathname;
  if (prefixPath === '/' || prefixPath === '') return true;
  if (target.pathname === prefixPath) return true;
  const withSlash = prefixPath.endsWith('/') ? prefixPath : prefixPath + '/';
  return target.pathname.startsWith(withSlash);
}

function compileResponse(
  rawInput: PreviewFixtureResponse,
  baseDir: string | undefined,
  context: string,
  allowRedacted: boolean
): CompiledResponse {
  if (!isPlainRecord(rawInput)) {
    throw new PreviewInputError(`Invalid response object in ${context}.`);
  }
  const raw = rawInput as PreviewFixtureResponse;
  const status = raw.status === undefined ? 200 : Number(raw.status);
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    throw new PreviewInputError(`Invalid HTTP status "${raw.status}" in ${context}. Expected 100-599.`);
  }
  const delayMs = raw.delayMs === undefined ? 0 : Number(raw.delayMs);
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new PreviewInputError(`Invalid delayMs "${raw.delayMs}" in ${context}. Expected a non-negative number.`);
  }
  assertCleanHeaders(raw.headers, context, allowRedacted);
  const headers = stripSensitiveHeaders(raw.headers);

  let error: CompiledResponse['error'];
  if (raw.error !== undefined) {
    const kind = typeof raw.error === 'string' ? raw.error : raw.error?.kind;
    if (kind !== 'network' && kind !== 'timeout' && kind !== 'reset') {
      throw new PreviewInputError(`Unsupported simulated error "${String(kind)}" in ${context}. Use network, timeout, or reset.`);
    }
    const defaultMessages: Record<PreviewServiceErrorKind, string> = {
      network: 'Simulated local network error',
      timeout: 'Simulated local request timeout',
      reset: 'Simulated local connection reset',
    };
    const message =
      typeof raw.error === 'object' && raw.error?.message ? String(raw.error.message) : defaultMessages[kind];
    error = { kind, message };
  }

  let body = '';
  if (raw.bodyFile !== undefined) {
    if (!baseDir) {
      throw new PreviewInputError(`bodyFile requires a fixture file directory in ${context}.`);
    }
    const target = resolve(baseDir, String(raw.bodyFile));
    checkedPath(baseDir, target);
    body = readFileSync(target, 'utf8');
  } else if (raw.json !== undefined) {
    assertCleanJsonValue(raw.json, context, allowRedacted);
    body = JSON.stringify(raw.json);
    if (!headers['content-type']) headers['content-type'] = 'application/json; charset=utf-8';
  } else if (raw.body !== undefined) {
    body = String(raw.body);
    if (!headers['content-type']) headers['content-type'] = 'text/plain; charset=utf-8';
  }
  assertCleanBody(body, context, allowRedacted);
  return { status, headers, body, delayMs, error };
}

function compileMethods(method: string | string[] | undefined, context: string): Set<string> | '*' {
  if (method === undefined) return new Set(['GET']);
  if (method === '*') return '*';
  const list = Array.isArray(method) ? method : [method];
  const result = new Set<string>();
  for (const item of list) {
    const upper = String(item).toUpperCase();
    if (upper === '*') return '*';
    if (!VALID_METHODS.has(upper)) {
      throw new PreviewInputError(`Unsupported HTTP method "${item}" in ${context}.`);
    }
    result.add(upper);
  }
  return result;
}

function compileFixtureRule(
  rule: PreviewFixtureRule,
  index: number,
  baseDir: string | undefined,
  fileLabel: string
): CompiledRule {
  const context = `${fileLabel} fixture[${index}]`;
  if (!isPlainRecord(rule) || typeof rule.url !== 'string' || !rule.url.trim()) {
    throw new PreviewInputError(`Expected a url string in ${context}.`);
  }
  assertCleanUrl(rule.url, context, false);
  assertCleanHeaders(rule.headers, context, false);
  if (rule.query) {
    for (const [k, v] of Object.entries(rule.query)) {
      if (SENSITIVE_QUERY_KEYS.has(k.toLowerCase()) && !isRedactedOrEmpty(String(v))) {
        throw new PreviewInputError(`Refused sensitive query match "${k}" in ${context}.`);
      }
    }
  }
  const rawResponses = rule.responses?.length ? rule.responses : [rule.response ?? {}];
  const responses = rawResponses.map((item, rIndex) =>
    compileResponse(item, baseDir, `${context}.responses[${rIndex}]`, false)
  );
  const url = rule.url.trim();
  return {
    key: `fixture:${fileLabel}:${index}`,
    id: rule.id ?? `fixture-${index}`,
    source: 'fixture',
    methods: compileMethods(rule.method, context),
    ...(url.endsWith('*') ? { urlPrefix: url.slice(0, -1) } : { urlExact: url }),
    ignoreSensitiveQuery: false,
    query: rule.query ? Object.fromEntries(Object.entries(rule.query).map(([k, v]) => [k, String(v)])) : undefined,
    headers: rule.headers ? normalizeHeaderMap(rule.headers) : undefined,
    bodyContains: rule.bodyContains !== undefined ? String(rule.bodyContains) : undefined,
    preset: rule.preset !== undefined ? String(rule.preset) : undefined,
    responses,
    cycle: Boolean(rule.cycle),
  };
}

function readJsonFile(filePath: string, label: string): unknown {
  const fullPath = resolve(filePath);
  const info = lstatSync(fullPath, { throwIfNoEntry: false });
  if (!info || !info.isFile()) {
    throw new PreviewInputError(`${label} file not found: ${fullPath}`);
  }
  try {
    return JSON.parse(readFileSync(fullPath, 'utf8'));
  } catch {
    throw new PreviewInputError(`Invalid JSON in ${label} file: ${fullPath}`);
  }
}

export function loadRedactedRecording(filePath: string): PreviewRecording {
  const fullPath = resolve(filePath);
  const parsed = readJsonFile(fullPath, 'Recording');
  if (!isPlainRecord(parsed) || parsed.redacted !== true || !Array.isArray(parsed.entries)) {
    throw new PreviewInputError(
      `Recording must be explicitly redacted (redacted: true) with an entries array: ${fullPath}`
    );
  }
  const entries: PreviewRecordingEntry[] = parsed.entries.map((entry, index) => {
    const context = `${fullPath} entry[${index}]`;
    if (!isPlainRecord(entry) || !isPlainRecord(entry.request) || !isPlainRecord(entry.response)) {
      throw new PreviewInputError(`Invalid recording entry at ${context}.`);
    }
    const method = String(entry.request.method || 'GET').toUpperCase();
    const url = String(entry.request.url || '');
    assertCleanUrl(url, `${context}.request`, true);
    assertCleanHeaders(entry.request.headers as Record<string, string> | undefined, `${context}.request`, true);
    assertCleanBody(
      entry.request.body !== undefined ? String(entry.request.body) : undefined,
      `${context}.request`,
      true
    );
    assertCleanHeaders(entry.response.headers as Record<string, string> | undefined, `${context}.response`, true);
    assertCleanBody(
      entry.response.body !== undefined ? String(entry.response.body) : undefined,
      `${context}.response`,
      true
    );
    return {
      request: {
        method,
        url,
        ...(entry.request.headers ? { headers: stripSensitiveHeaders(entry.request.headers as Record<string, string>) } : {}),
        ...(entry.request.body !== undefined ? { body: String(entry.request.body) } : {}),
      },
      response: {
        status: Number(entry.response.status ?? 200),
        ...(entry.response.headers ? { headers: stripSensitiveHeaders(entry.response.headers as Record<string, string>) } : {}),
        ...(entry.response.body !== undefined ? { body: String(entry.response.body) } : {}),
        ...(entry.response.delayMs !== undefined ? { delayMs: Number(entry.response.delayMs) } : {}),
      },
    };
  });
  return {
    version: 1,
    redacted: true,
    ...(parsed.recordedAt ? { recordedAt: String(parsed.recordedAt) } : {}),
    entries,
  };
}

export function compileRecordingRules(recording: PreviewRecording, label: string): CompiledRule[] {
  const grouped = new Map<string, { method: string; url: string; responses: CompiledResponse[]; firstIndex: number }>();
  recording.entries.forEach((entry, index) => {
    const method = entry.request.method.toUpperCase();
    const normalizedUrl = canonicalUrlForMatching(entry.request.url, true);
    const groupKey = `${method} ${normalizedUrl}`;
    const compiled = compileResponse(
      {
        status: entry.response.status,
        headers: entry.response.headers,
        body: entry.response.body,
        delayMs: entry.response.delayMs,
      },
      undefined,
      `${label} recording[${index}]`,
      true
    );
    const existing = grouped.get(groupKey);
    if (existing) {
      existing.responses.push(compiled);
    } else {
      grouped.set(groupKey, { method, url: entry.request.url, responses: [compiled], firstIndex: index });
    }
  });
  return Array.from(grouped.values()).map((group, index) => ({
    key: `recording:${label}:${index}`,
    id: `recording-${group.firstIndex}`,
    source: 'recording',
    methods: new Set([group.method]),
    urlExact: group.url,
    ignoreSensitiveQuery: true,
    responses: group.responses,
    cycle: false,
  }));
}

export function loadPreviewFixtures(filePath: string): LoadedPreviewServiceConfig {
  const fullPath = resolve(filePath);
  const baseDir = dirname(fullPath);
  const parsed = readJsonFile(fullPath, 'Fixtures');

  const rules: CompiledRule[] = [];
  const devEndpoints: string[] = [];

  if (Array.isArray(parsed)) {
    parsed.forEach((item, index) => {
      rules.push(compileFixtureRule(item as PreviewFixtureRule, index, baseDir, fullPath));
    });
    return { rules, devEndpoints };
  }

  if (!isPlainRecord(parsed)) {
    throw new PreviewInputError(`Fixtures file must contain a JSON object or array of fixture rules: ${fullPath}`);
  }

  const config = parsed as PreviewFixtureConfig;
  if (config.fixtures !== undefined) {
    if (!Array.isArray(config.fixtures)) {
      throw new PreviewInputError(`Expected "fixtures" to be an array in ${fullPath}.`);
    }
    config.fixtures.forEach((item, index) => {
      rules.push(compileFixtureRule(item, index, baseDir, fullPath));
    });
  }

  if (config.recordings !== undefined) {
    if (!Array.isArray(config.recordings)) {
      throw new PreviewInputError(`Expected "recordings" to be an array of paths in ${fullPath}.`);
    }
    for (const rel of config.recordings) {
      const target = resolve(baseDir, String(rel));
      checkedPath(baseDir, target);
      const recording = loadRedactedRecording(target);
      rules.push(...compileRecordingRules(recording, target));
    }
  }

  if (config.devEndpoints !== undefined) {
    if (!Array.isArray(config.devEndpoints)) {
      throw new PreviewInputError(`Expected "devEndpoints" to be an array of loopback URLs in ${fullPath}.`);
    }
    for (const endpoint of config.devEndpoints) {
      devEndpoints.push(validateDevEndpoint(String(endpoint)));
    }
  }

  return { rules, devEndpoints };
}

function canonicalUrlForMatching(rawUrl: string, ignoreSensitiveQuery: boolean): string {
  try {
    const parsed = new URL(rawUrl);
    if (ignoreSensitiveQuery) {
      for (const key of Array.from(parsed.searchParams.keys())) {
        if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
          parsed.searchParams.set(key, REDACTED_VALUE);
        }
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function matchesRule(
  rule: CompiledRule,
  method: string,
  url: string,
  parsedUrl: URL,
  headers: Record<string, string>,
  body: string,
  presetName?: string
): boolean {
  if (rule.preset && rule.preset !== presetName) return false;
  if (rule.methods !== '*' && !rule.methods.has(method)) return false;
  if (rule.urlExact !== undefined) {
    const expected = canonicalUrlForMatching(rule.urlExact, rule.ignoreSensitiveQuery);
    const actual = canonicalUrlForMatching(url, rule.ignoreSensitiveQuery);
    if (expected !== actual) {
      if (!rule.query) return false;
      const expectedParsed = new URL(rule.urlExact);
      if (expectedParsed.origin !== parsedUrl.origin || expectedParsed.pathname !== parsedUrl.pathname) return false;
    }
  } else if (rule.urlPrefix !== undefined) {
    if (!url.startsWith(rule.urlPrefix)) return false;
  }
  if (rule.query) {
    for (const [k, v] of Object.entries(rule.query)) {
      if (parsedUrl.searchParams.get(k) !== v) return false;
    }
  }
  if (rule.headers) {
    for (const [k, v] of Object.entries(rule.headers)) {
      if (headers[k] !== v) return false;
    }
  }
  if (rule.bodyContains !== undefined && !body.includes(rule.bodyContains)) return false;
  return true;
}

function delayWithSignal(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (ms <= 0) return Promise.resolve(!signal?.aborted);
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolveDelay => {
    const onAbort = () => {
      clearTimeout(timer);
      resolveDelay(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolveDelay(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function errorCodeForKind(kind: PreviewServiceErrorKind): number {
  switch (kind) {
    case 'timeout':
      return -28;
    case 'reset':
      return -56;
    default:
      return -6;
  }
}

function loadResourcesMap(resourcesPath?: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!resourcesPath) return map;
  for (const [path, bytes] of Object.entries(unzipSync(readFileSync(resourcesPath)))) {
    if (path.endsWith('/')) continue;
    if (!/^https?\/[^/]+\//.test(path)) {
      throw new PreviewInputError('Expected http/host/path or https/host/path in resources: ' + path);
    }
    if (!/\.map(?:[?#].*)?$/i.test(path)) {
      map.set(path.replace('/', '://'), strFromU8(bytes));
    }
  }
  return map;
}

export function createPreviewServiceRouter(options: PreviewServiceRouterOptions = {}): PreviewServiceRouter {
  const rules: CompiledRule[] = [];
  const devEndpointsSet = new Set<string>();

  if (options.extraConfig) {
    rules.push(...options.extraConfig.rules);
    for (const ep of options.extraConfig.devEndpoints) devEndpointsSet.add(ep);
  }
  if (options.fixtures) {
    const loaded = loadPreviewFixtures(options.fixtures);
    rules.push(...loaded.rules);
    for (const ep of loaded.devEndpoints) devEndpointsSet.add(ep);
  }
  for (const recPath of options.recordings ?? []) {
    const recording = loadRedactedRecording(recPath);
    rules.push(...compileRecordingRules(recording, resolve(recPath)));
  }
  for (const endpoint of options.devEndpoints ?? []) {
    devEndpointsSet.add(validateDevEndpoint(endpoint));
  }
  const resourcesMap = loadResourcesMap(options.resources);
  const devEndpoints = Array.from(devEndpointsSet);
  const hasConfiguredSources = rules.length > 0 || devEndpoints.length > 0 || resourcesMap.size > 0;

  function record(state: SessionServiceState, method: string, url: string, result: PreviewServiceResult): PreviewServiceResult {
    state.history.push({
      method,
      url: redactUrl(url),
      source: result.source,
      kind: result.kind,
      status: result.status,
      ...(result.matchedId ? { matchedId: result.matchedId } : {}),
      ...(result.errorKind ? { errorKind: result.errorKind } : {}),
    });
    return result;
  }

  return {
    hasConfiguredSources,
    devEndpoints,
    async dispatch(request, state, presetName, signal) {
      const method = String(request.method || 'GET').toUpperCase();
      if (!VALID_METHODS.has(method)) {
        return record(state, method, String(request.url || ''), {
          ok: false,
          kind: 'error',
          source: 'mismatch',
          status: -6,
          errorKind: 'network',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ error: `Unsupported HTTP method: ${method}` }),
          failureReason: `Unsupported HTTP method: ${method}`,
        });
      }
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(request.url);
      } catch {
        return record(state, method, String(request.url || ''), {
          ok: false,
          kind: 'error',
          source: 'mismatch',
          status: -6,
          errorKind: 'network',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ error: `Invalid request URL: ${request.url}` }),
          failureReason: `Invalid request URL: ${request.url}`,
        });
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return record(state, method, request.url, {
          ok: false,
          kind: 'error',
          source: 'mismatch',
          status: -6,
          errorKind: 'network',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ error: `Unsupported URL protocol: ${parsedUrl.protocol}` }),
          failureReason: `Unsupported URL protocol: ${parsedUrl.protocol}`,
        });
      }

      const safeHeaders = stripSensitiveHeaders(request.headers);
      const body = request.body !== undefined ? String(request.body) : '';

      // 1. Explicit fixtures and 2. Redacted recordings (ordered deterministically).
      for (const rule of rules) {
        if (!matchesRule(rule, method, request.url, parsedUrl, safeHeaders, body, presetName)) continue;
        const count = state.sequenceCounts.get(rule.key) ?? 0;
        state.sequenceCounts.set(rule.key, count + 1);
        const idx = rule.cycle
          ? count % rule.responses.length
          : Math.min(count, rule.responses.length - 1);
        const selected = rule.responses[idx];
        const completed = await delayWithSignal(selected.delayMs, signal);
        if (!completed || signal?.aborted) {
          return record(state, method, request.url, {
            ok: false,
            kind: 'aborted',
            source: rule.source,
            status: 0,
            headers: {},
            body: '',
            failureReason: 'Request cancelled',
            matchedId: rule.id,
          });
        }
        if (selected.error) {
          return record(state, method, request.url, {
            ok: false,
            kind: 'error',
            source: rule.source,
            status: errorCodeForKind(selected.error.kind),
            errorKind: selected.error.kind,
            headers: {},
            body: '',
            failureReason: selected.error.message,
            matchedId: rule.id,
          });
        }
        return record(state, method, request.url, {
          ok: true,
          kind: 'response',
          source: rule.source,
          status: selected.status,
          headers: { ...selected.headers },
          body: selected.body,
          matchedId: rule.id,
        });
      }

      // 3. Legacy --resources ZIP entries (GET only).
      if (method === 'GET' && resourcesMap.has(request.url)) {
        return record(state, method, request.url, {
          ok: true,
          kind: 'response',
          source: 'resources',
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
          body: resourcesMap.get(request.url)!,
        });
      }

      // 4. Opt-in loopback development endpoints (never forwards credentials or external redirects).
      const matchedEndpoint = devEndpoints.find(prefix => matchesDevEndpoint(request.url, prefix));
      if (matchedEndpoint) {
        const forwardHeaders: Record<string, string> = {};
        for (const [name, value] of Object.entries(safeHeaders)) {
          if (name === 'host' || name === 'origin' || name === 'referer' || name === 'content-length') continue;
          forwardHeaders[name] = value;
        }
        try {
          const upstream = await fetch(request.url, {
            method,
            headers: forwardHeaders,
            body: method === 'GET' || method === 'HEAD' ? undefined : body,
            redirect: 'manual',
            signal,
          });
          if (upstream.status >= 300 && upstream.status < 400) {
            const location = upstream.headers.get('location');
            if (location) {
              const redirectTarget = new URL(location, request.url).toString();
              if (!devEndpoints.some(prefix => matchesDevEndpoint(redirectTarget, prefix))) {
                return record(state, method, request.url, {
                  ok: false,
                  kind: 'error',
                  source: 'dev-endpoint',
                  status: -6,
                  errorKind: 'network',
                  headers: { 'content-type': 'application/json; charset=utf-8' },
                  body: JSON.stringify({
                    error: 'Blocked redirect outside opt-in loopback development endpoints',
                  }),
                  failureReason: 'Blocked redirect outside opt-in loopback development endpoints',
                  matchedId: matchedEndpoint,
                });
              }
            }
          }
          const responseText = await upstream.text();
          const responseHeaders: Record<string, string> = {};
          upstream.headers.forEach((value, name) => {
            const lower = name.toLowerCase();
            if (SENSITIVE_HEADER_NAMES.has(lower) || lower === 'content-length' || lower === 'transfer-encoding') {
              return;
            }
            responseHeaders[lower] = value;
          });
          return record(state, method, request.url, {
            ok: true,
            kind: 'response',
            source: 'dev-endpoint',
            status: upstream.status,
            headers: responseHeaders,
            body: responseText,
            matchedId: matchedEndpoint,
          });
        } catch (error) {
          if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
            return record(state, method, request.url, {
              ok: false,
              kind: 'aborted',
              source: 'dev-endpoint',
              status: 0,
              headers: {},
              body: '',
              failureReason: 'Request cancelled',
              matchedId: matchedEndpoint,
            });
          }
          const message = error instanceof Error ? error.message : 'Opt-in development endpoint request failed';
          return record(state, method, request.url, {
            ok: false,
            kind: 'error',
            source: 'dev-endpoint',
            status: -6,
            errorKind: 'network',
            headers: {},
            body: '',
            failureReason: message,
            matchedId: matchedEndpoint,
          });
        }
      }

      // 5. Local mismatch: never fall back to external network or production.
      const redacted = redactUrl(request.url);
      const failureReason = `No matching local fixture, redacted recording, or opt-in development endpoint for ${method} ${redacted}`;
      return record(state, method, request.url, {
        ok: false,
        kind: 'mismatch',
        source: 'mismatch',
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ error: failureReason, method, url: redacted }),
        failureReason,
      });
    },
  };
}
