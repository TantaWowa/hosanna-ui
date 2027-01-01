import { strict as assert } from 'node:assert';
import test from 'node:test';
import { indexProbes, PROBE_ROOT, readCatalog, REVISION } from './catalog.mjs';

function fixture(entries) {
  return indexProbes(new Map(Object.entries(entries).map(([path, text]) => [`${PROBE_ROOT}/${path}`, text])));
}

test('counts directories once and keeps nested apps, alternate manifests and recording inputs', () => {
  const files = {
    'helper.mjs': '',
    'paired/cases/a/manifest': 'ui_resolutions=hd',
    'paired/cases/a/manifest-fhd': 'ui_resolutions=fhd',
    'paired/cases/b/manifest': '',
    'paired/device-trace-os16.0.txt': '',
    'paired/engine-trace-before.txt': '',
    'paired/engine-trace.txt': '',
    'paired/drive.sh': 'must not execute',
    'paired/device-sgnodes-A.xml': '',
    'visual/device-rest.jpg': '',
    'visual/engine-rest.png': '',
    'visual/derived-diff.png': '',
    'visual/images/device-icon.png': '',
    'engine/engine-trace-hd.txt': '',
    'engine/device-trace-decoded.txt': '',
    'device/device-trace.txt': '',
  };
  const catalog = fixture(files);
  assert.deepEqual(catalog, fixture(Object.fromEntries(Object.entries(files).reverse())));
  assert.deepEqual(catalog.counts, { total: 4, paired: 1, deviceOnly: 1, engineOnly: 1, neither: 1 });
  assert.deepEqual(catalog.helpers, [`${PROBE_ROOT}/helper.mjs`]);
  const paired = catalog.probes.find(probe => probe.id === 'paired');
  assert.equal(paired.apps.length, 2);
  assert.deepEqual(paired.apps[0].resolutions, ['hd']);
  assert.deepEqual(paired.apps[0].alternatives, [
    { manifest: `${paired.path}/cases/a/manifest-fhd`, resolutions: ['fhd'] },
  ]);
  assert.deepEqual(paired.scripts, [`${paired.path}/drive.sh`]);
  assert.deepEqual(paired.otherResults, [`${paired.path}/device-sgnodes-A.xml`]);
  const visual = catalog.probes.find(probe => probe.id === 'visual');
  assert.deepEqual(visual.images.map(image => image.source), ['derived', 'device', 'engine']);
  assert.equal(visual.coverage, 'neither');
});

test('uses trace headers, separates engine profiles and withholds incompatible README metadata', () => {
  const [probe] = fixture({
    'grid/manifest': 'ui_resolutions=fhd',
    'grid/README.md': '## Findings (Roku Express 4K+, OS 16.0.4)',
    'grid/device-trace-fhd.txt': 'PROBE|boot|res=HD\nPROBE|env|os=15.3\nprivate-field-must-stay-local',
    'grid/device-trace-mismatch.txt': 'PROBE|env|model=Roku Ultra os=16.0',
    'grid/device-trace-os16.0.txt': 'PROBE|env|os=16.0',
    'grid/engine-trace.txt': 'PROBE|boot|device|model=Roku TV os=16.1',
  }).probes;
  const [contradiction, otherModel, compatible, engine] = probe.traces;
  assert.equal(contradiction.resolution, 'hd');
  assert.equal(contradiction.resolutionSource, 'trace');
  assert.equal(contradiction.os, '15.3');
  assert.equal(contradiction.model, undefined);
  assert.equal(contradiction.conflictingReadmeLine, 1);
  assert.equal(otherModel.model, 'Roku Ultra');
  assert.equal(otherModel.os, '16.0');
  assert.equal(compatible.os, '16.0.4');
  assert.equal(compatible.model, 'Roku Express 4K+');
  assert.equal(compatible.resolution, undefined);
  assert.equal(engine.model, 'Roku TV');
  assert.equal(engine.os, '16.1');
  assert.equal(engine.readmeLine, undefined);
  assert.doesNotMatch(JSON.stringify(probe), /private-field-must-stay-local/);
});

test('retains distinct device variants without assigning ambiguous captures', () => {
  const [probe] = fixture({
    'multi/README.md': [
      'Device: Roku Ultra 4850CA, OS 16.0.4 `device-trace.txt`',
      'Device: Roku Express 4K+, OS 16.1.4 `device-trace-second.txt`',
    ].join('\n'),
    'multi/device-trace-second.txt': '',
    'multi/device-trace.txt': '',
    'multi/device-rest.jpg': '',
  }).probes;
  assert.deepEqual(probe.traces.map(trace => [trace.variant, trace.model, trace.readmeLine]), [
    ['second', 'Roku Express 4K+', 2],
    ['default', 'Roku Ultra 4850CA', 1],
  ]);
  assert.equal(probe.images[0].model, undefined);
  assert.equal(probe.images[0].os, undefined);
});

test('rejects an unrelated checkout before reading any probe files', () => {
  assert.throws(() => readCatalog(import.meta.dirname), /Expected brs-engine checkout/);
});

const checkout = process.env.BRS_ENGINE_CHECKOUT;
test('reproduces the pinned inventory from external Git objects', { skip: !checkout }, () => {
  const catalog = readCatalog(checkout);
  assert.equal(catalog.revision, REVISION);
  assert.match(catalog.license.notice, /MIT License[\s\S]*Marcelo Lv Cabral[\s\S]*Sean Barag/);
  assert.deepEqual(catalog.counts, { total: 132, paired: 85, deviceOnly: 4, engineOnly: 8, neither: 35 });
  const apps = catalog.probes.flatMap(probe => probe.apps);
  const traces = catalog.probes.flatMap(probe => probe.traces);
  assert.equal(apps.length, 156);
  assert.equal(apps.flatMap(app => app.alternatives).length, 5);
  assert.equal(traces.filter(trace => trace.derived).length, 12);
  assert.equal(traces.filter(trace => !trace.derived && trace.source === 'device').length, 108);
  assert.equal(traces.filter(trace => !trace.derived && trace.source === 'engine').length, 114);
  assert.equal(catalog.probes.flatMap(probe => probe.images).length, 139);
  const probe = id => catalog.probes.find(entry => entry.id === id);
  assert.equal(probe('loop-exit-scope-probe').apps.length, 14);
  assert.equal(probe('task-fanout-batch-probe').apps.length, 12);
  assert.equal(probe('zoomrowlist-defaults-probe').images[0].resolution, 'hd');
  const grid = probe('grid-rect-probe').traces.filter(trace => trace.source === 'device');
  assert.deepEqual(grid.map(trace => [trace.resolution, trace.resolutionSource]), [['fhd', 'trace'], ['hd', 'trace']]);
  const engine = probe('texteditbox-vertical-anchor-probe').traces.find(trace => trace.source === 'engine');
  assert.equal(engine.resolution, 'fhd');
  assert.equal(engine.profileResolution, 'hd');
});
