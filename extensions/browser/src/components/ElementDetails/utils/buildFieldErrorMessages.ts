import type { ErrorItemType } from '../../../types/store';
import { splitErrorFieldRef } from './splitErrorFieldRef';

/**
 * Maps property sheet field keys to tooltip text (error messages).
 * Multiple errors for one field are de-duplicated and joined with blank lines.
 */
export function buildFieldErrorMessagesFromItems(
  items: ErrorItemType[] | undefined,
  isHosannaTab: boolean,
  isSGTab: boolean
): Record<string, string> {
  if (!items?.length) return {};

  const byField: Record<string, Set<string>> = {};

  for (const errorItem of items) {
    const msg = errorItem?.error?.message;
    if (typeof msg !== 'string' || !msg.trim()) continue;
    const ef = errorItem?.errorField;
    if (!ef) continue;
    const raw = isHosannaTab ? ef.Hosanna : isSGTab ? ef.SG : undefined;
    const fields = splitErrorFieldRef(raw);
    if (fields.length === 0) continue;
    const trimmed = msg.trim();
    for (const f of fields) {
      if (!byField[f]) byField[f] = new Set<string>();
      byField[f].add(trimmed);
    }
  }

  const out: Record<string, string> = {};
  for (const [field, set] of Object.entries(byField)) {
    out[field] = Array.from(set).join('\n\n');
  }
  return out;
}
