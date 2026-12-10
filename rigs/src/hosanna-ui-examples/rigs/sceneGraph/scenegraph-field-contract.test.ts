import { beforeAll, describe, expect, it } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  runSceneGraphFieldContract,
  serializeSceneGraphFieldContract,
  SG_FIELD_CONTRACT_CASE_IDS,
  SG_FIELD_CONTRACT_PREFIX,
} from './scenegraph-field-contract';

describe('SceneGraph field contract harness', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {},
    });
  });

  it('emits one deterministic observation for every safe case', () => {
    const first = runSceneGraphFieldContract();
    const second = runSceneGraphFieldContract();

    expect(first.schemaVersion).toBe(1);
    expect(first.suite).toBe('safe-v1');
    expect(first.runStatus).toBe('complete');
    expect(first.semanticStatus).toBe('not-compared');
    expect(first.appFacingImplementation).toBe('hosanna-roku-web');
    expect(first.provenance.platform).toBe('web');
    expect(first.nativeRoku).toEqual({
      available: false,
      implementation: 'not-applicable',
      suite: 'safe-v1',
      cases: [],
    });
    expect(first.cases.map(value => value.id)).toEqual(
      Array.from(SG_FIELD_CONTRACT_CASE_IDS)
    );
    expect(new Set(first.cases.map(value => value.id)).size).toBe(
      first.cases.length
    );
    expect(first.cases.every(value => value.outcome === 'completed')).toBe(true);
    expect(first.comparisons.map(value => value.id)).toEqual(
      Array.from(SG_FIELD_CONTRACT_CASE_IDS)
    );
    expect(
      first.comparisons.every(
        value =>
          value.status === 'not-comparable' &&
          value.nativeOutcome === 'unavailable'
      )
    ).toBe(true);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('serializes a versioned wire payload', () => {
    const wireValue = serializeSceneGraphFieldContract(
      runSceneGraphFieldContract()
    );

    expect(wireValue.startsWith(SG_FIELD_CONTRACT_PREFIX)).toBe(true);
    expect(
      JSON.parse(wireValue.slice(SG_FIELD_CONTRACT_PREFIX.length))
    ).toMatchObject({
      schemaVersion: 1,
      suite: 'safe-v1',
      runStatus: 'complete',
      semanticStatus: 'not-compared',
    });
  });
});
