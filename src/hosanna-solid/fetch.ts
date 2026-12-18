import type { ISGROByteArray } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNNode, IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { hsSetTimeout } from '@hs-src/hosanna-solid/bindings';
import { hsInvoke, type Props } from '@hs-src/hosanna-solid/properties';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { solidValueEqual } from '@hs-src/hosanna-solid/solid';

// The transport is GET-only. There is no JS engine, streaming body, browser cache or cookie jar.
type Entry = [string, string];
type Headers = Record<string, string> | Entry[] | { '@@iterator': unknown };
type Signal = Props & { aborted?: boolean; reason?: unknown };
type RequestSettings = Props & { headers?: Headers; method?: string; signal?: Signal; status?: number };
type Transfer = { status: number; body: string; headers?: Headers; failure?: string };
type Source = { body: string; bodyUsed: boolean };
type EventHandler = (event: { type: string; target: Signal }) => void;

function typeError(message: string) {
  return { name: 'TypeError', message };
}

function iterator(values: unknown[]): Props {
  const cursor = { index: 0 };
  const advance = () => {
    const index = cursor.index;
    if (index >= values.length) return { done: true, value: undefined };
    cursor.index = index + 1;
    return { done: false, value: values[index] };
  };
  return { next: advance };
}

export function hsIterable<T = unknown>(source: unknown[] | Props): T[] {
  if (Array.isArray(source)) return source as T[];
  const input = source.next ? source : hsInvoke<Props>(source['@@iterator'], []);
  const result: T[] = [];
  while (true) {
    const item = hsInvoke<{done: boolean; value: T}>(input.next, []);
    if (item.done) return result;
    result.push(item.value);
  }
}

