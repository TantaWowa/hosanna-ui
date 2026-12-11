/* eslint-disable @typescript-eslint/no-explicit-any */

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
      result[key] = redactInlineTokens(value);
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

export function redactLogUrl(url: string): string {
  if (typeof url !== 'string' || url.length === 0) {
    return url;
  }
  const qIndex = url.indexOf('?');
  if (qIndex < 0) {
    return redactInlineTokens(url);
  }
  const base = url.substring(0, qIndex);
  const rest = url.substring(qIndex + 1);
  const hashIndex = rest.indexOf('#');
  if (hashIndex < 0) {
    return base + '?' + redactQueryPart(rest);
  }
  const query = rest.substring(0, hashIndex);
  const fragment = rest.substring(hashIndex + 1);
  return base + '?' + redactQueryPart(query) + '#' + redactInlineTokens(fragment);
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

function redactTextKeyValues(input: string): string {
  let out = '';
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input.charAt(i);
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const closeIdx = input.indexOf(quote, i + 1);
      if (closeIdx > i + 1) {
        const keyCandidate = input.substring(i + 1, closeIdx);
        let j = closeIdx + 1;
        while (j < len && (input.charAt(j) === ' ' || input.charAt(j) === '\t')) j++;
        if (j < len && (input.charAt(j) === ':' || input.charAt(j) === '=') && isSensitiveLogKey(keyCandidate)) {
          const sep = input.charAt(j);
          j++;
          while (j < len && (input.charAt(j) === ' ' || input.charAt(j) === '\t')) j++;
          if (j < len && (input.charAt(j) === '"' || input.charAt(j) === "'")) {
            const valQuote = input.charAt(j);
            let k = j + 1;
            while (k < len) {
              if (input.charAt(k) === '\\' && k + 1 < len) {
                k += 2;
                continue;
              }
              if (input.charAt(k) === valQuote) break;
              k++;
            }
            out += quote + keyCandidate + quote + sep + valQuote + REDACTED_LOG_VALUE + valQuote;
            i = k < len ? k + 1 : len;
            continue;
          }
          let k = j;
          while (k < len && input.charAt(k) !== ',' && input.charAt(k) !== '}' && input.charAt(k) !== ']' && input.charAt(k) !== ' ' && input.charAt(k) !== '&' && input.charAt(k) !== '\n' && input.charAt(k) !== '\r') {
            k++;
          }
          out += quote + keyCandidate + quote + sep + '"' + REDACTED_LOG_VALUE + '"';
          i = k;
          continue;
        }
      }
      out += ch;
      i++;
      continue;
    }

    if (isKeyChar(ch) && (i === 0 || !isKeyChar(input.charAt(i - 1)))) {
      let endKey = i;
      while (endKey < len && isKeyChar(input.charAt(endKey))) endKey++;
      const keyCandidate = input.substring(i, endKey);
      let j = endKey;
      while (j < len && (input.charAt(j) === ' ' || input.charAt(j) === '\t')) j++;
      if (j < len && (input.charAt(j) === '=' || input.charAt(j) === ':') && isSensitiveLogKey(keyCandidate)) {
        const sep = input.charAt(j);
        j++;
        while (j < len && (input.charAt(j) === ' ' || input.charAt(j) === '\t')) j++;
        let k = j;
        if (k < len && (input.charAt(k) === '"' || input.charAt(k) === "'")) {
          const valQuote = input.charAt(k);
          k++;
          while (k < len) {
            if (input.charAt(k) === '\\' && k + 1 < len) {
              k += 2;
              continue;
            }
            if (input.charAt(k) === valQuote) {
              k++;
              break;
            }
            k++;
          }
        } else {
          while (k < len && input.charAt(k) !== '&' && input.charAt(k) !== ',' && input.charAt(k) !== ';' && input.charAt(k) !== ' ' && input.charAt(k) !== '\n' && input.charAt(k) !== '\r' && input.charAt(k) !== '}' && input.charAt(k) !== ']') {
            k++;
          }
        }
        out += keyCandidate + sep + REDACTED_LOG_VALUE;
        i = k;
        continue;
      }
      out += keyCandidate;
      i = endKey;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function redactLogString(value: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    return value;
  }
  const trimmed = value.trim();
  if (trimmed.length > 1 && (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[')) {
    try {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(redactLogValue(parsed, 0));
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
