export interface SGFieldContractNativeCase {
  id: string;
  api: string;
  outcome: 'completed';
  raw: Record<string, unknown>;
  comparable: Record<string, unknown>;
}

export interface SGFieldContractNativeProvenance {
  platform: 'roku';
  deviceModel?: string;
  firmwareVersion?: string;
  osVersion?: unknown;
}

export interface SGFieldContractNativeLane {
  available: boolean;
  implementation: 'not-applicable' | 'roku-native-brightscript';
  suite: 'safe-v1';
  provenance?: SGFieldContractNativeProvenance;
  cases: SGFieldContractNativeCase[];
}

/**
 * The app-facing contract lane intentionally does not invoke the native oracle.
 * Doing so would mix Hosanna-transpiled and pure-BrightScript probes in one
 * SceneGraph component. Run the isolated channel in
 * `standalone/roku-sg-field-oracle` for the native reference result.
 */
export function runRokuNativeSceneGraphFieldOracle(
  suite: 'safe-v1'
): SGFieldContractNativeLane {
  return {
    available: false,
    implementation: 'not-applicable',
    suite,
    cases: [],
  };
}
