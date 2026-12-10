#!/usr/bin/env node

import { fileURLToPath } from 'node:url';
import { materializeContractRigRuntime } from './materialize-runtime.mjs';
import { runSemanticJourneysInRuntime } from './run-semantic-journeys.mjs';
import { verifyBuildsInRuntime } from './verify-builds.mjs';

export async function verifyPrivateRuntime({
  frameworkRoot,
  buildTargets = ['web', 'roku'],
  journeys = true,
  runtimeRoot = process.env.HS_REGRESSION_RUNTIME_ROOT,
  materialize = materializeContractRigRuntime,
  verifyBuilds = verifyBuildsInRuntime,
  runJourneys = runSemanticJourneysInRuntime,
} = {}) {
  if (runtimeRoot) {
    if (buildTargets.length > 0) {
      const target = buildTargets.length === 2 ? 'all' : buildTargets[0];
      await verifyBuilds({ runtimeRoot, target });
    }
    if (journeys) await runJourneys({ runtimeRoot });
    return;
  }
  const runtime = await materialize({ frameworkRoot });
  try {
    if (buildTargets.length > 0) {
      const target = buildTargets.length === 2 ? 'all' : buildTargets[0];
      await verifyBuilds({ runtimeRoot: runtime.runtimeRoot, target });
    }
    if (journeys) await runJourneys({ runtimeRoot: runtime.runtimeRoot });
  } finally {
    await runtime.cleanup();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const buildArgument = process.argv.slice(2).find((argument) => argument.startsWith('--build='));
  await verifyPrivateRuntime({
    buildTargets: buildArgument ? buildArgument.slice('--build='.length).split(',').filter(Boolean) : ['web', 'roku'],
    journeys: !buildArgument,
  });
}
