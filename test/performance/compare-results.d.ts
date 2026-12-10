export interface PerformanceResult {
  scenario: string;
  platform: string;
  revision?: string;
  timingProtocol?: string;
  activeTickCountSamples?: number[];
  idleTickCountSamples?: number[];
  activeTickTotalDurationSamples?: number[];
  idleTickTotalDurationSamples?: number[];

  startIndex: number;
  targetIndex: number;
  samples: number[];
  tickCountSamples: number[];
  tickTotalDurationSamples: number[];
  tickMaxDurationSamples: number[];
  slowFrame16Samples: number[];
  slowFrame33Samples: number[];
  viewManagerTickCountSamples: number[];
  viewManagerTickTotalDurationSamples: number[];
  viewManagerTickMaxDurationSamples: number[];
  viewManagerDirtyStatePassCountSamples: number[];
  viewManagerLayoutPassCountSamples: number[];
  viewManagerCleanupPassCountSamples: number[];
  focusManagerTickCountSamples: number[];
  focusManagerTickTotalDurationSamples: number[];
  focusManagerTickMaxDurationSamples: number[];
  viewFragmentUpdateCountSamples: number[];
  sceneGraphNodeUpdateCountSamples: number[];
  sceneGraphAppendChildCountSamples: number[];
  sceneGraphRemoveChildCountSamples: number[];
}

export interface PerformanceSummary {
  averageMs: number;
  medianMs: number;
  minMs: number;
  maxMs: number;
}

export interface PerformanceComparison {
  scenario: string;
  platform: string;
  startIndex: number;
  targetIndex: number;
  baselineRevision?: string;
  candidateRevision?: string;
  baselineSamples: number[];
  candidateSamples: number[];
  baselineSummary: PerformanceSummary;
  candidateSummary: PerformanceSummary;
  medianChangePercent: number;
}

export const MIN_VALID_SAMPLES: number;
export function summarize(samples: number[]): PerformanceSummary;
export function compareResults(baseline: PerformanceResult, candidate: PerformanceResult): PerformanceComparison;
export function formatComparison(comparison: PerformanceComparison): string;