function headerCollection(init?: Headers) {
  const fields: Record<string, string> = {};
  const cookies: string[] = [];
  const get = (key: string) => fields[key.toLowerCase()];
  const append = (key: string, input: string) => {
    if (!key || /[^!#$%&'*+.^_|\x60~0-9A-Za-z-]/.test(key) || /[\r\n]/.test(input)) throw typeError('Invalid HTTP header');
    const name = key.toLowerCase();
    const value = input.trim();
    if (name === 'set-cookie') cookies.push(value);
    const old = fields[name];
    fields[name] = old === undefined ? value : old + ', ' + value;
  };
  if (Array.isArray(init)) {
    for (let i = 0; i < init.length; i++) append(init[i][0], init[i][1]);
  } else if (init && (init as Props)['@@iterator']) {
    const pairs = hsIterable<Entry>(init);
    for (let i = 0; i < pairs.length; i++) append(pairs[i][0], pairs[i][1]);
  } else if (init) {
    const keys = Object.keys(init);
    for (let i = 0; i < keys.length; i++) append(keys[i], (init as Record<string, string>)[keys[i]]);
  }
  const sorted = () => Object.keys(fields).sort();
  const keys = () => iterator(sorted());
  const values = () => iterator(sorted().map(key => fields[key]));
  const entries = () => iterator(sorted().map(key => [key, fields[key]]));
  const forEach = (callback: (value: string, name: string) => void) => {
    const names = sorted();
    for (let i = 0; i < names.length; i++) hsInvoke(callback, [fields[names[i]], names[i]]);
  };
  return { get, append, keys, values, entries, forEach, '@@iterator': entries, getSetCookie: () => cookies.slice() };
}

function abortController() {
  const listeners: EventHandler[] = [];
  const state: Signal = { aborted: false, onabort: undefined, reason: undefined };
  const status: Props = {};
  state.addEventListener = (eventName: string, fn: EventHandler) => {
    if (eventName === 'abort') listeners.push(fn);
  };
  state.removeEventListener = (eventName: string, fn: EventHandler) => {
    if (eventName !== 'abort') return;
    for (let i = listeners.length - 1; i >= 0; i--) {
      if (solidValueEqual(listeners[i], fn)) listeners.splice(i, 1);
    }
  };
  state.throwIfAborted = () => {
    if (status.reason !== undefined) throw status.reason;
  };
  const abort = (reason?: unknown) => {
    if (state.aborted) return;
    state.aborted = true;
    state.reason = reason ?? { name: 'AbortError', message: 'The operation was aborted' };
    status.reason = state.reason;
    const event = { type: 'abort', target: state };
    hsInvoke(state.onabort, [event]);
    const active = listeners.slice();
    listeners.length = 0;
    for (let i = 0; i < active.length; i++) hsInvoke(active[i], [event]);
  };
  return { signal: state, abort };
}

function aborted(reason?: unknown) {
  const control = abortController();
  hsInvoke(control.abort, [reason]);
  return control.signal;
}

function timeout(ms: number) {
  if (ms < 0) throw typeError('Invalid timeout');
  const control = abortController();
  hsSetTimeout(() => { hsInvoke(control.abort, [{ name: 'TimeoutError', message: 'The operation timed out' }]); }, ms);
  return control.signal;
}

function anySignal(inputs: Signal[]) {
  const control = abortController();
  const cancel = (event: { target: Signal }) => hsInvoke(control.abort, [event.target.reason]);
  for (let i = 0; i < inputs.length; i++) {
    if (inputs[i].aborted) return aborted(inputs[i].reason);
  }
  hsInvoke(control.signal.addEventListener, ['abort', () => {
    for (let i = 0; i < inputs.length; i++) hsInvoke(inputs[i].removeEventListener, ['abort', cancel]);
  }]);
  for (let i = 0; i < inputs.length; i++) hsInvoke(inputs[i].addEventListener, ['abort', cancel]);
  return control.signal;
}

function toBytes(text: string) {
  const bytes = CreateObject<ISGROByteArray>('roByteArray');
  bytes.FromAsciiString(text);
  return bytes;
}

// Text-backed Blob only. The byte buffer is a public roByteArray, not a JS ArrayBuffer view.
export function hsIsBlob(input: unknown): boolean {
  return (input as Props)?.hsBlob === true;
}

function textBlob(parts: string[], options?: Props) {
  const body = parts.join('');
  const size = toBytes(body).Count();
  return { hsBlob: true, type: options?.type ?? '', size,
    text: () => HsPromise.resolve(body), arrayBuffer: () => HsPromise.resolve(toBytes(body)) };
}

function readForm(text: string, contentType: string) {
  if (!contentType.startsWith('application/x-www-form-urlencoded')) throw typeError('Expected a URL-encoded body');
  const rows = text.split('&');
  const fields: Record<string, string[]> = {};
  const decode = (value: string) => decodeURIComponent(value.split('+').join(' '));
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length === 0) continue;
    const split = rows[i].indexOf('=');
    const key = decode(split < 0 ? rows[i] : rows[i].slice(0, split));
    const value = split < 0 ? '' : decode(rows[i].slice(split + 1));
    if (!fields[key]) fields[key] = [];
    const bucket: string[] = fields[key];
    bucket.push(value);
  }
  return { get: (key: string) => fields[key]?.[0], getAll: (key: string) => fields[key] ?? [] };
}

export function hsTakeText(source: Source): string {
  if (source.bodyUsed) throw typeError('Body already consumed');
  source.bodyUsed = true;
  return source.body;
}

// The promise executor converts a failed body read or parse into a rejection.
function readBody<T>(read: () => T): HsPromise<T> {
  return new HsPromise<T>(resolve => resolve(read()));
}

// A method uses the receiver only while running. An unread response therefore has
// no response -> reader closure -> response cycle on a reference-counted Roku.
class TextBody {
  bodyUsed = false;
  body: string;
  private contentType: string;
  private copy: () => TextBody;

  constructor(meta: Props & { headers: ReturnType<typeof headerCollection> }, body: string, copy: () => TextBody) {
    Object.assign(this, meta);
    this.body = body;
    this.copy = copy;
    this.contentType = hsInvoke<string>(meta.headers.get, ['content-type']) ?? '';
  }

  text() { return readBody(() => hsTakeText(this)); }
  json() { return readBody(() => JSON.parse(hsTakeText(this))); }
  arrayBuffer() { return readBody(() => toBytes(hsTakeText(this))); }
  bytes() { return this.arrayBuffer(); }
  blob() { return readBody(() => textBlob([hsTakeText(this)], { type: this.contentType })); }
  formData() { return readBody(() => readForm(hsTakeText(this), this.contentType)); }

  clone(): TextBody {
    if (this.bodyUsed) throw typeError('Body already consumed');
    const copy = this.copy;
    return copy();
  }
}

type FetchResponse = TextBody & { ok: boolean; status: number; headers: ReturnType<typeof headerCollection> };

