// Browser-side preview bridge bundled into app.js by HST preview server.
// Uses only standard browser Web APIs so it bundles cleanly for JS and BRS previews.

export interface PreviewBridgeConfig {
  sessionId: string;
  previewId?: string;
  basePath: string;
  reuseSession: boolean;
}

export interface ClientDevicePreset {
  id: string;
  model: string;
  modelDisplayName: string;
  modelType: 'STB' | 'TV';
  osVersion: { major: string; minor: string; revision: string; build: string };
  version: string;
  graphicsPlatform: 'opengl';
  displayMode: string;
  videoMode: string;
  displayAspectRatio: '16x9' | '4x3';
  resolution: { width: number; height: number; name: 'SD' | 'HD' | 'FHD' };
  features: string[];
  countryCode: string;
  locale: string;
  connectionType: string;
  internetReachable: boolean;
  linkStatus: boolean;
  audioGuideEnabled: boolean;
  channelClientId: string;
  rida: string;
  ridaTrackingDisabled: boolean;
}

export interface ClientServiceResult {
  ok: boolean;
  kind: 'response' | 'mismatch' | 'error' | 'aborted';
  source: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  failureReason?: string;
  errorKind?: 'network' | 'timeout' | 'reset';
  matchedId?: string;
}

interface SessionSnapshot {
  sessionId: string;
  preset: string;
  reused: boolean;
  device: ClientDevicePreset;
  registry: Record<string, Record<string, string>>;
  spaceAvailable: number;
}

class LocalRegistryCache {
  private readonly sections = new Map<string, Map<string, string>>();
  private readonly encoder = new TextEncoder();
  private used = 0;

  constructor(initial: Record<string, Record<string, string>> = {}) {
    this.restore(initial);
  }

  restore(data: Record<string, Record<string, string>>): void {
    this.sections.clear();
    this.used = 0;
    for (const [section, entries] of Object.entries(data)) {
      this.writeMulti(section, entries);
    }
  }

  read(section: string, key: string): string | null {
    return this.sections.get(section)?.get(key) ?? null;
  }

  readMulti(section: string, keys: string[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const key of keys) {
      const value = this.read(section, key);
      if (value !== null) out[key] = value;
    }
    return out;
  }

  write(section: string, key: string, value: string): boolean {
    return this.writeMulti(section, { [key]: value });
  }

  writeMulti(section: string, values: Record<string, string>): boolean {
    const entries = this.sections.get(section) ?? new Map<string, string>();
    let needed = entries.size ? 0 : this.bytes(section);
    const changes = Object.entries(values);
    for (const [key, value] of changes) {
      if (typeof value !== 'string') return false;
      const prev = entries.get(key);
      needed += this.bytes(value) + (prev === undefined ? this.bytes(key) : -this.bytes(prev));
    }
    if (needed > this.getSpaceAvailable()) return false;
    for (const [key, value] of changes) entries.set(key, value);
    if (entries.size) {
      this.sections.set(section, entries);
      this.used += needed;
    }
    return true;
  }

  delete(section: string, key?: string): boolean {
    const entries = this.sections.get(section);
    if (!entries) return false;
    if (key === undefined) {
      for (const [name, value] of entries) this.used -= this.bytes(name) + this.bytes(value);
    } else {
      const value = entries.get(key);
      if (value === undefined) return false;
      this.used -= this.bytes(key) + this.bytes(value);
      entries.delete(key);
      if (entries.size) return true;
    }
    this.used -= this.bytes(section);
    return this.sections.delete(section);
  }

  getSectionList(): string[] {
    return Array.from(this.sections.keys());
  }

  getKeyList(section: string): string[] {
    return Array.from(this.sections.get(section)?.keys() ?? []);
  }

  getSpaceAvailable(): number {
    return 32 * 1024 - this.used;
  }

  private bytes(value: string): number {
    return this.encoder.encode(value).length;
  }
}

export interface PreviewSessionClient {
  readonly sessionId: string;
  readonly preset: string;
  readonly reused: boolean;
  readonly device: ClientDevicePreset;
  readonly registry: {
    read(section: string, key: string): string | null;
    readMulti(section: string, keys: string[]): Record<string, string>;
    write(section: string, key: string, value: string): boolean;
    writeMulti(section: string, values: Record<string, string>): boolean;
    delete(section: string, key?: string): boolean;
    getSectionList(): string[];
    getKeyList(section: string): string[];
    getSpaceAvailable(): number;
    flush(): boolean;
  };
  updateDevice(patch: Partial<ClientDevicePreset>): Promise<ClientDevicePreset>;
  reset(): Promise<SessionSnapshot>;
  getInfo(): Promise<SessionSnapshot>;
  serviceRequest(
    request: { method?: string; url: string; headers?: Record<string, string>; body?: string },
    signal?: AbortSignal
  ): Promise<ClientServiceResult>;
  serviceRequestSync(request: {
    method?: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
  }): ClientServiceResult;
}

