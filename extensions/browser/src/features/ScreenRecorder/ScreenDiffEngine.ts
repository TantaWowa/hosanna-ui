import type { ScreenSnapshot, ScreenDiff, ScreenDiffNavChanges, ScreenTransitionType, ScreenRecordingSummary, PooledViewStaleFieldWarning } from '../../types/store';

export function computeScreenDiffs(snapshots: ScreenSnapshot[]): ScreenDiff[] {
  const diffs: ScreenDiff[] = [];

  for (let i = 1; i < snapshots.length; i++) {
    const prev = snapshots[i - 1];
    const curr = snapshots[i];

    const focusChanged = prev.focus._hid !== curr.focus._hid;

    let navChanged = false;
    let navChanges: ScreenDiffNavChanges | undefined;
    let transitionType: ScreenTransitionType = null;

    const emptyNav = { selectedTabId: '', activeScreenId: '', stackDepth: 0, dialogOpen: false };
    const pNav = prev.navigation ?? emptyNav;
    const cNav = curr.navigation ?? emptyNav;
    {
      const nc: ScreenDiffNavChanges = {};
      if (pNav.selectedTabId !== cNav.selectedTabId) {
        nc.tabChanged = { before: pNav.selectedTabId, after: cNav.selectedTabId };
        navChanged = true;
        transitionType = 'tab-switch';
      }
      if (pNav.activeScreenId !== cNav.activeScreenId) {
        nc.screenChanged = { before: pNav.activeScreenId, after: cNav.activeScreenId };
        navChanged = true;
        if (!transitionType) transitionType = 'screen-change';
      }
      if (pNav.stackDepth !== cNav.stackDepth) {
        nc.stackChanged = { before: pNav.stackDepth, after: cNav.stackDepth };
        navChanged = true;
        transitionType = cNav.stackDepth > pNav.stackDepth ? 'push' : 'pop';
      }
      if (pNav.dialogOpen !== cNav.dialogOpen) {
        nc.dialogChanged = { before: pNav.dialogOpen, after: cNav.dialogOpen };
        navChanged = true;
      }
      if (navChanged) navChanges = nc;
    }

    let cvChanged = false;
    let cvDiff: ScreenDiff['cvDiff'] | undefined;
    if (prev.cv && curr.cv) {
      const rd = curr.cv.focusedRowIndex - prev.cv.focusedRowIndex;
      const id = curr.cv.focusedItemIndex - prev.cv.focusedItemIndex;
      const vd = Math.round(curr.cv.virtualY - prev.cv.virtualY);
      if (rd !== 0 || id !== 0 || Math.abs(vd) > 1) {
        cvChanged = true;
        cvDiff = { focusedRowDelta: rd, focusedItemDelta: id, virtualYDelta: vd };
      }
    } else if (!prev.cv && curr.cv) {
      cvChanged = true;
      cvDiff = { focusedRowDelta: curr.cv.focusedRowIndex, focusedItemDelta: curr.cv.focusedItemIndex, virtualYDelta: Math.round(curr.cv.virtualY) };
    } else if (prev.cv && !curr.cv) {
      cvChanged = true;
    }

    const viewChanges = diffRecords(prev.watchedViews, curr.watchedViews);
    const sgNodeChanges = diffRecords(prev.watchedSGNodes, curr.watchedSGNodes);

    diffs.push({
      step: i,
      key: curr.trigger,
      deltaMs: curr.timestamp - prev.timestamp,
      focusChanged,
      focusBefore: { id: prev.focus.id, name: prev.focus.name },
      focusAfter: { id: curr.focus.id, name: curr.focus.name },
      navChanged,
      navChanges,
      transitionType,
      cvChanged,
      cvDiff,
      viewChanges,
      sgNodeChanges,
      handlerCount: curr.handlerEvents?.length ?? 0,
      handlerEvents: curr.handlerEvents,
      renderMutations: curr.renderTrace?.mutationCount ?? 0,
      renderRebuilds: curr.renderTrace?.rebuildCount ?? 0,
    });
  }

  return diffs;
}

