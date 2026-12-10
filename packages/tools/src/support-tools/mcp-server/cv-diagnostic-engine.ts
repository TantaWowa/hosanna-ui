/**
 * CV Diagnostic Engine - Diff-based issue detection for CV recordings.
 *
 * Analyzes CHANGES between consecutive snapshots rather than static state.
 * This avoids false positives from normal CV virtualization behavior
 * (off-screen rows with 0 cells, isAnimating during horizontal nav, etc.).
 *
 * Checks:
 * - row-vanished: Row had cells, now has 0 while still in viewport AND the hide
 *   isn't explained by tab switching (parentTabGroupName + another member activated).
 * - sticky-row-cells-lost: Row is sticky in both snapshots but lost all cells —
 *   the bug class where setStickyRow didn't retarget row.container and cells get
 *   yanked back to the scrolling container on any layout invalidation.
 * - unexpected-row-exit: Row exited screen during horizontal navigation
 * - cell-count-dropped: Significant cell count drop without row exiting
 * - focus-jumped: Focus moved more than 2 rows in one key press
 * - scroll-jumped: virtualY changed by more than 2x viewport in one press
 */

import type {
  CVRecordingBatch,
  CVRecordingSnapshot,
  CVRecordingDiff,
  CVDiagnosticResult,
} from './types.js';
import type { CVRecordingSession } from './cv-recording-manager.js';

const HORIZONTAL_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Left', 'Right']);

export class CVDiagnosticEngine {
  analyzeSession(session: CVRecordingSession): CVDiagnosticResult[] {
    const snapshots = session.getAllSnapshots();
    const diffs = session.getAllDiffs();
    return this.analyze(snapshots, diffs);
  }

  analyzeBatch(batch: CVRecordingBatch): CVDiagnosticResult[] {
    return this.analyze(batch.snapshots, batch.diffs);
  }