export async function createPreviewSessionClient(config: PreviewBridgeConfig): Promise<PreviewSessionClient> {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const endpoint = (suffix: string) => `${config.basePath}/__hst${suffix}`;
  const authHeaders = (json = false): Record<string, string> => ({
    'X-HST-Session': config.sessionId,
    ...(config.previewId ? { 'X-Preview': config.previewId } : {}),
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  });

  function sendSync(suffix: string, payload: unknown): { status: number; data?: unknown } {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint(suffix), false);
    const headers = authHeaders(true);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.send(JSON.stringify(payload));
    if (!xhr.responseText) return { status: xhr.status };
    try {
      return { status: xhr.status, data: JSON.parse(xhr.responseText) };
    } catch {
      return { status: xhr.status };
    }
  }

  async function fetchSnapshot(): Promise<SessionSnapshot> {
    const res = await nativeFetch(endpoint('/session'), {
      method: 'GET',
      headers: authHeaders(false),
    });
    if (!res.ok) throw Error(`Failed to load HST preview session (${res.status}).`);
    return (await res.json()) as SessionSnapshot;
  }

  let snapshot = await fetchSnapshot();
  const cache = new LocalRegistryCache(snapshot.registry);

  function syncRegistryMutation(payload: Record<string, unknown>): void {
    sendSync('/session/registry', payload);
  }

  const client: PreviewSessionClient = {
    get sessionId() {
      return snapshot.sessionId;
    },
    get preset() {
      return snapshot.preset;
    },
    get reused() {
      return snapshot.reused;
    },
    get device() {
      return {
        ...snapshot.device,
        osVersion: { ...snapshot.device.osVersion },
        resolution: { ...snapshot.device.resolution },
        features: [...snapshot.device.features],
      };
    },
    registry: {
      read: (section, key) => cache.read(section, key),
      readMulti: (section, keys) => cache.readMulti(section, keys),
      write(section, key, value) {
        const ok = cache.write(section, key, value);
        if (ok) syncRegistryMutation({ op: 'write', section, key, value });
        return ok;
      },
      writeMulti(section, values) {
        const ok = cache.writeMulti(section, values);
        if (ok) syncRegistryMutation({ op: 'writeMulti', section, values });
        return ok;
      },
      delete(section, key) {
        const ok = cache.delete(section, key);
        if (ok) syncRegistryMutation({ op: 'delete', section, key });
        return ok;
      },
      getSectionList: () => cache.getSectionList(),
      getKeyList: section => cache.getKeyList(section),
      getSpaceAvailable: () => cache.getSpaceAvailable(),
      flush() {
        syncRegistryMutation({ op: 'flush' });
        return true;
      },
    },
    async updateDevice(patch) {
      const res = await nativeFetch(endpoint('/session/device'), {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw Error(`Failed to update HST preview device preset (${res.status}).`);
      const data = (await res.json()) as { device: ClientDevicePreset };
      snapshot = { ...snapshot, device: data.device };
      return client.device;
    },
    async reset() {
      const res = await nativeFetch(endpoint('/session/reset'), {
        method: 'POST',
        headers: authHeaders(true),
        body: '{}',
      });
      if (!res.ok) throw Error(`Failed to reset HST preview session (${res.status}).`);
      snapshot = (await res.json()) as SessionSnapshot;
      cache.restore(snapshot.registry);
      return snapshot;
    },
    async getInfo() {
      snapshot = await fetchSnapshot();
      cache.restore(snapshot.registry);
      return snapshot;
    },
    async serviceRequest(request, signal) {
      const res = await nativeFetch(endpoint('/service/request'), {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(request),
        signal,
      });
      if (!res.ok) {
        return {
          ok: false,
          kind: 'error',
          source: 'mismatch',
          status: -6,
          headers: {},
          body: '',
          failureReason: `HST service proxy error (${res.status})`,
        };
      }
      return (await res.json()) as ClientServiceResult;
    },
    serviceRequestSync(request) {
      const response = sendSync('/service/request', request);
      if (response.status !== 200 || !response.data) {
        return {
          ok: false,
          kind: 'error',
          source: 'mismatch',
          status: -6,
          headers: {},
          body: '',
          failureReason: `HST service proxy error (${response.status})`,
        };
      }
      return response.data as ClientServiceResult;
    },
  };

  (globalThis as unknown as { __hstPreviewSession?: PreviewSessionClient }).__hstPreviewSession = client;
  return client;
}

function normalizeFetchHeaders(input?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input) return out;
  if (input instanceof Headers) {
    input.forEach((value, key) => {
      out[key] = value;
    });
  } else if (Array.isArray(input)) {
    for (const [key, value] of input) out[key] = value;
  } else {
    for (const [key, value] of Object.entries(input)) out[key] = String(value);
  }
  return out;
}

