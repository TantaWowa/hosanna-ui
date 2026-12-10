/**
 * Search GetCollectionView payloads for rowLabel / cellTitle / labels when the HS view
 * hierarchy does not contain the same strings (common for CollectionView rows).
 */

export function findMatchesInCollectionViewPayload(
  getCollectionViewResult: unknown,
  queryLower: string,
  maxResults: number
): Array<{ _hid: string; id?: string; label?: string; text?: string; matchedOn: string }> {
  const matches: Array<{ _hid: string; id?: string; label?: string; text?: string; matchedOn: string }> = [];
  if (!getCollectionViewResult || typeof getCollectionViewResult !== 'object' || Array.isArray(getCollectionViewResult)) {
    return matches;
  }
  const rec = getCollectionViewResult as Record<string, unknown>;
  const msg = rec.message;
  if (typeof msg !== 'string') {
    return matches;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(msg);
  } catch {
    return matches;
  }
  if (!Array.isArray(parsed)) {
    return matches;
  }

  for (const cv of parsed) {
    if (!cv || typeof cv !== 'object' || Array.isArray(cv) || matches.length >= maxResults) {
      continue;
    }
    const rows = (cv as { rows?: unknown }).rows;
    if (!Array.isArray(rows)) {
      continue;
    }
    for (const r of rows) {
      if (!r || typeof r !== 'object' || Array.isArray(r) || matches.length >= maxResults) {
        continue;
      }
      const row = r as Record<string, unknown>;
      if (row.id === '__truncated__') {
        continue;
      }
      if (row.type !== 'row') {
        continue;
      }

      const rowLabel = typeof row.rowLabel === 'string' ? row.rowLabel : '';
      const rowDisplayLabel = typeof row.label === 'string' ? row.label : '';
      const cells = row.cells as unknown[] | undefined;

      const rowMatchesQuery =
        rowLabel.toLowerCase().includes(queryLower) || rowDisplayLabel.toLowerCase().includes(queryLower);

      if (rowMatchesQuery && Array.isArray(cells)) {
        for (const c of cells) {
          if (!c || typeof c !== 'object' || Array.isArray(c)) {
            continue;
          }
          const cell = c as Record<string, unknown>;
          if (cell.id === '__truncated_cells__') {
            continue;
          }
          const hid = cell._hid ?? cell.id;
          if (typeof hid !== 'string' || hid.length === 0) {
            continue;
          }
          matches.push({
            _hid: hid,
            id: typeof cell.id === 'string' ? cell.id : undefined,
            label: rowDisplayLabel || rowLabel,
            text: typeof cell.cellTitle === 'string' ? cell.cellTitle : undefined,
            matchedOn: rowLabel.toLowerCase().includes(queryLower) ? 'collectionView.rowLabel' : 'collectionView.row.label',
          });
          break;
        }
        continue;
      }

      if (!Array.isArray(cells)) {
        continue;
      }
      for (const c of cells) {
        if (matches.length >= maxResults) {
          break;
        }
        if (!c || typeof c !== 'object' || Array.isArray(c)) {
          continue;
        }
        const cell = c as Record<string, unknown>;
        if (cell.id === '__truncated_cells__') {
          continue;
        }
        const cellTitle = typeof cell.cellTitle === 'string' ? cell.cellTitle : '';
        const cellLabel = typeof cell.label === 'string' ? cell.label : '';
        const hid = cell._hid ?? cell.id;
        if (typeof hid !== 'string' || hid.length === 0) {
          continue;
        }
        if (cellTitle.toLowerCase().includes(queryLower)) {
          matches.push({
            _hid: hid,
            id: typeof cell.id === 'string' ? cell.id : undefined,
            label: cellLabel,
            text: cellTitle,
            matchedOn: 'collectionView.cellTitle',
          });
        } else if (cellLabel.toLowerCase().includes(queryLower)) {
          matches.push({
            _hid: hid,
            id: typeof cell.id === 'string' ? cell.id : undefined,
            label: cellLabel,
            text: cellTitle || undefined,
            matchedOn: 'collectionView.cell.label',
          });
        }
      }
    }
  }

  return matches;
}