function diffRecords(
  prev?: Record<string, Record<string, unknown>>,
  curr?: Record<string, Record<string, unknown>>
): Record<string, Record<string, { before: unknown; after: unknown }>> | undefined {
  if (!prev && !curr) return undefined;
  const p = prev ?? {};
  const c = curr ?? {};
  const result: Record<string, Record<string, { before: unknown; after: unknown }>> = {};
  const allKeys = new Set([...Object.keys(p), ...Object.keys(c)]);
  for (const key of allKeys) {
    const pp = p[key] ?? {};
    const cp = c[key] ?? {};
    const allProps = new Set([...Object.keys(pp), ...Object.keys(cp)]);
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    for (const prop of allProps) {
      if (JSON.stringify(pp[prop]) !== JSON.stringify(cp[prop])) {
        changes[prop] = { before: pp[prop], after: cp[prop] };
      }
    }
    if (Object.keys(changes).length > 0) result[key] = changes;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Detect pooled views whose watched fields survived a navigation round-trip
 * (dismiss → re-present) with identical values — the signature of an InstancePool
 * reuse where onWillReuse forgot to reset session-scoped state.
 *
 * Signals used:
 * - A watched view disappears from a snapshot (view was unmounted / off-tree).
 * - Same `_hid` reappears later (pool handed the same instance back).
 * - One or more fields match bit-for-bit across the gap.
 *
 * Confidence tiers:
 * - `likely` — ≥ 3 fields retained (unlikely to be coincidence)
 * - `possible` — 2 fields retained (could be props re-passed by parent)
 *
 * Single-field matches are NOT flagged: too many legit cases (ids passed by parent,
 * constants, config values re-applied at mount time).
 */
export function detectPooledViewStaleFields(
  snapshots: ScreenSnapshot[],
): PooledViewStaleFieldWarning[] {
  if (snapshots.length < 3) return [];

  // Map hid -> last (step, props) where the view was present, so when we see it
  // reappear we can compare against the most recent pre-gap capture.
  const lastSeen = new Map<string, { step: number; props: Record<string, unknown> }>();
  // Track whether the hid went through an absence between lastSeen and now.
  const hadGap = new Map<string, boolean>();

  const warnings: PooledViewStaleFieldWarning[] = [];

  for (let i = 0; i < snapshots.length; i++) {
    const snap = snapshots[i];
    const step = snap.step;
    const views = snap.watchedViews ?? {};
    const presentThisStep = new Set(Object.keys(views));

    // Mark absences for hids that were previously seen but not in this snapshot.
    for (const hid of lastSeen.keys()) {
      if (!presentThisStep.has(hid)) {
        hadGap.set(hid, true);
      }
    }

    for (const hid of Object.keys(views)) {
      const currProps = views[hid];
      const prev = lastSeen.get(hid);

      // Reappearance after a gap: compare retained fields.
      if (prev && hadGap.get(hid) === true) {
        const retained: Array<{ field: string; value: unknown }> = [];
        const allKeys = new Set([...Object.keys(prev.props), ...Object.keys(currProps)]);
        for (const field of allKeys) {
          const a = prev.props[field];
          const b = currProps[field];
          if (a === undefined || a === null) continue;
          // Skip obvious "default-looking" values where a bit-for-bit match is
          // almost always coincidence (never informative). We do NOT skip booleans:
          // `firstPlayback = false` is the canonical leak signal — class default
          // is `true`, carried-over `false` is exactly the "I've been through a
          // session" flag we want to flag.
          if (a === 0 || a === '') continue;
          if (JSON.stringify(a) === JSON.stringify(b)) {
            retained.push({ field, value: a });
          }
        }

        if (retained.length >= 2) {
          const confidence: 'likely' | 'possible' = retained.length >= 3 ? 'likely' : 'possible';
          const fieldList = retained.slice(0, 5).map((r) => r.field).join(', ');
          warnings.push({
            type: 'pooled-view-retained-state',
            severity: 'warning',
            confidence,
            viewHid: hid,
            step,
            roundTripSteps: [prev.step, step],
            retainedFields: retained,
            message: `Watched view ${hid} reappeared (step ${prev.step} → ${step}) with ${retained.length} field(s) carrying the same non-default value: ${fieldList}${retained.length > 5 ? ', …' : ''}`,
            suggestedFix: `Pool reuse without reset. Override onWillReuse() on the view and reset these private/session-scoped fields back to their construction defaults. Use MCP: trace_handlers({ watch_hids: ["${hid}"], handlers: ["onWillReuse"] }) to confirm whether an override is defined and what it writes.`,
          });
        }
      }

      lastSeen.set(hid, { step, props: currProps });
      hadGap.set(hid, false);
    }
  }

  return warnings;
}

export function computeSummary(snapshots: ScreenSnapshot[], diffs: ScreenDiff[]): ScreenRecordingSummary {
  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];

  const focusPath: string[] = [];
  let lastFocusId = '';
  for (const snap of snapshots) {
    if (snap.focus.id !== lastFocusId) {
      focusPath.push(snap.focus.id);
      lastFocusId = snap.focus.id;
    }
  }

  const screensVisited = new Set<string>();
  for (const snap of snapshots) {
    if (snap.navigation?.activeScreenId) screensVisited.add(snap.navigation.activeScreenId);
  }

  const warnings: string[] = [];
  const totalMutations = diffs.reduce((s, d) => s + d.renderMutations, 0);
  if (totalMutations > 0) warnings.push(`${totalMutations} state mutation(s) during navigation`);

  const pooledStale = detectPooledViewStaleFields(snapshots);
  if (pooledStale.length > 0) {
    const likely = pooledStale.filter((w) => w.confidence === 'likely').length;
    const possible = pooledStale.length - likely;
    warnings.push(
      `${pooledStale.length} possible pool-reuse state leak(s) detected (${likely} likely, ${possible} possible) — override onWillReuse to reset session fields`
    );
  }

  return {
    duration: first && last ? last.timestamp - first.timestamp : 0,
    stepCount: diffs.length,
    focusChanges: diffs.filter((d) => d.focusChanged).length,
    tabSwitches: diffs.filter((d) => d.navChanges?.tabChanged).length,
    cvScrolls: diffs.filter((d) => d.cvChanged).length,
    pushPops: diffs.filter((d) => d.transitionType === 'push' || d.transitionType === 'pop').length,
    totalHandlerEvents: diffs.reduce((s, d) => s + d.handlerCount, 0),
    totalRenderMutations: totalMutations,
    focusPath,
    screensVisited: [...screensVisited],
    warnings,
  };
}
