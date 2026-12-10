import type {
  Hs2dStoreConfig,
  Hs2dStoreGrant,
  Hs2dStoreImage,
  Hs2dStorePackageConfig,
  Hs2dStorePurchaseType,
} from './Hs2dStoreTypes';

const PURCHASE_TYPES: Record<string, Hs2dStorePurchaseType> = {
  consumable: 'consumable',
  nonConsumable: 'nonConsumable',
  subscription: 'subscription',
};

export function hs2dParseStoreConfig(value: unknown): Hs2dStoreConfig {
  const raw = readObject(value);
  const packages = readArray(raw.packages);
  const parsed: Hs2dStorePackageConfig[] = [];
  const ids: Record<string, boolean> = {};
  const productIds: Record<string, boolean> = {};
  for (let i = 0; i < packages.length; i++) {
    const item = parsePackage(packages[i], i);
    if (ids[item.id]) {
      throw new Error('Duplicate Hs2d store package id: ' + item.id);
    }
    if (productIds[item.productId]) {
      throw new Error('Duplicate Hs2d store product id: ' + item.productId);
    }
    ids[item.id] = true;
    productIds[item.productId] = true;
    parsed.push(item);
  }
  return {
    title: readOptionalString(raw.title) ?? 'Store',
    restoreLabel: readOptionalString(raw.restoreLabel) ?? 'Restore purchases',
    packages: parsed,
  };
}

function parsePackage(value: unknown, index: number): Hs2dStorePackageConfig {
  const raw = readObject(value);
  const label = 'store.packages[' + index + ']';
  const id = readRequiredString(raw.id, label + '.id');
  const productId = readRequiredString(raw.productId, label + '.productId');
  const typeName = readRequiredString(raw.purchaseType, label + '.purchaseType');
  const purchaseType = PURCHASE_TYPES[typeName];
  if (!purchaseType) {
    throw new Error(label + '.purchaseType must be consumable, nonConsumable, or subscription');
  }
  const grants = readArray(raw.grants).map((grant, grantIndex) => parseGrant(grant, label + '.grants[' + grantIndex + ']'));
  if (grants.length === 0) {
    throw new Error(label + '.grants must contain at least one grant');
  }
  return {
    id,
    productId,
    purchaseType,
    title: readRequiredString(raw.title, label + '.title'),
    description: readRequiredString(raw.description, label + '.description'),
    image: parseImage(raw.image, label + '.image'),
    grants,
    badge: readOptionalString(raw.badge),
    emulatorPrice: readOptionalString(raw.emulatorPrice),
  };
}

function parseImage(value: unknown, label: string): Hs2dStoreImage {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  const raw = readObject(value);
  return {
    assetBundleId: readRequiredString(raw.assetBundleId, label + '.assetBundleId'),
    assetKey: readRequiredString(raw.assetKey, label + '.assetKey'),
    fallback: readOptionalString(raw.fallback),
  };
}

function parseGrant(value: unknown, label: string): Hs2dStoreGrant {
  const raw = readObject(value);
  const grantType = readRequiredString(raw.type, label + '.type');
  const id = readRequiredString(raw.id, label + '.id');
  if (grantType === 'entitlement') {
    return { type: grantType, id };
  }
  if (grantType === 'currency') {
    return { type: grantType, id, amount: readPositiveNumber(raw.amount, label + '.amount') };
  }
  if (grantType === 'inventory') {
    return { type: grantType, id, quantity: readPositiveNumber(raw.quantity, label + '.quantity') };
  }
  if (grantType === 'custom') {
    const quantity = raw.quantity === undefined ? undefined : readPositiveNumber(raw.quantity, label + '.quantity');
    return { type: grantType, id, quantity, data: raw.data };
  }
  throw new Error(label + '.type must be entitlement, currency, inventory, or custom');
}

function readObject(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function readArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function readRequiredString(value: unknown, label: string): string {
  const result = readOptionalString(value);
  if (!result) {
    throw new Error(label + ' is required');
  }
  return result;
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function readPositiveNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(label + ' must be a positive number');
  }
  return Math.floor(value);
}
