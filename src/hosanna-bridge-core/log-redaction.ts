export const REDACTED_LOG_VALUE = '[REDACTED]';

const MAX_REDACTION_DEPTH = 6;

const SENSITIVE_EXACT_KEYS: Record<string, boolean> = {
  authorization: true,
  proxyauthorization: true,
  cookie: true,
  setcookie: true,
  credentials: true,
  apikey: true,
  xapikey: true,
  xauthtoken: true,
  xaccesstoken: true,
  xrefreshtoken: true,
  bearer: true,
  jwt: true,
  ticket: true,
  verificationticket: true,
  pin: true,
  newpin: true,
  currentpin: true,
  oldpin: true,
  parentalpin: true,
  pincode: true,
  otp: true,
  otpcode: true,
  code: true,
  verificationcode: true,
  resetcode: true,
  signincode: true,
  authcode: true,
  handoffcode: true,
  devicecode: true,
};

const SENSITIVE_KEY_SUBSTRINGS = [
  'password',
  'passwd',
  'passcode',
  'token',
  'secret',
  'privatekey',
  'apikey',
  'authorization',
  'cookie',
  'credential',
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[-_\s]/g, '');
}

export function isSensitiveLogKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (!normalized) return false;
  if (SENSITIVE_EXACT_KEYS[normalized] === true) return true;
  for (let i = 0; i < SENSITIVE_KEY_SUBSTRINGS.length; i++) {
    if (normalized.indexOf(SENSITIVE_KEY_SUBSTRINGS[i]) >= 0) {
      return true;
    }
  }
  return false;
}

export function redactLogHeaders(
  headers?: Record<string, string>,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers || typeof headers !== 'object') {
    return result;
  }
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const value = headers[key];
    if (isSensitiveLogKey(key)) {
      result[key] = REDACTED_LOG_VALUE;
    } else if (typeof value === 'string') {
      const name = key.toLowerCase();
      result[key] = name === 'location' || name === 'content-location' || name === 'referer'
        ? redactLogUrl(value)
        : redactLogString(value);
    } else {
      result[key] = String(value);
    }
  }
  return result;
}

function redactQueryPart(query: string): string {
  const pairs = query.split('&');
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const rawKey = pair.substring(0, eqIndex);
    let decodedKey = rawKey;
    try {
      decodedKey = decodeURIComponent(rawKey);
    } catch {
      decodedKey = rawKey;
    }
    if (isSensitiveLogKey(decodedKey)) {
      pairs[i] = rawKey + '=' + REDACTED_LOG_VALUE;
    } else {
      pairs[i] = rawKey + '=' + redactInlineTokens(pair.substring(eqIndex + 1));
    }
  }
  return pairs.join('&');
}

function redactUrlBase(base: string): string {
  const scheme = base.indexOf('://');
  const start = scheme >= 0 ? scheme + 3 : base.indexOf('//') === 0 ? 2 : -1;
  if (start >= 0) {
    const slash = base.indexOf('/', start);
    const authorityEnd = slash < 0 ? base.length : slash;
    const at = base.substring(start, authorityEnd).lastIndexOf('@');
    if (at >= 0) {
      base = base.substring(0, start) + REDACTED_LOG_VALUE + base.substring(start + at);
    }
  }
  return redactInlineTokens(base);
}

export function redactLogUrl(url: string): string {
  if (typeof url !== 'string' || url.length === 0) {
    return url;
  }
  // Fragments are local to the client. OAuth callbacks can carry credentials there.
  const hashIndex = url.indexOf('#');
  const requestUrl = hashIndex < 0 ? url : url.substring(0, hashIndex);
  const qIndex = requestUrl.indexOf('?');
  if (qIndex < 0) return redactUrlBase(requestUrl);
  const base = redactUrlBase(requestUrl.substring(0, qIndex));
  return base + '?' + redactQueryPart(requestUrl.substring(qIndex + 1));
}

