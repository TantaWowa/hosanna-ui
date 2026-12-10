import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectionViewContractRigs } from './collection-view-contract-rigs.mjs';

const captureRoot = __dirname;
const rigPackageRoot = resolve(captureRoot, '../../rigs');
const rigSourceRoot = resolve(
  captureRoot,
  '../../../rigs/src/hosanna-ui-examples/rigs/collection-view',
);

const expectedRigNames = [
  'CollectionViewStickyRowsHybridLongPressRig',
  'CollectionViewStickyRowsVerticalFloatingRig',
  'CollectionViewSupplementaryViewsRig',
  'CollectionViewVerticalStickyFocusRectRig',
  'HorizontalFocusStrategiesRig',
  'SeasonListRig',
  'VariableCellWidthRig',
  'VerticalFocusStrategiesRig',
];

const expectedCollectionViewIds = {
  'sticky-rows-hybrid-long-press': 'collectionView-sticky-hybrid-long-press',
  'vertical-focus-strategies': 'VerticalFocusStrategiesRig',
} as const;

describe('CollectionView browser capture internal host boundary', () => {
  it('maps every preserved capture journey to a private rig source', () => {
    const registeredNames = Object.values(collectionViewContractRigs)
      .map((rig) => rig.originalName)
      .sort();
    expect(registeredNames).toEqual(expectedRigNames);

    for (const rigName of registeredNames) {
      expect(existsSync(resolve(rigSourceRoot, `${rigName}.ts`)), rigName).toBe(true);
    }
  });

  it('uses the CollectionView id declared by each standalone capture rig', () => {
    for (const [rigId, collectionViewId] of Object.entries(expectedCollectionViewIds)) {
      const rig = collectionViewContractRigs[rigId];
      const source = readFileSync(resolve(rigSourceRoot, `${rig.originalName}.ts`), 'utf8');

      expect(rig.collectionViewId, rigId).toBe(collectionViewId);
      expect(source, rig.originalName).toContain(`private collectionViewId = '${collectionViewId}'`);
    }
  });

  it('enters the StickyRows CollectionView before preparing its selected tab', () => {
    const rig = collectionViewContractRigs['sticky-rows-hybrid-long-press'];

    for (const captureCase of rig.captureCases) {
      expect(captureCase.prepareArgs?.[0], `${captureCase.strategy}/${captureCase.tab}`)
        .toBe('--down=1');
    }
  });

  it('registers the real repeat and composed-input journey for every vertical strategy', () => {
    const rig = collectionViewContractRigs['sticky-rows-hybrid-long-press'];
    const cases = rig.captureCases.filter((captureCase) =>
      captureCase.journey === 'repeat-long-press-composed');

    expect(cases.map((captureCase) => [captureCase.strategy, captureCase.tab])).toEqual([
      ['floating', 'supplements'],
      ['fixed', 'supplements'],
      ['hybrid', 'supplements'],
    ]);
    expect(cases.every((captureCase) =>
      captureCase.captureArgs?.includes('--focus-indicator-source=poster'))).toBe(true);
  });

  it('does not retain external-host synchronization metadata', () => {
    for (const rig of Object.values(collectionViewContractRigs)) {
      expect(rig).not.toHaveProperty('hostFile');
      expect(rig).not.toHaveProperty('contractName');
      expect(rig).not.toHaveProperty('runtimeFiles');
      expect(rig).not.toHaveProperty('replacements');
    }
  });

  it('resolves browser and debugger tooling without a Samples checkout', () => {
    const source = [
      'run-collection-view-contracts.mjs',
      'debugger-client.mjs',
      'capture-collection-view-contract.mjs',
      'capture-collection-view-rig-journey.mjs',
      'capture-collection-view-horizontal-traversal.mjs',
      'capture-collection-view-single-traversal.mjs',
      'capture-collection-view-tab-switch.mjs',
      'prepare-collection-view-tab.mjs',
      'prepare-season-list-contract.mjs',
    ].map((file) => readFileSync(resolve(captureRoot, file), 'utf8')).join('\n');

    expect(source).not.toMatch(/hosanna-ui-samples|HOSANNA_SAMPLES_ROOT|puppeteer/i);
    expect(source).toContain("createRequire(resolve(rigPackageRoot, 'package.json'))");
    expect(source).toContain('process.env.HOSANNA_MANAGEMENT_PORT');
    expect(source).not.toMatch(/new HosannaDebuggerClient\(59150/);
    expect(source).not.toMatch(/HOSANNA_PLAYWRIGHT_CHANNEL|browser\?\.process/);
    expect(source).toContain('...(captureCase.captureArgs ?? [])');
    expect(source).toContain('browser.close()');
  });
});