export async function installJsSessionBridge(config: PreviewBridgeConfig): Promise<PreviewSessionClient> {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const client = await createPreviewSessionClient(config);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const resolved = new URL(rawUrl, location.href);
    // Keep same-origin preview/app asset requests on the preview server directly.
    if (resolved.origin === location.origin) {
      return nativeFetch(input, init);
    }
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = normalizeFetchHeaders(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    let body: string | undefined;
    if (init?.body !== undefined && init.body !== null) {
      body = typeof init.body === 'string' ? init.body : String(init.body);
    } else if (input instanceof Request && input.body !== null) {
      body = await input.clone().text();
    }
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const result = await client.serviceRequest({ method, url: resolved.toString(), headers, body }, signal ?? undefined);
    if (result.kind === 'aborted') {
      throw new DOMException(result.failureReason || 'The operation was aborted.', 'AbortError');
    }
    if (result.kind === 'error') {
      throw new TypeError(result.failureReason || 'Local preview service error');
    }
    const responseBody =
      result.status === 204 || result.status === 205 || result.status === 304 ? null : result.body;
    return new Response(responseBody, {
      status: result.status,
      headers: result.headers,
    });
  };

  return client;
}

export interface BrsBridgeHelpers {
  aa: (obj: Record<string | symbol, unknown>) => Record<string | symbol, unknown>;
  nativeList: (items: string[]) => unknown;
  ro: symbol;
  portBinding: () => {
    getmessageport: () => { pushMessage: (msg: unknown) => void } | undefined;
    setmessageport: (port: unknown) => void;
  };
}

