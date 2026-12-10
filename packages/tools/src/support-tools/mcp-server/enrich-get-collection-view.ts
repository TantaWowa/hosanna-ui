/**
 * Post-process GetCollectionView MCP responses without changing the Hosanna app.
 * Parses the `message` JSON string and adds row-count hints for agents.
 */

export function enrichGetCollectionViewMcpResult(result: unknown): unknown {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return result;
  }
  const rec = result as Record<string, unknown>;
  const msg = rec.message;
  if (typeof msg !== 'string') {
    return result;
  }
  try {
    const parsed: unknown = JSON.parse(msg);
    if (!Array.isArray(parsed)) {
      return result;
    }
    const next = parsed.map((cv) => enrichOneCollectionView(cv));
    return { ...rec, message: JSON.stringify(next) };
  } catch {
    return result;
  }
}

function enrichOneCollectionView(cv: unknown): unknown {
  if (!cv || typeof cv !== 'object' || Array.isArray(cv)) {
    return cv;
  }
  const o = cv as Record<string, unknown>;
  const rows = o.rows;
  if (!Array.isArray(rows)) {
    return o;
  }

  let serializedRowCount = 0;
  let rowsTruncatedInPayload = false;

  for (const r of rows) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      continue;
    }
    const row = r as Record<string, unknown>;
    if (row.id === '__truncated__') {
      rowsTruncatedInPayload = true;
      continue;
    }
    const label = row.label;
    if (typeof label === 'string' && label.includes('more rows')) {
      rowsTruncatedInPayload = true;
      continue;
    }
    if (row.type === 'row') {
      serializedRowCount++;
    }
  }

  return {
    ...o,
    mcpSerializedRowCount: serializedRowCount,
    mcpRowsTruncatedInPayload: rowsTruncatedInPayload,
  };
}
