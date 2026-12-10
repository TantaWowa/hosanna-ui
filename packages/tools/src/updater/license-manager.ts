import fs from 'fs';
import os from 'os';
import path from 'path';

/** Compiler license credentials and validation for the Keygen compiler distribution. */
export const KEYGEN_ACCOUNT_ID = '6c22b6d8-4461-427a-9850-d6774f9e3b94';
export const KEYGEN_HSC_PRODUCT_ID_DEFAULT = '58585235-7260-405b-b2fc-a8c179b3eb50';

export type LicenseValidation = {
  valid: boolean;
  code: string;
  detail: string;
  licenseId?: string;
  expiry?: string;
};

export type LicenseInfo = {
  validation: LicenseValidation;
  entitlements: string[];
};

export type LicenseCredential = {
  key: string;
  source: 'environment' | 'activated-file';
  filePath?: string;
};

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function getFetch(): FetchLike {
  return (globalThis as unknown as { fetch: FetchLike }).fetch;
}

export function getProductId(): string {
  const fromEnv = process.env.HOSANNA_KEYGEN_PRODUCT_ID;
  const productId = (fromEnv && fromEnv.trim()) || KEYGEN_HSC_PRODUCT_ID_DEFAULT;
  if (!productId) {
    throw new Error(
      'Hosanna compiler Keygen product is not configured. ' +
      'Set HOSANNA_KEYGEN_PRODUCT_ID for the compiler product.'
    );
  }
  return productId;
}

export function licenseKeyPath(): string {
  return path.join(os.homedir(), '.hosanna', 'license.key');
}

/** Resolve the canonical HSC credential without ever consulting maintainer credentials. */
export function getLicenseCredential(): LicenseCredential | undefined {
  const fromEnv = process.env.HSC_LICENSE_KEY;
  if (fromEnv && fromEnv.trim()) {
    return { key: fromEnv.trim(), source: 'environment' };
  }
  const filePath = licenseKeyPath();
  if (fs.existsSync(filePath)) {
    const key = fs.readFileSync(filePath, 'utf8').trim();
    if (key) return { key, source: 'activated-file', filePath };
  }
  return undefined;
}

export function getLicenseKey(): string | undefined {
  return getLicenseCredential()?.key;
}

export function requireLicenseCredential(): LicenseCredential {
  const credential = getLicenseCredential();
  if (!credential) {
    throw new Error(
      'No Hosanna license key found. Run "hst license:activate <key>" ' +
      'or set HSC_LICENSE_KEY in your environment.'
    );
  }
  return credential;
}

export function requireLicenseKey(): string {
  return requireLicenseCredential().key;
}

/** Explain configuration conflicts without ever including credential values. */
export function getLicenseConfigurationWarnings(candidateKey?: string): string[] {
  const warnings: string[] = [];
  const envKey = process.env.HSC_LICENSE_KEY?.trim();
  const filePath = licenseKeyPath();
  const storedKey = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8').trim() : undefined;
  const comparisonKey = candidateKey?.trim() || storedKey;

  if (envKey && comparisonKey && envKey !== comparisonKey) {
    warnings.push(
      `HSC_LICENSE_KEY overrides ${filePath} with a different license. ` +
      'Unset HSC_LICENSE_KEY or make it match the activated license.'
    );
  }

  const productOverride = process.env.HOSANNA_KEYGEN_PRODUCT_ID?.trim();
  if (productOverride && productOverride !== KEYGEN_HSC_PRODUCT_ID_DEFAULT) {
    warnings.push(
      'HOSANNA_KEYGEN_PRODUCT_ID overrides the built-in production product. ' +
      'Unset it outside isolated Keygen tests.'
    );
  }

  return warnings;
}

export function storeLicenseKey(key: string): string {
  const filePath = licenseKeyPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, key.trim() + '\n', { encoding: 'utf8', mode: 0o600 });
  return filePath;
}

export async function validateLicense(key: string): Promise<LicenseValidation> {
  const url = `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/licenses/actions/validate-key`;
  const res = await getFetch()(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/vnd.api+json',
      'Accept': 'application/vnd.api+json',
    },
    body: JSON.stringify({ meta: { key, scope: { product: getProductId() } } }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    meta?: { valid?: boolean; code?: string; detail?: string };
    data?: { id?: string; attributes?: { expiry?: string } };
    errors?: Array<{ title?: string; detail?: string }>;
  };
  if (!res.ok) {
    const detail = body?.errors?.map(e => e.detail || e.title).join('; ') || `HTTP ${res.status}`;
    throw new Error(`HSC license validation failed: ${detail}`);
  }
  return {
    valid: Boolean(body?.meta?.valid),
    code: body?.meta?.code || 'UNKNOWN',
    detail: body?.meta?.detail || '',
    licenseId: body?.data?.id,
    expiry: body?.data?.attributes?.expiry,
  };
}

type KeygenListBody<T> = {
  data?: T[];
  links?: { next?: string | null };
  errors?: Array<{ title?: string; detail?: string }>;
};

function keygenHeaders(key: string): HeadersInit {
  return {
    'Authorization': `License ${key}`,
    'Accept': 'application/vnd.api+json',
  };
}

async function listKeygenPages<T>(key: string, url: string, label: string): Promise<T[]> {
  const items: T[] = [];
  const visited = new Set<string>();
  let next: string | null | undefined = url;
  while (next) {
    if (visited.has(next)) throw new Error(`Keygen pagination loop while listing ${label}.`);
    visited.add(next);
    const res = await getFetch()(next, { method: 'GET', headers: keygenHeaders(key) });
    const body = (await res.json().catch(() => ({}))) as KeygenListBody<T>;
    if (!res.ok) {
      const detail = body.errors?.map(e => e.detail || e.title).join('; ') || `HTTP ${res.status}`;
      throw new Error(`Failed listing ${label}: ${detail}`);
    }
    items.push(...(body.data || []));
    next = body.links?.next;
  }
  return items;
}

export async function getLicenseEntitlements(key: string, licenseId: string): Promise<string[]> {
  const url = `https://api.keygen.sh/v1/accounts/${KEYGEN_ACCOUNT_ID}/licenses/${encodeURIComponent(licenseId)}/entitlements?limit=100`;
  const entitlements = await listKeygenPages<{ attributes?: { code?: string } }>(key, url, 'license entitlements');
  return entitlements.map(e => e.attributes?.code).filter((c): c is string => Boolean(c));
}

export async function getLicenseInfo(key: string): Promise<LicenseInfo> {
  const validation = await validateLicense(key);
  if (!validation.valid || !validation.licenseId) {
    return { validation, entitlements: [] };
  }
  const entitlements = await getLicenseEntitlements(key, validation.licenseId);
  return { validation, entitlements };
}
