// Only a refresh needs the private scores and framework dependencies.
// Keep normal website validation independent of captures and local installs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { packages } from '../../test/brs-preview/conformance/gallery-inputs.mjs';

const { values } = parseArgs({
  options: { scores: { type: 'string' }, gallery: { type: 'string' }, candidate: { type: 'boolean' } },
});
const read = name => JSON.parse(readFileSync(new URL('../src/components/SampleScorecard/' + name, import.meta.url)));
const simulators = ['hosanna', 'engine'];
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));
const statuses = ['pass', 'mismatch', 'unsupported', 'unmeasured', 'inapplicable'];

// Allow only fixed-plan identities and verdicts out of the private report.
// Never include device records, traces, reviewer identities or capture paths.
async function project(bytes) {
  const { catalog, gallery } = await import('../../test/brs-preview/conformance/gallery.mjs');
  const { directory } = await import('../../test/brs-preview/conformance/gallery-replay.mjs');
  const { categoryTotals, combine, summarize } = await import('../../test/brs-preview/conformance/gallery-score.mjs');
  const report = JSON.parse(bytes);
  assert.deepEqual(report.rejected, []);
  assert.match(report.head, /^[a-f0-9]{40}$/);
  for (const [key, value] of Object.entries(catalog)) assert.deepEqual(report[key], value, key);
  assert.equal(report.rows.length, gallery.length);
  const rows = gallery.map(({ id, path, sha, keys, mode, resolutions, checks, inapplicable }, i) => {
    const row = report.rows[i];
    assert.deepEqual([row.id, row.sha, row.keys, row.checks], [id, sha, keys, checks], id);
    assert.deepEqual(
      row.cases.map(c => c.resolution),
      resolutions,
      id
    );
    for (const { resolution, sources } of row.cases) {
      for (const target of ['device', ...simulators]) {
        const original = directory({ id, resolution, variant: 'original', target });
        const source = sources[target];
        assert.equal(source.report, original + '/run.json', 'Missing or substituted original ' + original);
        assert.equal(source.sha, sha, original);
        if (target !== 'device') assert.equal(source.head, report.head, original);
      }
    }
    const cases = row.cases.map(({ resolution, results }) => ({
      resolution,
      ...map(simulators, simulator => {
        const result = results[simulator];
        assert.equal(result.key, [id, resolution, 'original', simulator].join('-'));
        assert.equal(result.invalid, false, result.key);
        const summary = summarize(result.checks);
        for (const [key, value] of Object.entries(summary)) assert.equal(result[key], value, result.key);
        return map([...Object.keys(checks), ...Object.keys(inapplicable)], name => {
          const status = result.checks[name].status;
          assert.ok(statuses.includes(status), result.key);
          assert.equal(status === 'inapplicable', name in inapplicable, result.key);
          return status;
        });
      }),
    }));
    const scores = combine(row.cases);
    assert.deepEqual(scores, row.scores, id);
    return { id, path, sha, keys, mode, cases, scores };
  });
  assert.deepEqual(categoryTotals(rows), report.counts);
  return {
    head: report.head,
    revision: catalog.revision,
    digest: createHash('sha256').update(bytes).digest('hex'),
    rows,
  };
}

// Keep each resolution on one line so reviewers can see which checks changed.
function print({ rows, ...metadata }) {
  const formatted = rows.map(({ cases, scores, ...sample }) =>
    [
      '    ' + JSON.stringify(sample).slice(0, -1) + ',',
      '     "cases":[',
      cases.map(c => '       ' + JSON.stringify(c)).join(',\n'),
      '     ],',
      '     "scores":' + JSON.stringify(scores) + '}',
    ].join('\n')
  );
  console.log(
    JSON.stringify(metadata, undefined, 2).slice(0, -2) + ',\n  "rows": [\n' + formatted.join(',\n') + '\n  ]\n}'
  );
}

