// Only a refresh needs the private scores and framework dependencies.
// Keep normal website validation independent of captures and local installs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { projectImages, verifyHistory, verifyResults } from './sample-images.mjs';
import { packages } from '../../test/brs-preview/conformance/gallery-inputs.mjs';

const { values } = parseArgs({
  options: { scores: { type: 'string' }, gallery: { type: 'string' }, candidate: { type: 'boolean' } },
});
const read = name => JSON.parse(readFileSync(new URL('../src/components/SampleScorecard/' + name, import.meta.url)));
const simulators = ['hosanna', 'engine'];
const map = (keys, fn) => Object.fromEntries(keys.map(key => [key, fn(key)]));
const statuses = ['pass', 'mismatch', 'unsupported', 'unmeasured', 'inapplicable'];

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const imageMethods = ['calibrated', 'perceptual'];

// This deliberately shares the scorer's verdicts. The website never infers
// matches from a scaled public still, a missing checkpoint or an offline control.
async function project(bytes) {
  const { catalog, gallery } = await import('../../test/brs-preview/conformance/gallery.mjs');
  const { directory } = await import('../../test/brs-preview/conformance/gallery-replay.mjs');
  const { calibration, validated } = await import('../../test/brs-preview/conformance/gallery-calibration.mjs');
  const { perceptualMetric } = await import('../../test/brs-preview/conformance/gallery-perceptual.mjs');
  const scorer = await import('../../test/brs-preview/conformance/gallery-score.mjs');
  const report = JSON.parse(bytes);
  assert.deepEqual(report.rejected, []);
  assert.match(report.head, /^[a-f0-9]{40}$/);
  for (const [key, value] of Object.entries(catalog)) assert.deepEqual(report[key], value, key);
  const extended = !!(report.calibration || report.perceptual);
  if (extended) {
    assert.ok(report.calibration && report.perceptual, 'Supply both --calibrated and --perceptual');
    for (const [expected, actual] of [
      [{ ...calibration, validated }, report.calibration],
      [perceptualMetric, report.perceptual],
    ])
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(actual[key], value, key);
  }

  function group(input, control) {
    const plans = gallery.filter(row => !control || row.mode === 'external');
    const variant = control ? 'control' : 'original';
    const countField = control ? 'controlCounts' : 'counts';
    assert.equal(input.length, plans.length, variant);
    const rows = plans.map((plan, i) => {
      const { id, path, sha, keys, mode, resolutions, checks, inapplicable } = plan;
      const row = input[i];
      assert.equal(row.id, id);
      const tested = control ? row.cases[0].sources.device.sha : sha;
      if (control) {
        assert.equal(row.originalSha, sha);
        assert.match(tested, /^[a-f0-9]{64}$/);
        assert.notEqual(tested, sha, id);
      } else assert.deepEqual([row.sha, row.keys, row.checks], [sha, keys, checks], id);
      assert.deepEqual(
        row.cases.map(c => c.resolution),
        resolutions,
        id
      );
      const cases = row.cases.map(({ resolution, sources, results }) => {
        const name = target => directory({ id, resolution, variant, target });
        for (const target of ['device', ...simulators]) {
          const source = sources[target];
          assert.equal(source.report, name(target) + '/run.json', 'Missing or substituted capture ' + name(target));
          assert.equal(source.sha, tested, name(target));
          if (target !== 'device') assert.equal(source.head, report.head, name(target));
        }
        const item = {
          resolution,
          ...map(simulators, simulator => {
            const result = results[simulator];
            assert.equal(result.key, name(simulator));
            assert.equal(result.invalid, false, result.key);
            for (const [key, value] of Object.entries(scorer.summarize(result.checks)))
              assert.equal(result[key], value, result.key);
            return map([...Object.keys(checks), ...Object.keys(inapplicable)], name => {
              const status = result.checks[name].status;
              assert.ok(statuses.includes(status), result.key);
              assert.equal(status === 'inapplicable', name in inapplicable, result.key);
              return status;
            });
          }),
        };
        if (extended) {
          item.images = map(simulators, target =>
            projectImages(results[target], plan, sources.device, resolution, report, scorer)
          );
          const [a, b] = simulators.map(target => results[target].perceptual.frames);
          if (a.length && b.length)
            assert.deepEqual(
              a.map(f => f.deviceSha),
              b.map(f => f.deviceSha),
              id
            );
        }
        return item;
      });
      const scores = scorer.combine(row.cases);
      assert.deepEqual(scores, row.scores, id);
      const output = { id, path, sha: tested, keys, mode, cases, scores };
      if (extended) {
        for (const target of simulators)
          scores[target].pixels = scorer.aggregate(cases.map(item => item.images[target].strict));
        for (const method of imageMethods) {
          output[method] = scorer.combine(row.cases, method);
          assert.deepEqual(output[method], row[method], id);
        }
      }
      return output;
    });
    assert.deepEqual(scorer.categoryTotals(rows), report[countField]);
    if (extended) {
      assert.deepEqual(scorer.categoryTotals(rows, 'calibrated'), report.calibration[countField]);
      assert.deepEqual(scorer.categoryTotals(rows, 'perceptual'), report.perceptual[countField]);
    }
    return rows;
  }

  const output = {
    head: report.head,
    revision: catalog.revision,
    digest: hash(bytes),
    rows: group(report.rows, false),
  };
  if (extended) {
    // Restore the scorer's strict-only serialization to verify the reviewed
    // historical file, including its bindings, independently of the rescore.
    const strip = (key, value) => (['calibration', ...imageMethods].includes(key) ? undefined : value);
    output.strictDigest = hash(JSON.stringify(report, strip, 2) + '\n');
    output.tolerances = catalog.tolerances;
    output.calibration = { version: calibration.version, validated, maxTileMean: calibration.maxTileMean };
    output.perceptual = perceptualMetric;
    output.controls = group(report.controls, true);
    verifyResults(output);
  }
  return output;
}

