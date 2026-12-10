/**
 * Canonical node-pool pristine field spec.
 *
 * Each entry defines both:
 * - fields that are REQUIRED in `nodePoolPristineDefaults` once app config is loaded
 * - fallback values used during bootstrap before app config is loaded
 *
 * Keep this as the single source of truth; other constants in this module are
 * derived from this spec.
 */
const NODE_POOL_PRISTINE_SPEC = {
  '*': {
    clippingRect: [-1000000000, -1000000000, 2147483000, 2147483000] as [number, number, number, number],
  },
  Poster: {
    bitmapMargins: { left: 0, top: 0, right: 0, bottom: 0 },
  },
  Video: {
    audioSelectionPreferences: { values: [], overrideSystem: false },
    subtitleSelectionPreferences: { values: [], overrideSystem: false },
  },
} as const;

/**
 * Required buckets/fields for validator and strict runtime checks.
 */
/**
 * Builder helper used instead of an IIFE to comply with
 * `@hosanna-eslint/no-iife-usage`.
 */
const buildNodePoolPristineRequired = (): Readonly<Record<string, readonly string[]>> => {
  const out: Record<string, string[]> = {};
  const buckets = Object.keys(NODE_POOL_PRISTINE_SPEC) as Array<keyof typeof NODE_POOL_PRISTINE_SPEC>;
  for (const bucket of buckets) {
    out[bucket] = Object.keys(NODE_POOL_PRISTINE_SPEC[bucket]);
  }
  return out;
};

export const NODE_POOL_PRISTINE_REQUIRED: Readonly<Record<string, readonly string[]>> = buildNodePoolPristineRequired();

/**
 * Built-in bootstrap fallbacks (used by NodePool before app config is loaded).
 */
/**
 * Builder helper used instead of an IIFE to comply with
 * `@hosanna-eslint/no-iife-usage`.
 */
const buildNodePoolRequiredFieldFallbacks = (): Readonly<Record<string, Record<string, unknown>>> => {
  const out: Record<string, Record<string, unknown>> = {};
  const buckets = Object.keys(NODE_POOL_PRISTINE_SPEC) as Array<keyof typeof NODE_POOL_PRISTINE_SPEC>;
  for (const bucket of buckets) {
    out[bucket] = {};
    const fields = NODE_POOL_PRISTINE_SPEC[bucket];
    const fieldNames = Object.keys(fields) as Array<keyof typeof fields>;
    for (const field of fieldNames) {
      out[bucket][field] = fields[field];
    }
  }
  return out;
};

export const NODE_POOL_REQUIRED_FIELD_FALLBACKS: Readonly<Record<string, Record<string, unknown>>> = buildNodePoolRequiredFieldFallbacks();
