import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { semanticText } from '../support/assertions';
import { openRig } from '../support/rig';
import { isDesktopWebTarget } from '../support/target';

const WIRE_PREFIX = 'SGFC/1:';
const EXPECTED_CASE_IDS = [
  'dynamic-default-and-type',
  'case-insensitive-field-lookup',
  'dynamic-change-only',
  'dynamic-always-notify',
  'builtin-direct-assignment',
  'falsey-builtin-set-field',
  'set-fields',
  'update',
  'update-add-fields',
  'container-copy',
  'event-payload',
  'observer-forms',
  'unobserve',
  'observer-cascade',
  'message-port',
];

interface SGFieldContractEnvelope {
  schemaVersion: number;
  suite: string;
  runStatus: string;
  semanticStatus: string;
  appFacingImplementation: string;
  provenance: {
    platform: string;
    deviceModel?: string;
    firmwareVersion?: string;
    osVersion?: unknown;
  };
  nativeRoku: {
    available: boolean;
    implementation: string;
    suite: string;
    provenance?: {
      platform: string;
      deviceModel?: string;
      firmwareVersion?: string;
      osVersion?: unknown;
    };
    cases: Array<{
      id: string;
      api: string;
      outcome: string;
      raw: Record<string, unknown>;
      comparable: Record<string, unknown>;
    }>;
  };
  comparisons: Array<{
    id: string;
    status: string;
    appFacingOutcome: string;
    nativeOutcome: string;
    appFacingComparable: Record<string, unknown>;
    nativeComparable?: Record<string, unknown>;
  }>;
  cases: Array<{
    id: string;
    api: string;
    outcome: string;
    raw: Record<string, unknown>;
    comparable: Record<string, unknown>;
    diagnostic?: string;
  }>;
}

test.runIf(isDesktopWebTarget)(
  'captures the safe SceneGraph field lifecycle contract',
  async ({ hs }) => {
    const status = await openRig(
      hs,
      'SceneGraph Field Contract',
      'sceneGraphFieldContractStatus',
      {
        sgFieldContractAutoRun: '1',
        sgFieldContractSuite: 'safe-v1',
      }
    );
    const result = hs.control.byId('sceneGraphFieldContractResult');
    const resultState = await hs.wait.forData(
      () => result.state(),
      candidate => {
        const text = semanticText(candidate);
        if (!text?.startsWith(WIRE_PREFIX)) {
          return false;
        }
        try {
          const payload = JSON.parse(
            text.slice(WIRE_PREFIX.length)
          ) as SGFieldContractEnvelope;
          return payload.runStatus === 'complete' ||
            payload.runStatus === 'harness-error';
        } catch {
          return false;
        }
      },
      {
        timeoutMs: 180_000,
        intervalMs: 100,
        stableMs: 0,
        description: 'SceneGraph field contract to complete',
      }
    );

    const wireText = semanticText(resultState);
    if (!wireText) {
      throw new Error('SceneGraph field contract result did not contain text');
    }
    const wireJson = wireText.slice(WIRE_PREFIX.length);
    const payload = JSON.parse(wireJson) as SGFieldContractEnvelope;

    await writeContractArtifact(hs, wireJson);
    await hs.proof.capture('scenegraph-field-contract', {
      description: 'Completed safe SceneGraph field lifecycle contract',
      controls: { status, result },
      includeLogs: true,
    });

    expect(payload.schemaVersion).toBe(1);
    expect(payload.suite).toBe('safe-v1');
    expect(payload.runStatus).toBe('complete');
    expect([
      'not-compared',
      'parity',
      'complete-with-differences',
      'complete-with-not-comparable',
    ]).toContain(payload.semanticStatus);
    expect(payload.appFacingImplementation).toBe('hosanna-roku-web');
    expect(payload.provenance.platform).toBe('web');
    expect(payload.nativeRoku.suite).toBe('safe-v1');
    expect(payload.nativeRoku.available).toBe(false);
    expect(payload.nativeRoku.cases.map(value => value.id)).toEqual([]);
    expect(
      payload.nativeRoku.cases.every(value => value.outcome === 'completed')
    ).toBe(true);
    expect(payload.cases.map(value => value.id)).toEqual(EXPECTED_CASE_IDS);
    expect(new Set(payload.cases.map(value => value.id)).size).toBe(
      payload.cases.length
    );
    expect(
      payload.cases.every(value => value.outcome === 'completed')
    ).toBe(true);
    expect(payload.comparisons.map(value => value.id)).toEqual(
      EXPECTED_CASE_IDS
    );
    expect(
      payload.comparisons.every(value =>
        ['match', 'difference', 'not-comparable'].includes(value.status)
      )
    ).toBe(true);

    expect(payload.semanticStatus).toBe('not-compared');
    expect(
      payload.comparisons.every(
        value =>
          value.status === 'not-comparable' &&
          value.nativeOutcome === 'unavailable'
      )
    ).toBe(true);
  },
  240_000
);

async function writeContractArtifact(
  hs: HosannaTestClient,
  wireJson: string
): Promise<void> {
  const directory = resolve(
    hs.config.cwd,
    hs.config.artifactDirectory ?? 'test-results',
    hs.descriptor.testRunId,
    `${hs.descriptor.platform}-${hs.descriptor.target}`,
    'contracts'
  );
  await mkdir(directory, { recursive: true });
  await writeFile(
    resolve(directory, 'scenegraph-field-contract.v1.json'),
    `${wireJson}\n`,
    'utf8'
  );
}