// Format each checkpoint independently so a refresh shows the changed regions.
function print({ rows, controls, ...metadata }) {
  const format = data =>
    data
      .map(({ cases, scores, calibrated, perceptual, ...sample }) =>
        [
          '    ' + JSON.stringify(sample).slice(0, -1) + ',',
          '     "cases":[',
          cases
            .map(({ images, ...c }) => {
              if (!images) return '       ' + JSON.stringify(c);
              const targets = simulators.map(target => {
                const { frames, ...image } = images[target];
                return (
                  '         "' +
                  target +
                  '":' +
                  JSON.stringify(image).slice(0, -1) +
                  ',"frames":[\n' +
                  frames.map(frame => '           ' + JSON.stringify(frame)).join(',\n') +
                  '\n         ]}'
                );
              });
              return '       ' + JSON.stringify(c).slice(0, -1) + ',"images":{\n' + targets.join(',\n') + '\n       }}';
            })
            .join(',\n'),
          '     ],',
          '     "scores":' +
            JSON.stringify(scores) +
            (calibrated
              ? ',\n     "calibrated":' +
                JSON.stringify(calibrated) +
                ',\n     "perceptual":' +
                JSON.stringify(perceptual)
              : '') +
            '}',
        ].join('\n')
      )
      .join(',\n');
  console.log(
    JSON.stringify(metadata, undefined, 2).slice(0, -2) +
      ',\n  "rows": [\n' +
      format(rows) +
      '\n  ]' +
      (controls ? ',\n  "controls": [\n' + format(controls) + '\n  ]' : '') +
      '\n}'
  );
}

// Validate the public metadata against the same plan as the scorecard.
// A local path, signed redirect or private capture record cannot be published.
function verifyGallery(entries, snapshots) {
  const { rows } = snapshots[0];
  const allowed = [
    'id',
    'resolution',
    'variant',
    'head',
    'sha',
    'keys',
    'stills',
    'video',
    'at',
    'alignment',
    'note',
    'frameClock',
  ];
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
    const build = snapshots.find(snapshot => snapshot.head === head);
    if (build && variant === 'control')
      assert.equal(sha, build.controls.find(control => control.id === id)?.sha, 'Wrong control ZIP ' + key);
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
const current = read('measurements.json');
const previous = read('baseline.json');
const snapshots = [current, previous];
if (values.gallery) {
  assert.ok(!candidate && values.candidate, 'Use --gallery with --candidate alone');
  const entries = JSON.parse(readFileSync(values.gallery));
  verifyGallery(entries, snapshots);
  console.log('[\n' + entries.map(entry => '  ' + JSON.stringify(entry)).join(',\n') + '\n]');
} else if (values.candidate) {
  assert.ok(candidate, 'Supply --scores with an inspected replay');
  print(candidate);
} else {
  verifyHistory(previous, current);
  verifyGallery(read('../SampleExplorer/gallery.json'), snapshots);
  const snapshot = candidate ? snapshots.find(build => build.head === candidate.head) : current;
  assert.ok(snapshot, 'Report does not belong to a published build');
  if (candidate && !candidate.strictDigest) {
    assert.equal(snapshot.strictDigest, candidate.digest, 'Historical report changed');
    const historical = snapshot.rows.map(({ calibrated, perceptual, scores, cases, ...row }) => ({
      ...row,
      scores: map(simulators, target => map(['visual', 'behavior', 'combined'], key => scores[target][key])),
      cases: cases.map(({ images, ...item }) => item),
    }));
    assert.deepEqual(historical, candidate.rows, 'Historical verdicts changed');
  } else if (candidate) assert.deepEqual(snapshot, candidate, 'The published rows differ from the measured scores');
  verifyNotes(current, read('observations.json'));
  verifyNotes(previous, read('baseline-observations.json'));
}

function verifyNotes(snapshot, observations) {
  const page = readFileSync(new URL('../docs/platforms/roku-sample-scorecard.md', import.meta.url), 'utf8');
  for (const value of [snapshot.head, snapshot.revision, snapshot.digest, snapshot.strictDigest]) {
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
    if (snapshot === previous)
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