export function installBrsSessionBridge(
  R: {
    createobject: (type: string, ...args: unknown[]) => unknown;
    fromData: (value: unknown) => unknown;
    each: (value: unknown) => string[];
    get: (value: unknown, key: string) => unknown;
  },
  client: PreviewSessionClient,
  helpers: BrsBridgeHelpers
): void {
  const { aa, nativeList, ro, portBinding } = helpers;
  const originalCreate = R.createobject.bind(R);
  let nextTransferId = 1;

  function urlEvent(identity: number, result: ClientServiceResult) {
    const responseHeaders = R.fromData(result.headers ?? {});
    return aa({
      [ro]: 'roUrlEvent',
      getint: () => 1,
      getresponsecode: () => result.status,
      getstring: () => result.body ?? '',
      getfailurereason: () => result.failureReason ?? '',
      getresponseheaders: () => responseHeaders,
      getsourceidentity: () => identity,
    });
  }

  R.createobject = (typeName: string, ...args: unknown[]) => {
    const lower = String(typeName).toLowerCase();
    if (lower === 'roregistry') {
      return aa({
        [ro]: 'roRegistry',
        getsectionlist: () => nativeList(client.registry.getSectionList()),
        getspaceavailable: () => client.registry.getSpaceAvailable(),
        delete: (name: string) => client.registry.delete(name),
        flush: () => client.registry.flush(),
      });
    }
    if (lower === 'roregistrysection') {
      const sectionName = String(args[0] ?? '');
      return aa({
        [ro]: 'roRegistrySection',
        getkeylist: () => nativeList(client.registry.getKeyList(sectionName)),
        exists: (key: string) => client.registry.read(sectionName, key) !== null,
        read: (key: string) => client.registry.read(sectionName, key) ?? '',
        readmulti: (keys: string[]) => R.fromData(client.registry.readMulti(sectionName, Array.from(keys ?? []))),
        write: (key: string, value: string) => client.registry.write(sectionName, key, value),
        writemulti: (data: unknown) =>
          client.registry.writeMulti(
            sectionName,
            Object.fromEntries(R.each(data).map(key => [key, R.get(data, key) as string]))
          ),
        delete: (key: string) => client.registry.delete(sectionName, key),
        flush: () => client.registry.flush(),
      });
    }
    if (lower === 'rodeviceinfo') {
      const base = originalCreate(typeName, ...args) as Record<string | symbol, unknown>;
      return Object.assign(base, {
        getmodel: () => client.device.model,
        getmodeldisplayname: () => client.device.modelDisplayName,
        getmodeltype: () => client.device.modelType,
        getosversion: () => R.fromData(client.device.osVersion),
        getversion: () => client.device.version,
        getgraphicsplatform: () => client.device.graphicsPlatform,
        getdisplaymode: () => client.device.displayMode,
        getvideomode: () => client.device.videoMode,
        getdisplayaspectratio: () => client.device.displayAspectRatio,
        getuiresolution: () => R.fromData(client.device.resolution),
        getcountrycode: () => client.device.countryCode,
        getcurrentlocale: () => client.device.locale,
        getconnectiontype: () => client.device.connectionType,
        getinternetstatus: () => client.device.internetReachable,
        getlinkstatus: () => client.device.linkStatus,
        isaudioguideenabled: () => client.device.audioGuideEnabled,
        hasfeature: (feature: string) => client.device.features.includes(String(feature)),
        getchannelclientid: () => client.device.channelClientId,
        getrida: () => client.device.rida,
        isridatrackingdisabled: () => client.device.ridaTrackingDisabled,
      });
    }
    if (lower === 'rourltransfer') {
      const identity = nextTransferId++;
      const binding = portBinding();
      let uri = '';
      let methodOverride: string | undefined;
      let requestHeaders: Record<string, string> = {};
      let status = 0;
      let failureReason = '';
      let responseHeaders: Record<string, string> = {};
      let pending: { controller: AbortController } | undefined;

      function startAsync(defaultMethod: string, body?: string): boolean {
        if (pending || !uri) return false;
        const controller = new AbortController();
        const current = { controller };
        pending = current;
        const port = binding.getmessageport();
        const method = methodOverride ?? defaultMethod;
        const targetUrl = uri;
        const headers = { ...requestHeaders };
        client
          .serviceRequest({ method, url: targetUrl, headers, body }, controller.signal)
          .then(result => {
            if (pending !== current) return;
            pending = undefined;
            if (result.kind === 'aborted' || controller.signal.aborted) return;
            status = result.status;
            failureReason = result.failureReason ?? '';
            responseHeaders = result.headers ?? {};
            if (port && binding.getmessageport() === port) {
              port.pushMessage(urlEvent(identity, result));
            }
          })
          .catch(() => {
            if (pending !== current) return;
            pending = undefined;
          });
        return true;
      }

      function runSync(defaultMethod: string, body?: string): string {
        if (!uri) return '';
        const method = methodOverride ?? defaultMethod;
        const result = client.serviceRequestSync({ method, url: uri, headers: { ...requestHeaders }, body });
        status = result.status;
        failureReason = result.failureReason ?? '';
        responseHeaders = result.headers ?? {};
        return result.body ?? '';
      }

      return aa({
        [ro]: 'roUrlTransfer',
        ...binding,
        setport: binding.setmessageport,
        getidentity: () => identity,
        seturl(value: string) {
          uri = String(value ?? '');
        },
        geturl: () => uri,
        setrequest(value: string) {
          methodOverride = value ? String(value).toUpperCase() : undefined;
        },
        getrequest: () => methodOverride ?? 'GET',
        addheader(name: string, value: string) {
          requestHeaders[String(name)] = String(value);
          return true;
        },
        setheaders(data: unknown) {
          requestHeaders = {};
          for (const key of R.each(data)) requestHeaders[key] = String(R.get(data, key));
          return true;
        },
        setcertificatesfile: () => true,
        initclientcertificates: () => true,
        enableencodings: () => true,
        retainbodyonerror: () => true,
        asyncgettostring: () => startAsync('GET'),
        asyncpostfromstring: (body: string) => startAsync('POST', String(body ?? '')),
        asynchead: () => startAsync('HEAD'),
        asynccancel() {
          if (!pending) return false;
          const active = pending;
          pending = undefined;
          active.controller.abort();
          return true;
        },
        gettostring: () => runSync('GET'),
        postfromstring: (body: string) => runSync('POST', String(body ?? '')),
        getresponsecode: () => status,
        getfailurereason: () => failureReason,
        getresponseheaders: () => R.fromData(responseHeaders),
      });
    }
    return originalCreate(typeName, ...args);
  };
}