function redactInlineTokens(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ' + REDACTED_LOG_VALUE)
    .replace(/\bBasic\s+[A-Za-z0-9._~+/=-]+/gi, 'Basic ' + REDACTED_LOG_VALUE)
    .replace(/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, REDACTED_LOG_VALUE);
}

function isKeyChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    ch === '_' ||
    ch === '-'
  );
}

function skipLogWhitespace(input: string, index: number): number {
  while (index < input.length) {
    const ch = input.charAt(index);
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') break;
    index++;
  }
  return index;
}

function redactTextKeyValues(input: string): string {
  let index = 0;
  while (index < input.length) {
    const ch = input.charAt(index);
    let key: string;
    let afterKey: number;
    if (ch === '"' || ch === "'") {
      const closingQuote = input.indexOf(ch, index + 1);
      if (closingQuote < 0) {
        index++;
        continue;
      }
      key = input.substring(index + 1, closingQuote);
      afterKey = closingQuote + 1;
      // A quoted message may itself contain a credential assignment.
      index++;
    } else if (isKeyChar(ch)) {
      const start = index;
      index++;
      while (index < input.length && isKeyChar(input.charAt(index))) index++;
      key = input.substring(start, index);
      afterKey = index;
    } else {
      index++;
      continue;
    }

    const separator = skipLogWhitespace(input, afterKey);
    const delimiter = input.charAt(separator);
    if ((delimiter === ':' || delimiter === '=') && isSensitiveLogKey(key)) {
      // Free-form log text has no reliable value boundary. A credential can span
      // lines, contain quotes, or include several semicolon-separated cookie values.
      return input.substring(0, separator + 1) + REDACTED_LOG_VALUE;
    }
  }
  return input;
}

export function redactLogString(value: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    return value;
  }
  const trimmed = value.trim();
  if (trimmed.length < 2) return value;
  const first = trimmed.charAt(0);
  const last = trimmed.charAt(trimmed.length - 1);
  if ((first === '{' && last === '}') || (first === '[' && last === ']' && trimmed !== REDACTED_LOG_VALUE)) {
    try {
      const parsed = JSON.parse(trimmed);
      // Roku's ParseJson returns invalid when parsing fails.
      if (parsed && typeof parsed === 'object') return JSON.stringify(redactLogValue(parsed, 0));
    } catch {
      // Fall through to text redaction for truncated or malformed JSON strings.
    }
  }
  return redactTextKeyValues(redactInlineTokens(value));
}

export function redactLogValue(value: unknown, depth: number = 0): unknown {
  if (value === undefined || value === null) return value;
  const valueType = typeof value;
  if (valueType === 'string') return redactLogString(value as string);
  if (valueType === 'number' || valueType === 'boolean') return value;
  if (valueType === 'function') return '[Function]';

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactLogString(value.message),
    };
  }

  if (depth >= MAX_REDACTION_DEPTH) {
    return '[MaxDepth]';
  }

  if (Array.isArray(value)) {
    const items: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      items.push(redactLogValue(value[i], depth + 1));
    }
    return items;
  }

  if (valueType === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    const result: Record<string, unknown> = {};
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const entry = record[key];
      if (isSensitiveLogKey(key)) {
        result[key] = REDACTED_LOG_VALUE;
      } else if (key.toLowerCase() === 'headers' && entry && typeof entry === 'object' && !Array.isArray(entry)) {
        result[key] = redactLogHeaders(entry as Record<string, string>);
      } else if (key.toLowerCase() === 'url' && typeof entry === 'string') {
        result[key] = redactLogUrl(entry);
      } else {
        result[key] = redactLogValue(entry, depth + 1);
      }
    }
    return result;
  }

  return redactLogString(String(value));
}

export function redactLogError(error: unknown): string {
  if (error instanceof Error) {
    return redactLogString(error.message || error.name || 'Unknown error');
  }
  if (typeof error === 'string') {
    return redactLogString(error);
  }
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.length > 0) {
      return redactLogString(message);
    }
    try {
      return JSON.stringify(redactLogValue(error, 0));
    } catch {
      return 'Unknown error';
    }
  }
  return redactLogString(String(error));
}
