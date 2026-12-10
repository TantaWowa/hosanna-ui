import type { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';

export interface BenchmarkSignalSnapshot {
  viewManagerTickCount: number;
  viewManagerTickTotalDuration: number;
  viewManagerTickMaxDuration: number;
  viewManagerDirtyStatePassCount: number;
  viewManagerLayoutPassCount: number;
  viewManagerCleanupPassCount: number;
  focusManagerTickCount: number;
  focusManagerTickTotalDuration: number;
  focusManagerTickMaxDuration: number;
  viewFragmentUpdateCount: number;
  sceneGraphNodeUpdateCount: number;
  sceneGraphDirectFieldWriteCount: number;
  sceneGraphDirectVisibleWriteCount: number;
  sceneGraphDirectTranslationWriteCount: number;
  sceneGraphDirectFieldWritesByName: Record<string, number>;
  sceneGraphAppendChildCount: number;
  sceneGraphAppendChildrenCount: number;
  sceneGraphCreateChildCount: number;
  sceneGraphCreateChildrenCount: number;
  sceneGraphInsertChildCount: number;
  sceneGraphInsertChildrenCount: number;
  sceneGraphRemoveChildCount: number;
  sceneGraphRemoveChildIndexCount: number;
  sceneGraphRemoveChildrenCount: number;
  sceneGraphRemoveChildrenIndexCount: number;
  sceneGraphReparentCount: number;
  sceneGraphReplaceChildCount: number;
  sceneGraphReplaceChildrenCount: number;
  createObjectCount: number;
  sceneGraphObserveFieldCount: number;
  sceneGraphObserveFieldScopedCount: number;
  sceneGraphUnobserveFieldCount: number;
  sceneGraphUnobserveFieldScopedCount: number;
  sceneGraphCallFuncCount: number;
  asyncTaskDispatchCount: number;
  asyncManagerCommandObserverCallbackCount: number;
}

let clock: ISGROTimespan | undefined;
let enabled = false;
let metrics: BenchmarkSignalSnapshot = emptyMetrics();

function emptyMetrics(): BenchmarkSignalSnapshot {
  return {
    viewManagerTickCount: 0,
    viewManagerTickTotalDuration: 0,
    viewManagerTickMaxDuration: 0,
    viewManagerDirtyStatePassCount: 0,
    viewManagerLayoutPassCount: 0,
    viewManagerCleanupPassCount: 0,
    focusManagerTickCount: 0,
    focusManagerTickTotalDuration: 0,
    focusManagerTickMaxDuration: 0,
    viewFragmentUpdateCount: 0,
    sceneGraphNodeUpdateCount: 0,
    sceneGraphDirectFieldWriteCount: 0,
    sceneGraphDirectVisibleWriteCount: 0,
    sceneGraphDirectTranslationWriteCount: 0,
    sceneGraphDirectFieldWritesByName: {},
    sceneGraphAppendChildCount: 0,
    sceneGraphAppendChildrenCount: 0,
    sceneGraphCreateChildCount: 0,
    sceneGraphCreateChildrenCount: 0,
    sceneGraphInsertChildCount: 0,
    sceneGraphInsertChildrenCount: 0,
    sceneGraphRemoveChildCount: 0,
    sceneGraphRemoveChildIndexCount: 0,
    sceneGraphRemoveChildrenCount: 0,
    sceneGraphRemoveChildrenIndexCount: 0,
    sceneGraphReparentCount: 0,
    sceneGraphReplaceChildCount: 0,
    sceneGraphReplaceChildrenCount: 0,
    createObjectCount: 0,
    sceneGraphObserveFieldCount: 0,
    sceneGraphObserveFieldScopedCount: 0,
    sceneGraphUnobserveFieldCount: 0,
    sceneGraphUnobserveFieldScopedCount: 0,
    sceneGraphCallFuncCount: 0,
    asyncTaskDispatchCount: 0,
    asyncManagerCommandObserverCallbackCount: 0,
  };
}

export function resetBenchmarkSignals(): void {
  metrics = emptyMetrics();
  focusPercentRegistrationAttempts = 0;
  focusPercentRegistrationRecords = 0;
  focusPercentRemovals = 0;
}

export function setBenchmarkSignalsEnabled(value: boolean): void {
  enabled = value;
}

export function benchmarkSignalsEnabled(): boolean {
  return enabled;
}

export function benchmarkNow(): number {
  if (!clock) {
    clock = CreateObject<ISGROTimespan>('roTimespan');
    clock.Mark();
  }
  return clock.TotalMilliseconds();
}

export function recordViewManagerTick(startTime: number): void {
  if (!enabled) return;
  const duration = benchmarkNow() - startTime;
  metrics.viewManagerTickCount += 1;
  metrics.viewManagerTickTotalDuration += duration;
  metrics.viewManagerTickMaxDuration = Math.max(metrics.viewManagerTickMaxDuration, duration);
}

export function countViewManagerDirtyStatePass(): void {
  if (enabled) metrics.viewManagerDirtyStatePassCount += 1;
}

export function countViewManagerLayoutPass(): void {
  if (enabled) metrics.viewManagerLayoutPassCount += 1;
}

export function countViewManagerCleanupPass(): void {
  if (enabled) metrics.viewManagerCleanupPassCount += 1;
}

export function recordFocusManagerTick(startTime: number): void {
  if (!enabled) return;
  const duration = benchmarkNow() - startTime;
  metrics.focusManagerTickCount += 1;
  metrics.focusManagerTickTotalDuration += duration;
  metrics.focusManagerTickMaxDuration = Math.max(metrics.focusManagerTickMaxDuration, duration);
}

export function countViewFragmentUpdate(): void {
  if (enabled) metrics.viewFragmentUpdateCount += 1;
}

export function countSceneGraphNodeUpdate(): void {
  if (enabled) metrics.sceneGraphNodeUpdateCount += 1;
}

export function countSceneGraphDirectFieldWrite(fieldName: string): void {
  if (!enabled) return;
  metrics.sceneGraphDirectFieldWriteCount += 1;
  metrics.sceneGraphDirectFieldWritesByName[fieldName] = (metrics.sceneGraphDirectFieldWritesByName[fieldName] ?? 0) + 1;
  if (fieldName === 'visible') metrics.sceneGraphDirectVisibleWriteCount += 1;
  if (fieldName === 'translation') metrics.sceneGraphDirectTranslationWriteCount += 1;
}

export function countSceneGraphAppendChild(): void {
  if (enabled) metrics.sceneGraphAppendChildCount += 1;
}

export function countSceneGraphAppendChildren(): void {
  if (enabled) metrics.sceneGraphAppendChildrenCount += 1;
}

export function countSceneGraphCreateChild(): void {
  if (enabled) metrics.sceneGraphCreateChildCount += 1;
}

export function countSceneGraphCreateChildren(): void {
  if (enabled) metrics.sceneGraphCreateChildrenCount += 1;
}

export function countSceneGraphInsertChild(): void {
  if (enabled) metrics.sceneGraphInsertChildCount += 1;
}

export function countSceneGraphInsertChildren(): void {
  if (enabled) metrics.sceneGraphInsertChildrenCount += 1;
}

export function countSceneGraphRemoveChild(): void {
  if (enabled) metrics.sceneGraphRemoveChildCount += 1;
}

export function countSceneGraphRemoveChildIndex(): void {
  if (enabled) metrics.sceneGraphRemoveChildIndexCount += 1;
}

export function countSceneGraphRemoveChildren(): void {
  if (enabled) metrics.sceneGraphRemoveChildrenCount += 1;
}

export function countSceneGraphRemoveChildrenIndex(): void {
  if (enabled) metrics.sceneGraphRemoveChildrenIndexCount += 1;
}

export function countSceneGraphReparent(): void {
  if (enabled) metrics.sceneGraphReparentCount += 1;
}

export function countSceneGraphReplaceChild(): void {
  if (enabled) metrics.sceneGraphReplaceChildCount += 1;
}

export function countSceneGraphReplaceChildren(): void {
  if (enabled) metrics.sceneGraphReplaceChildrenCount += 1;
}

export function countCreateObject(): void {
  if (enabled) metrics.createObjectCount += 1;
}

export function countSceneGraphObserveField(): void {
  if (enabled) metrics.sceneGraphObserveFieldCount += 1;
}

export function countSceneGraphObserveFieldScoped(): void {
  if (enabled) metrics.sceneGraphObserveFieldScopedCount += 1;
}

export function countSceneGraphUnobserveField(): void {
  if (enabled) metrics.sceneGraphUnobserveFieldCount += 1;
}

export function countSceneGraphUnobserveFieldScoped(): void {
  if (enabled) metrics.sceneGraphUnobserveFieldScopedCount += 1;
}

export function countSceneGraphCallFunc(): void {
  if (enabled) metrics.sceneGraphCallFuncCount += 1;
}

export function countAsyncTaskDispatch(): void {
  if (enabled) metrics.asyncTaskDispatchCount += 1;
}

export function countAsyncManagerCommandObserverCallback(): void {
  if (enabled) metrics.asyncManagerCommandObserverCallbackCount += 1;
}

export function snapshotBenchmarkSignals(): BenchmarkSignalSnapshot {
  return { ...metrics };
}

let focusPercentRegistrationAttempts = 0;
let focusPercentRegistrationRecords = 0;
let focusPercentRemovals = 0;

export function countFocusPercentRegistrationAttempt(): void {
  if (enabled) focusPercentRegistrationAttempts++;
}
export function countFocusPercentRegistrationRecord(): void {
  if (enabled) focusPercentRegistrationRecords++;
}
export function countFocusPercentRemoval(): void {
  if (enabled) focusPercentRemovals++;
}
export function snapshotFocusPercentLifecycle(): Record<string, number> {
  return { focusPercentRegistrationAttempts, focusPercentRegistrationRecords, focusPercentRemovals };
}