// Validate the public metadata against the same plan as the scorecard.
// A local path, signed redirect or private capture record cannot be published.
function verifyGallery(entries, rows) {
  const allowed = ['id', 'resolution', 'variant', 'head', 'sha', 'keys', 'stills', 'video', 'at', 'alignment', 'note', 'frameClock'];
  const attachments = new Set();
  const builds = new Set();
  for (const entry of entries) {
    const { id, resolution, variant, head, sha, keys, stills, video, at, alignment, note } = entry;
    const row = rows.find(sample => sample.id === id);
    const key = [id, resolution, head].join('/');
    assert.ok(
      row?.cases.some(c => c.resolution === resolution),
      key
    );
    assert.ok(!builds.has(key), 'Duplicate capture ' + key);
    builds.add(key);
    assert.ok(
      Object.keys(entry).every(field => allowed.includes(field)),
      'Unexpected capture metadata ' + key
    );
    assert.match(head, /^[a-f0-9]{40}$/, key);
    assert.match(sha, /^[a-f0-9]{64}$/, key);
    assert.equal(variant, row.mode === 'external' ? 'control' : 'original', key);
    assert.equal(sha === row.sha, variant === 'original', key);
    assert.deepEqual(keys, row.keys, key);
    for (const url of [stills, ...('video' in entry ? [video] : [])]) {
      assert.match(
        url,
        /^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
        key
      );
      assert.ok(!attachments.has(url), 'Repeated attachment ' + key);
      attachments.add(url);
    }
    for (const text of [note, alignment]) {
      if (text === undefined) continue;
      assert.ok(typeof text === 'string' && text.trim().length > 0, key);
      assert.doesNotMatch(text, /[\/\\\r\n]/, key);
    }
    assert.equal(!!video, !!alignment, key);
    if ('frameClock' in entry) assert.ok(video && entry.frameClock === 'edge-frame-swap', key);
    if ('at' in entry) {
      assert.ok(video && Array.isArray(at) && at.length === keys.length + 1 && at[0] === 0, key);
      assert.ok(
        at.every((t, i) => Number.isFinite(t) && (!i || t > at[i - 1])),
        key
      );
    }
  }
  for (const row of rows) {
    for (const { resolution } of row.cases) {
      // The rotated rectangle failed to launch. The FHD request returned HD.
      if (row.id === 'RectangleRotatedExample' || (row.id === 'RectangleExample' && resolution === 'fhd')) continue;
      assert.ok(
        entries.some(entry => row.id === entry.id && resolution === entry.resolution),
        row.id
      );
    }
  }
  for (const id of ['GridPanelExample', 'RowListExample']) {
    assert.ok(
      entries.some(entry => entry.id === id && entry.video && entry.at),
      'Missing focus sequence ' + id
    );
  }
}

const candidate = values.scores && (await project(readFileSync(values.scores)));
const snapshot = read('measurements.json');
if (values.gallery) {
  assert.ok(!candidate && values.candidate, 'Use --gallery with --candidate alone');
  const entries = JSON.parse(readFileSync(values.gallery));
  verifyGallery(entries, snapshot.rows);
  console.log('[\n' + entries.map(entry => '  ' + JSON.stringify(entry)).join(',\n') + '\n]');
} else if (values.candidate) {
  assert.ok(candidate, 'Supply --scores with an inspected replay');
  print(candidate);
} else {
  verifyGallery(read('../SampleExplorer/gallery.json'), snapshot.rows);
  const observations = read('observations.json');
  if (candidate) assert.deepEqual(snapshot, candidate, 'The published rows differ from the measured scores');
  const page = readFileSync(new URL('../docs/platforms/roku-sample-scorecard.md', import.meta.url), 'utf8');
  for (const value of [snapshot.head, snapshot.revision, snapshot.digest]) {
    assert.ok(page.includes(value), 'Missing scorecard provenance ' + value);
  }
  assert.equal(snapshot.rows.length, 64);
  assert.equal(snapshot.rows.flatMap(row => row.cases).length, 65);
  assert.equal(snapshot.rows.filter(row => row.mode === 'external').length, 15);
  assert.deepEqual(
    Object.keys(observations.samples),
    snapshot.rows.map(row => row.id)
  );
  for (const [i, row] of snapshot.rows.entries()) {
    const [path, design, sha] = packages[i];
    assert.deepEqual([row.path, row.id, row.sha], ['ux components/' + path, path.split('/').at(-1), sha]);
    assert.deepEqual(
      row.cases.map(c => c.resolution),
      design === 'implicit' ? ['hd'] : design.split(',')
    );
    const { checkpoint, note } = observations.samples[row.id];
    assert.ok(Number.isInteger(checkpoint) && checkpoint >= 0 && checkpoint <= row.keys.length && note.trim(), row.id);
    assert.match(
      observations.sheets[Math.floor(i / 8)],
      /^https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9-]{36}$/
    );
  }
  for (const target of simulators) {
    for (const metric of ['visual', 'behavior', 'combined']) {
      const results = snapshot.rows.map(row => row.scores[target][metric]);
      const counts = map(statuses, status => results.filter(value => value === status).length);
      assert.deepEqual(counts, observations.counts[target][metric], target + ' ' + metric);
    }
  }
  console.log('Verified 64 sample identities, observations and totals at ' + snapshot.head);
}