  /**
   * Run all diff-based diagnostics.
   */
  analyze(snapshots: CVRecordingSnapshot[], diffs: CVRecordingDiff[]): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];

    // Build snapshot lookup by step for context
    const snapshotByStep = new Map<number, CVRecordingSnapshot>();
    for (const s of snapshots) snapshotByStep.set(s.step, s);

    for (const diff of diffs) {
      const afterSnap = snapshotByStep.get(diff.step);
      const vh = afterSnap?.viewportHeight ?? 1080;

      const beforeSnap = snapshotByStep.get(diff.step - 1);
      results.push(...this.checkStickyRowCellsLost(diff, beforeSnap, afterSnap));
      results.push(...this.checkRowVanished(diff, beforeSnap, afterSnap));
      results.push(...this.checkUnexpectedRowExit(diff));
      results.push(...this.checkCellCountDropped(diff, afterSnap));
      results.push(...this.checkFocusJumped(diff));
      results.push(...this.checkScrollJumped(diff, vh));
    }

    return this.deduplicateResults(results);
  }

  /**
   * Returns true if the row losing its cells is explained by a tab switch:
   * it's a tab-content row (parentTabGroupName) AND at least one sibling in the
   * same tab group GAINED cells in this diff. That's normal tab UI behavior, not a bug.
   */
  private isExplainedByTabSwitch(
    rc: { index: number },
    afterSnap: CVRecordingSnapshot | undefined,
    diff: CVRecordingDiff,
  ): boolean {
    if (!afterSnap) return false;
    const afterRow = afterSnap.rows.find((r) => r.index === rc.index);
    const groupName = afterRow?.parentTabGroupName;
    if (!groupName) return false;

    for (const other of diff.rowChanges) {
      if (other.index === rc.index) continue;
      const otherAfter = afterSnap.rows.find((r) => r.index === other.index);
      if (otherAfter?.parentTabGroupName === groupName && other.cellCountAfter > 0 && other.cellCountBefore === 0) {
        return true;
      }
    }
    return false;
  }

  /**
   * Row had cells, now has 0 — while still tracked in the snapshot.
   * Detects rows that vanish visually.
   *
   * Suppressions (NOT flagged — legitimate behavior or handled elsewhere):
   * - Row is off-screen / hidden / height=0 → normal virtualization or explicit hide
   * - Row is a tab-content member and a sibling tab's content just activated → tab switch
   * - Row was and remains isSticky → checkStickyRowCellsLost handles it with a more
   *   specific message and suggested fix
   */
  private checkRowVanished(
    diff: CVRecordingDiff,
    beforeSnap: CVRecordingSnapshot | undefined,
    afterSnap?: CVRecordingSnapshot,
  ): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];
    const vh = afterSnap?.viewportHeight ?? 1080;

    for (const rc of diff.rowChanges) {
      if (rc.cellCountBefore > 0 && rc.cellCountAfter === 0 && !rc.exitedScreen) {
        const afterRow = afterSnap?.rows.find((r) => r.index === rc.index);
        const beforeRow = beforeSnap?.rows.find((r) => r.index === rc.index);
        const inViewport = afterRow && afterRow.translation[1] >= -vh * 0.2 && afterRow.translation[1] <= vh * 1.2;
        const legitimatelyHidden = afterRow && (afterRow.isOnScreen === false || afterRow.height === 0 || afterRow.isHidden === true);
        const isTabSwitch = this.isExplainedByTabSwitch(rc, afterSnap, diff);
        const stickyHandledElsewhere = beforeRow?.isSticky === true && afterRow?.isSticky === true;

        if (legitimatelyHidden || isTabSwitch || stickyHandledElsewhere) continue;

        if (inViewport || !afterSnap) {
          results.push({
            type: 'row-vanished',
            severity: 'error',
            confidence: 'definite',
            step: diff.step,
            message: `Row ${rc.index} "${rc.label}" lost all cells (${rc.cellCountBefore} → 0) after ${diff.key} — row still in viewport`,
            values: {
              rowIndex: rc.index,
              rowLabel: rc.label,
              cellCountBefore: rc.cellCountBefore,
              cellCountAfter: rc.cellCountAfter,
              key: diff.key,
              rowY: afterRow?.translation[1],
            },
            suggestedFix: `Row cells disappeared without exiting screen. Check row render/layout after ${diff.key} key. Use MCP: trace_cv_rows({ keys: ["${diff.key}"] }) to trace lifecycle.`,
          });
        }
      }
    }

    return results;
  }

  /**
   * Sticky row lost cells while still pinned and on-screen.
   *
   * Classic cause: CollectionView.setStickyRow reparents the row's view fragments
   * to stickyRowsContainer but forgets to retarget row.container. A subsequent
   * layout invalidation (tab switch, ChangeRowHidden, data change) makes
   * DynamicCell detect a parent-id mismatch and yank fragments back to the
   * scrolling container — where they drift offscreen by virtualY.
   *
   * Stricter than checkRowVanished: requires isSticky=true in BOTH snapshots,
   * so it only fires when the row is explicitly pinned and stays pinned.
   */
  private checkStickyRowCellsLost(
    diff: CVRecordingDiff,
    beforeSnap: CVRecordingSnapshot | undefined,
    afterSnap: CVRecordingSnapshot | undefined,
  ): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];
    if (!beforeSnap || !afterSnap) return results;

    for (const rc of diff.rowChanges) {
      if (rc.cellCountBefore === 0 || rc.cellCountAfter >= rc.cellCountBefore) continue;

      const before = beforeSnap.rows.find((r) => r.index === rc.index);
      const after = afterSnap.rows.find((r) => r.index === rc.index);
      if (!before || !after) continue;
      if (before.isSticky !== true || after.isSticky !== true) continue;
      if (after.isHidden === true || after.isOnScreen === false) continue;

      const droppedToZero = rc.cellCountAfter === 0;
      results.push({
        type: 'sticky-row-cells-lost',
        severity: 'error',
        confidence: droppedToZero ? 'definite' : 'likely',
        step: diff.step,
        message: `Sticky row ${rc.index} "${rc.label}" lost ${rc.cellCountBefore - rc.cellCountAfter} of ${rc.cellCountBefore} cells (${rc.cellCountBefore} → ${rc.cellCountAfter}) after ${diff.key} while still pinned`,
        values: {
          rowIndex: rc.index,
          rowLabel: rc.label,
          cellCountBefore: rc.cellCountBefore,
          cellCountAfter: rc.cellCountAfter,
          key: diff.key,
          rowY: after.translation[1],
        },
        suggestedFix: `Sticky row cells disappeared while pinned. Likely cause: CollectionView.setStickyRow did not retarget row.container, so layout invalidation moved fragments back to the scrolling container (see setStickyRow and DynamicCell.applyDataMapAndConfigure parent-id check). Use MCP: diff_state({ keys: ["${diff.key}"], watch_cv_rows: [${rc.index}], watch_cells: true }) to inspect cell translations.`,
      });
    }

    return results;
  }

  /**
   * Row exited screen during horizontal navigation (Left/Right).
   * Horizontal keys shouldn't cause vertical row changes.
   */
  private checkUnexpectedRowExit(diff: CVRecordingDiff): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];

    if (!HORIZONTAL_KEYS.has(diff.key)) return results;

    for (const rc of diff.rowChanges) {
      if (rc.exitedScreen) {
        results.push({
          type: 'unexpected-row-exit',
          severity: 'error',
          confidence: 'likely',
          step: diff.step,
          message: `Row ${rc.index} "${rc.label}" exited screen after ${diff.key} — horizontal keys shouldn't cause row exits`,
          values: {
            rowIndex: rc.index,
            rowLabel: rc.label,
            key: diff.key,
            yDelta: rc.yDelta,
          },
          suggestedFix: `Row should not exit during horizontal navigation. Check if ${diff.key} triggers unexpected vertical scroll. Use MCP: diff_state({ keys: ["${diff.key}"], watch_cv_rows: [${rc.index}] })`,
        });
      }
    }

    return results;
  }

  /**
   * Significant cell count drop without the row exiting screen.
   * More than 50% cell loss while row is still on-screen suggests a rendering bug.
   */
  private checkCellCountDropped(diff: CVRecordingDiff, afterSnap?: CVRecordingSnapshot): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];
    const vh = afterSnap?.viewportHeight ?? 1080;

    for (const rc of diff.rowChanges) {
      if (rc.cellCountBefore >= 4 && rc.cellCountAfter < rc.cellCountBefore * 0.5 && rc.cellCountAfter > 0 && !rc.exitedScreen) {
        const afterRow = afterSnap?.rows.find((r) => r.index === rc.index);
        const inViewport = afterRow && afterRow.translation[1] >= -vh * 0.2 && afterRow.translation[1] <= vh * 1.2;

        if (inViewport || !afterSnap) {
          results.push({
            type: 'cell-count-dropped',
            severity: 'warning',
            confidence: 'likely',
            step: diff.step,
            message: `Row ${rc.index} "${rc.label}" lost >50% cells (${rc.cellCountBefore} → ${rc.cellCountAfter}) after ${diff.key}`,
            values: {
              rowIndex: rc.index,
              rowLabel: rc.label,
              cellCountBefore: rc.cellCountBefore,
              cellCountAfter: rc.cellCountAfter,
              key: diff.key,
            },
            suggestedFix: `Significant cell loss while row visible. Check cell recycling and layout. Use MCP: get_collection_view_slice({ row_index: ${rc.index}, scope: "row" })`,
          });
        }
      }
    }

    return results;
  }

  /**
   * Focus jumped more than 2 rows in a single Down/Up key press.
   */
  private checkFocusJumped(diff: CVRecordingDiff): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];

    if (!diff.focusChanged) return results;

    const key = diff.key;
    const isVertical = key === 'ArrowDown' || key === 'ArrowUp' || key === 'Down' || key === 'Up';
    if (!isVertical) return results;

    const rowDelta = Math.abs(diff.focusedRowAfter - diff.focusedRowBefore);
    if (rowDelta > 2) {
      results.push({
        type: 'focus-jumped',
        severity: 'warning',
        confidence: 'likely',
        step: diff.step,
        message: `Focus jumped ${rowDelta} rows (${diff.focusedRowBefore} → ${diff.focusedRowAfter}) on ${diff.key}`,
        values: {
          focusedRowBefore: diff.focusedRowBefore,
          focusedRowAfter: diff.focusedRowAfter,
          rowDelta,
          key: diff.key,
        },
        suggestedFix: `Focus skipped rows. Check if intermediate rows are focusable (canReceiveFocus, isHidden). Use MCP: get_state() to verify focus position.`,
      });
    }

    return results;
  }

  /**
   * virtualY changed by more than 2x viewport height in one key press.
   */
  private checkScrollJumped(diff: CVRecordingDiff, viewportHeight: number): CVDiagnosticResult[] {
    const results: CVDiagnosticResult[] = [];

    const delta = Math.abs(diff.virtualYDelta);
    if (delta > viewportHeight * 2) {
      results.push({
        type: 'scroll-jumped',
        severity: 'warning',
        confidence: 'likely',
        step: diff.step,
        message: `Scroll jumped ${Math.round(delta)}px (>${Math.round(viewportHeight * 2)}px threshold) on ${diff.key}`,
        values: {
          virtualYBefore: Math.round(diff.virtualYBefore),
          virtualYAfter: Math.round(diff.virtualYAfter),
          virtualYDelta: Math.round(diff.virtualYDelta),
          viewportHeight,
          key: diff.key,
        },
        suggestedFix: `Scroll position changed by more than 2x viewport. Check jumpToRow vs scrollToRow logic. Use MCP: diff_state({ keys: ["${diff.key}"], animation_frames: true })`,
      });
    }

    return results;
  }

  /**
   * Deduplicate: group by type + row, merge occurrences.
   */
  private deduplicateResults(results: CVDiagnosticResult[]): CVDiagnosticResult[] {
    if (results.length === 0) return results;

    const groups = new Map<string, CVDiagnosticResult[]>();
    for (const r of results) {
      const rowId = r.values?.rowIndex ?? '';
      const key = `${r.type}:r${rowId}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(r);
    }

    const severityOrder: Record<string, number> = { error: 0, warning: 1, info: 2 };
    const confidenceOrder: Record<string, number> = { definite: 0, likely: 1, possible: 2 };
    const deduped: CVDiagnosticResult[] = [];

    for (const [, group] of groups) {
      group.sort((a, b) => {
        const sevDiff = severityOrder[a.severity] - severityOrder[b.severity];
        if (sevDiff !== 0) return sevDiff;
        return confidenceOrder[a.confidence] - confidenceOrder[b.confidence];
      });

      const rep = { ...group[0] };
      rep.occurrences = group.length;
      rep.steps = group.slice(0, 5).map((r) => r.step);

      if (group.length > 1) {
        const firstStep = Math.min(...group.map((r) => r.step));
        const lastStep = Math.max(...group.map((r) => r.step));
        rep.message += ` (seen in ${group.length} steps, ${firstStep}-${lastStep})`;
      }

      deduped.push(rep);
    }

    deduped.sort((a, b) => {
      const sevDiff = severityOrder[a.severity] - severityOrder[b.severity];
      if (sevDiff !== 0) return sevDiff;
      return confidenceOrder[a.confidence] - confidenceOrder[b.confidence];
    });

    return deduped;
  }
}

export const cvDiagnosticEngine = new CVDiagnosticEngine();
