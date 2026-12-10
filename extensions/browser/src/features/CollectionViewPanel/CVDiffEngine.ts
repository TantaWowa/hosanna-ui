import type {
  CVSnapshot,
  CVDiff,
  CVDiffRowChange,
  CVDiffCellChange,
  CVSnapshotRow,
  CVSnapshotCell,
  CVRowField,
  CVCellField,
  CVRecorderConfig,
} from '../../types/store';

function diffRowFields(prev: CVSnapshotRow | undefined, curr: CVSnapshotRow | undefined, watchedFields: CVRowField[]): Array<{ field: string; before: unknown; after: unknown }> {
  const changes: Array<{ field: string; before: unknown; after: unknown }> = [];
  for (const field of watchedFields) {
    const pv = prev?.[field];
    const cv = curr?.[field];
    if (pv === undefined && cv === undefined) continue;
    if (JSON.stringify(pv) !== JSON.stringify(cv)) {
      changes.push({ field, before: pv, after: cv });
    }
  }
  return changes;
}

/** Rows that scroll on/off screen should always show translation + virtualPosition in the diff (even on Quick preset). */
function mergeExitEnterPinnedFields(
  prevRow: CVSnapshotRow | undefined,
  currRow: CVSnapshotRow | undefined,
  enteredScreen: boolean,
  exitedScreen: boolean,
  fieldChanges: Array<{ field: string; before: unknown; after: unknown }>,
): Array<{ field: string; before: unknown; after: unknown }> {
  if (!enteredScreen && !exitedScreen) return fieldChanges;

  const rest = fieldChanges.filter((fc) => fc.field !== 'translation' && fc.field !== 'virtualPosition');
  return [
    { field: 'translation', before: prevRow?.translation, after: currRow?.translation },
    { field: 'virtualPosition', before: prevRow?.virtualPosition, after: currRow?.virtualPosition },
    ...rest,
  ];
}

function diffCellFields(prev: CVSnapshotCell | undefined, curr: CVSnapshotCell | undefined, watchedFields: CVCellField[]): Array<{ field: string; before: unknown; after: unknown }> {
  const changes: Array<{ field: string; before: unknown; after: unknown }> = [];
  for (const field of watchedFields) {
    if (field === 'translation') continue;
    const pv = prev?.[field as keyof CVSnapshotCell];
    const cv = curr?.[field as keyof CVSnapshotCell];
    if (pv === undefined && cv === undefined) continue;
    if (JSON.stringify(pv) !== JSON.stringify(cv)) {
      changes.push({ field, before: pv, after: cv });
    }
  }
  return changes;
}

function diffCells(prevRow: CVSnapshotRow | undefined, currRow: CVSnapshotRow | undefined, watchedCellFields: CVCellField[]): CVDiffCellChange[] {
  const prevCells = prevRow?.cells ?? [];
  const currCells = currRow?.cells ?? [];
  const allIndices = new Set([...prevCells.map((c) => c.index), ...currCells.map((c) => c.index)]);
  const changes: CVDiffCellChange[] = [];

  for (const idx of allIndices) {
    const pc = prevCells.find((c) => c.index === idx);
    const cc = currCells.find((c) => c.index === idx);

    const prevX = pc?.translation?.[0] ?? 0;
    const currX = cc?.translation?.[0] ?? 0;
    const prevY = pc?.translation?.[1] ?? 0;
    const currY = cc?.translation?.[1] ?? 0;
    const xDelta = currX - prevX;
    const yDelta = currY - prevY;
    const fieldChanges = diffCellFields(pc, cc, watchedCellFields);

    if (Math.abs(xDelta) > 0.5 || Math.abs(yDelta) > 0.5 || fieldChanges.length > 0) {
      changes.push({
        index: idx,
        xDelta: Math.round(xDelta * 10) / 10,
        yDelta: Math.round(yDelta * 10) / 10,
        fieldChanges,
      });
    }
  }

  return changes.sort((a, b) => a.index - b.index);
}

export function computeDiffs(snapshots: CVSnapshot[], config: CVRecorderConfig): CVDiff[] {
  const diffs: CVDiff[] = [];
  const watchedRowFields = config.rowFields;
  const watchedCellFields = config.cellFields;
  const trackCells = config.watchCells;

  for (let i = 1; i < snapshots.length; i++) {
    const prev = snapshots[i - 1];
    const curr = snapshots[i];

    const rowChanges: CVDiffRowChange[] = [];
    const allIndices = new Set([
      ...prev.rows.map((r) => r.index),
      ...curr.rows.map((r) => r.index),
    ]);

    for (const idx of allIndices) {
      const prevRow = prev.rows.find((r) => r.index === idx);
      const currRow = curr.rows.find((r) => r.index === idx);

      if (!prevRow && !currRow) continue;

      const label = currRow?.label ?? prevRow?.label ?? `Row ${idx}`;
      const prevY = prevRow?.translation?.[1] ?? 0;
      const currY = currRow?.translation?.[1] ?? 0;
      const yDelta = currY - prevY;
      const enteredScreen = !prevRow?.isOnScreen && (currRow?.isOnScreen ?? false);
      const exitedScreen = (prevRow?.isOnScreen ?? false) && !currRow?.isOnScreen;
      const cellCountBefore = prevRow?.renderedCellCount ?? 0;
      const cellCountAfter = currRow?.renderedCellCount ?? 0;
      let fieldChanges = diffRowFields(prevRow, currRow, watchedRowFields);
      fieldChanges = mergeExitEnterPinnedFields(prevRow, currRow, enteredScreen, exitedScreen, fieldChanges);
      const cellChanges = trackCells ? diffCells(prevRow, currRow, watchedCellFields) : [];

      if (
        Math.abs(yDelta) > 0.5 ||
        enteredScreen ||
        exitedScreen ||
        cellCountBefore !== cellCountAfter ||
        fieldChanges.length > 0 ||
        cellChanges.length > 0
      ) {
        rowChanges.push({
          index: idx,
          label,
          yDelta: Math.round(yDelta * 10) / 10,
          enteredScreen,
          exitedScreen,
          cellCountBefore,
          cellCountAfter,
          fieldChanges,
          cellChanges,
        });
      }
    }

    diffs.push({
      step: i,
      key: curr.trigger,
      timestamp: curr.timestamp,
      deltaMs: curr.timestamp - prev.timestamp,
      focusChanged:
        prev.focusedRowIndex !== curr.focusedRowIndex ||
        prev.focusedItemIndex !== curr.focusedItemIndex,
      focusedRowBefore: prev.focusedRowIndex,
      focusedRowAfter: curr.focusedRowIndex,
      focusedItemBefore: prev.focusedItemIndex,
      focusedItemAfter: curr.focusedItemIndex,
      virtualYBefore: Math.round(prev.virtualY),
      virtualYAfter: Math.round(curr.virtualY),
      virtualYDelta: Math.round(curr.virtualY - prev.virtualY),
      rowChanges: rowChanges.sort((a, b) => a.index - b.index),
    });
  }

  return diffs;
}