function responseData(body: string, init?: RequestSettings): FetchResponse {
  const status = init?.status ?? 200;
  if ((status < 200 || status > 599) && init?.type !== 'error') throw typeError('Invalid response status');
  const fields = { url: init?.url ?? '', status, ok: status >= 200 && status < 300, headers: headerCollection(init?.headers),
    statusText: init?.statusText ?? '', type: init?.type ?? 'default', redirected: false };
  return new TextBody(fields, body, () => responseData(body, init)) as FetchResponse;
}

function requestData(url: string, init?: RequestSettings): TextBody {
  if (!url.includes(':/')) throw typeError('Absolute URL required');
  const method: string = init?.method ?? 'GET';
  if (method.toUpperCase() !== 'GET' || init?.body !== undefined) throw typeError('Only GET is supported');
  const fields = { url, method: 'GET', headers: headerCollection(init?.headers), mode: init?.mode ?? 'cors',
    credentials: init?.credentials ?? 'same-origin', cache: init?.cache ?? 'default', redirect: init?.redirect ?? 'follow',
    referrer: init?.referrer ?? 'about:client', referrerPolicy: init?.referrerPolicy ?? '', integrity: init?.integrity ?? '',
    keepalive: init?.keepalive ?? false, signal: init?.signal ?? abortController().signal, duplex: 'half' };
  return new TextBody(fields, '', () => requestData(url, init));
}

export function hsFetch(input: string | (RequestSettings & { url: string }), options?: RequestSettings) {
  return new HsPromise<FetchResponse>((resolve, reject) => {
    const url = typeof input === 'string' ? input : input.url;
    const config = typeof input === 'string' ? options : { ...input, ...options };
    const method = config?.method ?? 'GET';
    if (typeof url !== 'string' || typeof method !== 'string' || method.toUpperCase() !== 'GET' || config?.body) {
      reject(typeError('Only read-only GET URLs are supported'));
      return;
    }
    const signal = config?.signal;
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const worker = CreateObject<ISGNNode>('roSGNode', 'HsSolidFetch');
    worker.setField('url', url);
    const cancel = () => {
      worker.unobserveFieldScoped('response');
      worker.setField('control', 'stop');
      reject(signal?.reason);
    };
    if (signal) hsInvoke(signal.addEventListener, ['abort', cancel]);
    worker.observeFieldScoped('response', (event: IROSGNodeEvent<Transfer>) => {
      worker.unobserveFieldScoped('response');
      if (signal) hsInvoke(signal.removeEventListener, ['abort', cancel]);
      const response = event.getData();
      const status = response.status;
      if (status <= 0 || status > 599) reject(typeError(response.failure ?? 'Transfer failed'));
      else resolve(responseData(response.body, { status, url, type: 'basic', headers: response.headers }));
    });
    worker.setField('control', 'run');
  });
}

export function hsWebGlobals(): Props {
  // A raw BrightScript function cannot own the static Response methods.
  // An arrow gives HSC a callable closure record with writable fields.
  const Response = ((body: string, init?: RequestSettings) => responseData(body, init)) as typeof responseData & {
    error: () => TextBody;
    json: (value: unknown, options?: RequestSettings) => TextBody;
    redirect: (url: string, status?: number) => TextBody;
  };
  Response.error = () => responseData('', { status: 0, type: 'error' });
  Response.json = (value: unknown, options?: RequestSettings) => {
    const data = JSON.stringify(value);
    if (data === undefined) throw typeError('Invalid JSON value');
    const headers = headerCollection(options?.headers);
    if (!hsInvoke(headers.get, ['content-type'])) hsInvoke(headers.append, ['content-type', 'application/json']);
    return responseData(data, { ...options, headers });
  };
  Response.redirect = (url: string, status = 302) => {
    if (![301, 302, 303, 307, 308].includes(status) || !url.includes(':/')) throw typeError('Invalid redirect');
    return responseData('', { status, headers: { location: url } });
  };
  return { fetch: hsFetch, Headers: headerCollection, Request: requestData, Response,
    Blob: textBlob, AbortController: abortController, AbortSignal: { abort: aborted, timeout, any: anySignal } };
}

export function hsWebApi<T = unknown>(name: string, args: unknown[]): T {
  const registry = hsWebGlobals();
  if (!registry[name]) throw typeError('Unavailable on BrightScript: ' + name);
  return hsInvoke(registry[name], args);
}
