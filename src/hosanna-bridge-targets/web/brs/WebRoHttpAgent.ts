/* eslint-disable @typescript-eslint/no-explicit-any */

import { ISGIHttpAgent } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from './WebBrsComponent';

type HeaderMap = Record<string, string>;


export class WebRoHttpAgent extends WebBrsComponent implements ISGIHttpAgent {
  constructor() {
    super('roHttpAgent');
  }
  private headers: HeaderMap = {};
  private cookiesEnabled = false;
  private certificatesFilePath: string | null = null;
  private certificatesDepth: number | null = null;
  private clientCertsInitialized = false;



  /** Add a single header (case-insensitive keys) */
  AddHeader(name: string, value: string): boolean {
    if (!name) return false;
    this.headers[name.toLowerCase()] = String(value);
    return true;
  }

  /** Add/overwrite multiple headers from a map */
  SetHeaders(nameValueMap: any): boolean {
    if (!nameValueMap || typeof nameValueMap !== "object") return false;
    for (const [k, v] of Object.entries(nameValueMap)) {
      if (k) this.headers[k.toLowerCase()] = String(v);
    }
    return true;
  }

  /** Enable cookie handling (controls whether fetch uses credentials) */
  EnableCookies(): any {
    this.cookiesEnabled = true;
  }

  /** Clear cookies (same-origin only; best-effort) */
  ClearCookies(): any {
    // Browser can only clear cookies for current origin and visible path scope.
    // We expire all name= parts we can see.
    const all = document.cookie.split(";").map(c => c.trim());
    for (const pair of all) {
      const eq = pair.indexOf("=");
      const name = eq >= 0 ? pair.slice(0, eq) : pair;
      // Expire at root path; domain scoping is limited in JS.
      document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  }

  /** Add cookies (same-origin). Accepts string "a=b; c=d" or object map */
  AddCookies(cookies: any): boolean {
    try {
      if (!this.cookiesEnabled) this.cookiesEnabled = true;

      if (typeof cookies === "string") {
        // Split on ';' and set each cookie
        cookies.split(";").forEach(part => {
          const p = part.trim();
          if (!p) return;
          // Set as session cookie at root path
          document.cookie = `${p}; path=/`;
        });
        return true;
      }

      if (cookies && typeof cookies === "object") {
        for (const [k, v] of Object.entries(cookies)) {
          document.cookie = `${k}=${encodeURIComponent(String(v))}; path=/`;
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /** Get cookies visible to this page (domain/path constraints apply) */
  GetCookies(domain: string, path: string): any {
    // Browsers do not expose other domains' cookies. Return current-origin only.
    // We return a map for convenience.
    const out: Record<string, string> = {};
    document.cookie.split(";").forEach(c => {
      const [k, ...rest] = c.trim().split("=");
      if (!k) return;
      out[k] = decodeURIComponent(rest.join("=") || "");
    });
    return out;
  }

  /** Stub: browsers use system trust; cannot load arbitrary CA bundles */
  SetCertificatesFile(path: string): boolean {
    this.certificatesFilePath = path || null;
    // No-op in browser; return true to mimic Roku success.
    return true;
  }

  /** Stub: browsers don’t expose verification depth */
  SetCertificatesDepth(depth: number): any {
    this.certificatesDepth = Number.isFinite(depth) ? depth : null;
  }

  /** Stub: no client cert injection from JS; servers can request TLS client auth, but the browser UI handles it */
  InitClientCertificates(): boolean {
    this.clientCertsInitialized = true; // pretend success
    return true;
  }

  // ---------- Helpers you can use in your app ----------

  /** Build a RequestInit with this agent's headers & cookie policy merged in */
  applyTo(init: RequestInit = {}): RequestInit {
    const mergedHeaders: HeaderMap = {
      ...(init.headers as any || {}),
      ...this.headers,
    };
    const withCreds: RequestInit = {
      ...init,
      headers: mergedHeaders,
    };
    if (this.cookiesEnabled) {
      // Send cookies (same-origin by default; cross-origin if CORS allows)
      withCreds.credentials = withCreds.credentials ?? "include";
    }
    return withCreds;
  }

  /** Convenience: perform a fetch using the agent's settings */
  async fetch(url: string, init?: RequestInit): Promise<Response> {
    return fetch(url, this.applyTo(init));
  }
}