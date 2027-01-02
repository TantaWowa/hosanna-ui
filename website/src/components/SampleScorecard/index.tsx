import { useEffect, useState } from 'react';
import Link from '@docusaurus/Link';
import useIsBrowser from '@docusaurus/useIsBrowser';
import { useHistory, useLocation } from '@docusaurus/router';
import {
  categories,
  benchmarks,
  current,
  findBenchmark,
  evidenceLink,
  keys,
  methodFrom,
  methods,
  previous,
  recording,
  scores,
  simulators,
  statuses,
} from './results';
import type { Benchmark, Category, Method, Original, Sample, Status } from './results';
import { compareRuns, firstDifference, imageChange } from './outcomes.mjs';
import measurements from './measurements.json';
import styles from './styles.module.css';

const marks = { pass: '✓', mismatch: '×', unsupported: '!', unmeasured: '?' };
const labels = { ...statuses, inapplicable: 'Inapplicable' };
const checks = [
  'content',
  'geometry',
  'clipping',
  'typography',
  'motion',
  'state',
  'focus',
  'navigation',
  'selection',
  'events',
  'timing',
] as const;
function useMethod() {
  const history = useHistory();
  const { pathname, search, hash } = useLocation();
  const params = new URLSearchParams(search);
  const method = methodFrom(params);
  const build = findBenchmark(params.get('head')) ?? current;
  function update(key: string, value: string) {
    params.set(key, value);
    history.replace({ pathname, search: params.toString(), hash });
  }
  return {
    method,
    build,
    choose: (metric: Method) => update('metric', metric),
    selectBuild: (head: string) => update('head', head),
  };
}

const explanations = {
  strict:
    'Compare Edge PNGs directly with Roku JPEGs. At most 2% of each region may differ by over 24 levels in any RGB channel.',
  calibrated:
    'Predict the Roku JPEG once, then check the 2% limit and the worst tile. Only FHD passed calibration. HD stays unmeasured.',
  perceptual: 'Every foreground region needs a mean similarity of 0.985 and a lowest window of 0.75 or higher.',
};

function Totals({ method, rows }: { method: Method; rows: Sample[] }) {
  return (
    <div className={styles.pair}>
      {keys(simulators).map(target => {
        const changes = rows.map(row => imageChange(row.scores[target].pixels, scores(row, method)[target].pixels));
        const count = (value: string) => changes.filter(change => change === value).length;
        return (
          <section key={target} aria-label={simulators[target]}>
            <div className={styles.metric}>
              <strong>{simulators[target]}</strong>
              {keys(statuses).map(status => (
                <b key={status} className={styles[status]} aria-hidden='true'>
                  {marks[status]}
                </b>
              ))}
            </div>
            {keys(categories).map(category => {
              const results = rows.map(row => scores(row, method)[target][category]);
              const total = (status: Status) => results.filter(result => result === status).length;
              return (
                <div key={category} className={styles.metric}>
                  <span>{categories[category]}</span>
                  <span className={styles.bar} aria-hidden='true'>
                    {keys(statuses).map(status => (
                      <i key={status} className={styles[status]} style={{ flex: total(status) }} />
                    ))}
                  </span>
                  {keys(statuses).map(status => (
                    <b key={status} className={styles[status]} title={statuses[status]}>
                      <span className={styles.srOnly}>{statuses[status]} </span>
                      {total(status)}
                    </b>
                  ))}
                </div>
              );
            })}
            {method !== 'strict' && (
              <p className={styles.change}>
                Image vs strict · {count('gain')} gained · {count('loss')} lost · {count('tie')} tied ·{' '}
                {count('unavailable')} unavailable
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function BuildPicker({ build, selectBuild }: { build: Benchmark; selectBuild: (head: string) => void }) {
  return (
    <div className={styles.methods} role='group' aria-label='Benchmark date'>
      {benchmarks.map(({ head, date }) => (
        <button type='button' key={head} aria-pressed={head === build.head} onClick={() => selectBuild(head)}>
          {date} · {head.slice(0, 7)}
        </button>
      ))}
    </div>
  );
}

function Changes({ method, group }: { method: Method; group: 'samples' | 'controls' }) {
  return (
    <details className={styles.control}>
      <summary>Compare January 1 → January 2 · {group === 'samples' ? 'originals' : 'controls'}</summary>
      <p>
        A gain goes from mismatch to pass. A loss goes from pass to mismatch. Two measured matches or two measured
        mismatches tie. Other pairs are unavailable, even if one run passed.
      </p>
      <div className={styles.pair}>
        {keys(simulators).map(target => (
          <section key={target}>
            <strong>{simulators[target]}</strong>
            <table className={styles.deltas} aria-label={simulators[target] + ' changes in ' + group}>
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Passes</th>
                  <th>Gain</th>
                  <th>Loss</th>
                  <th>Tie</th>
                  <th>Unavailable</th>
                </tr>
              </thead>
              <tbody>
                {keys(categories).map(key => {
                  const change = compareRuns(previous[group], current[group], method, target, key);
                  return (
                    <tr key={key}>
                      <th scope='row'>{categories[key]}</th>
                      <td>
                        {change.from} → {change.to}
                      </td>
                      <td>{change.gain}</td>
                      <td>{change.loss}</td>
                      <td>{change.tie}</td>
                      <td>{change.unavailable}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </details>
  );
}

export function SampleTotals() {
  const { method, choose, build, selectBuild } = useMethod();
  const { samples: originals, controls } = build;
  return (
    <figure data-sample-scorecard='' className={styles.totals} aria-label='Outcomes across all 64 original packages'>
      <BuildPicker {...{ build, selectBuild }} />
      <div className={styles.methods} role='group' aria-label='Image test'>
        {keys(methods).map(key => (
          <button type='button' key={key} aria-pressed={method === key} onClick={() => choose(key)}>
            {methods[key]}
          </button>
        ))}
      </div>
      <p>{explanations[method]}</p>
      <figcaption>
        <strong>
          {build.date} · {originals.length} originals
        </strong>
        {keys(statuses).map(status => (
          <span key={status}>
            <b aria-hidden='true' className={styles[status]}>
              {marks[status]}
            </b>{' '}
            {statuses[status]}
          </span>
        ))}
      </figcaption>
      <div aria-live='polite' aria-atomic='true'>
        <span className={styles.srOnly}>{methods[method]} image test</span>
        <Totals method={method} rows={originals} />
      </div>
      <Changes method={method} group='samples' />
      <details className={styles.control}>
        <summary>{controls.length} offline controls · excluded from the 64 originals</summary>
        <p>These packages used local URLs on all three targets. Their results apply only to the substituted copies.</p>
        <Totals method={method} rows={controls} />
        <Changes method={method} group='controls' />
      </details>
    </figure>
  );
}

function Evidence({ row, item, method }: { row: Sample; item: Sample['cases'][number]; method: Method }) {
  const { resolution, images } = item;
  const entry = recording(row, resolution);
  const steps = Math.max(...keys(simulators).map(target => images[target].frames.length));
  const original = row.mode !== 'external';
  const label = original ? 'Original ZIP' : 'Offline control';
  return (
    <div className={styles.evidence}>
      <strong>
        {label} · {resolution.toUpperCase()} · {row.head.slice(0, 10)}
      </strong>
      {entry ? (
        <div className={styles.links}>
          {steps > 0 ? (
            ['Start', ...row.keys].map((key, i) => (
              <Link key={i} to={evidenceLink(row, resolution, i, method) + '&region=1'}>
                {i} {key}
              </Link>
            ))
          ) : (
            <span>No matched foreground measurements</span>
          )}
          {keys(simulators).map(target => {
            const first = firstDifference(images[target].frames, method, measurements);
            return (
              first && (
                <Link key={target} to={evidenceLink(row, resolution, first.step, method) + '&region=' + first.region}>
                  {simulators[target]} first miss · {first.step}, region {first.region}
                </Link>
              )
            );
          })}
          {entry.video && <Link to={evidenceLink(row, resolution, 0, method, 'video')}>Watch video</Link>}
        </div>
      ) : (
        <div>No recording for this build and resolution in the explorer.</div>
      )}
      {keys(simulators).some(target => images[target].unmatched) && (
        <div>The stills show different animation phases. Use the motion check.</div>
      )}
    </div>
  );
}

function Score({ scores }: { scores: Sample['scores'] }) {
  return keys(simulators).map(target => (
    <span className={styles.score} key={target}>
      <span className={styles.scoreName}>{simulators[target]}</span>
      {keys(categories).map(category => {
        const status = scores[target][category] as keyof typeof statuses;
        const title = categories[category] + ' ' + statuses[status];
        return (
          <b className={styles[status]} title={title} key={category}>
            <span className={styles.srOnly}>{title}</span>
            <span aria-hidden='true'>{marks[status]}</span>
          </b>
        );
      })}
    </span>
  ));
}

function CheckTable({
  label,
  comparison,
  item,
  method,
}: {
  label: string;
  comparison: Sample;
  item: Sample['cases'][number];
  method: Method;
}) {
  const other = comparison.cases.find(c => c.resolution === item.resolution)!;
  const name = label + ' ' + item.resolution.toUpperCase();
  const otherDate = comparison.head === previous.head ? 'Jan 1' : 'Jan 2';
  return (
    <table aria-label={name}>
      <thead>
        <tr>
          <th scope='col'>{item.resolution.toUpperCase()} check</th>
          {keys(simulators).map(target => (
            <th scope='col' key={target}>
              {simulators[target]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(['image', ...checks] as const).map(check => (
          <tr key={check}>
            <th scope='row'>
              {check === 'image' ? methods[method] + ' image' : check.charAt(0).toUpperCase() + check.slice(1)}
            </th>
            {keys(simulators).map(target => {
              const read = (subject: Sample['cases'][number]) =>
                (check === 'image' ? subject.images[target][method] : subject[target][check]) as keyof typeof labels;
              const selected = read(item);
              const alternate = read(other);
              return (
                <td className={styles[selected]} key={target}>
                  {labels[selected]}
                  {selected !== alternate && (
                    <small className={styles.other}>
                      {otherDate} · {labels[alternate]}
                    </small>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SampleDetails({ row, method, build }: { row: Original; method: Method; build: Benchmark }) {
  const control = build.controls.find(item => item.id === row.id);
  const other = build === current ? previous : current;
  const earlier = previous.samples[row.index];
  const latest = current.samples[row.index];
  const proof = control ?? row;
  const resolution = proof.cases[0].resolution;
  const source = 'https://github.com/rokudev/samples/tree/' + measurements.revision + '/' + encodeURI(row.path);
  return (
    <details className={styles.sample} id={row.id}>
      <summary>
        <span className={styles.name}>{row.id}</span>
        <Score scores={scores(row, method)} />
      </summary>
      <div className={styles.detail}>
        <p>
          <strong>
            {build.date} · {control ? 'Offline control' : 'Original'}
          </strong>{' '}
          {row.note}
        </p>
        <div className={styles.history}>
          {keys(simulators).map(target => {
            const before = scores(earlier, method)[target];
            const after = scores(latest, method)[target];
            return (
              <div key={target}>
                <strong>{simulators[target]} · Original · January 1 → 2</strong>
                {keys(categories).map(key => (
                  <div key={key}>
                    {categories[key]} · {statuses[before[key] as Status]} → {statuses[after[key] as Status]}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <p>
          <strong>Inputs</strong> {row.keys.join(' → ')}
        </p>
        <div className={styles.links}>
          {recording(proof, resolution) && (
            <Link to={evidenceLink(proof, resolution, row.checkpoint, method)}>Compare checkpoints</Link>
          )}
          {row.sheet && (
            <a href={row.sheet}>
              Checkpoint {row.checkpoint} · sheet row {(row.index % 8) + 1}
            </a>
          )}
          <Link to={'?metric=' + method + '&head=' + other.head + '#' + row.id}>Inspect {other.date}</Link>
          <a href={source}>Roku source</a>
          <a href={'?metric=' + method + '&head=' + row.head + '#' + row.id}>Link to sample</a>
        </div>
        {control && <p>The explorer shows a separate offline control. The original has no device measurements.</p>}
        {row.cases.map(item => (
          <div key={item.resolution}>
            <Evidence row={proof} item={proof.cases.find(c => c.resolution === item.resolution)!} method={method} />
            <CheckTable label={row.id} comparison={other.samples[row.index]} item={item} method={method} />
            {control && (
              <details className={styles.control}>
                <summary>Offline control checks · excluded from original scores</summary>
                <CheckTable
                  label={row.id + ' control'}
                  comparison={other.controls.find(c => c.id === row.id)!}
                  item={control.cases.find(c => c.resolution === item.resolution)!}
                  method={method}
                />
                <small>
                  Control ZIP SHA-256 <code>{control.sha}</code>
                </small>
              </details>
            )}
          </div>
        ))}
        <small>
          ZIP SHA-256 <code>{row.sha}</code>
        </small>
      </div>
    </details>
  );
}

export function SampleResults() {
  const interactive = useIsBrowser();
  const { method, choose, build, selectBuild } = useMethod();
  const { samples } = build;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('combined');
  const [filter, setFilter] = useState('');
  const reset = () => {
    setQuery('');
    setFilter('');
    setCategory('combined');
  };
  useEffect(() => {
    function showLinkedSample() {
      const id = location.hash.slice(1);
      if (!current.samples.some(row => row.id === id)) return;
      reset();
      requestAnimationFrame(() => {
        const target = document.getElementById(id) as HTMLDetailsElement;
        if (!target) return;
        target.open = true;
        target.querySelector('summary')?.focus({ preventScroll: true });
        target.scrollIntoView();
      });
    }
    showLinkedSample();
    window.addEventListener('hashchange', showLinkedSample);
    return () => window.removeEventListener('hashchange', showLinkedSample);
  }, []);

  const visible = samples.filter(row => {
    if (!row.id.toLowerCase().includes(query.trim().toLowerCase())) return false;
    const selected = scores(row, method);
    const { hosanna, engine } = selected;
    if (filter === 'hosanna' || filter === 'engine') {
      const other = filter === 'hosanna' ? engine : hosanna;
      return selected[filter][category] === 'pass' && ['mismatch', 'unsupported'].includes(other[category]);
    }
    if (['gain', 'loss', 'tie', 'unavailable'].includes(filter)) {
      const before = scores(previous.samples[row.index], method);
      const after = scores(current.samples[row.index], method);
      return keys(simulators).some(target => imageChange(before[target][category], after[target][category]) === filter);
    }
    if (filter === 'different') return hosanna[category] !== engine[category];
    if (filter === 'external') return row.mode === 'external';
    return !filter || hosanna[category] === filter || engine[category] === filter;
  });

  return (
    <div className={styles.browser}>
      {interactive && (
        <>
          <BuildPicker {...{ build, selectBuild }} />
          <div className={styles.filters}>
            <label>
              Sample name
              <input type='search' placeholder='Find a sample' value={query} onChange={e => setQuery(e.target.value)} />
            </label>
            <label>
              Image test
              <select value={method} onChange={e => choose(e.target.value as Method)}>
                {keys(methods).map(key => (
                  <option key={key} value={key}>
                    {methods[key]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Check
              <select
                value={category}
                disabled={filter === 'external'}
                onChange={e => setCategory(e.target.value as Category)}
              >
                {keys(categories).map(key => (
                  <option key={key} value={key}>
                    {categories[key]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Result in either preview
              <select value={filter} onChange={e => setFilter(e.target.value)}>
                <option value=''>All results</option>
                {keys(statuses).map(key => (
                  <option key={key} value={key}>
                    {statuses[key]}
                  </option>
                ))}
                <option value='different'>Different results</option>
                <option value='engine'>brs-engine pass only</option>
                <option value='hosanna'>Hosanna pass only</option>
                <option value='external'>External hosts</option>
                <optgroup label='January 1 → January 2'>
                  <option value='gain'>Gain</option>
                  <option value='loss'>Loss</option>
                  <option value='tie'>Tie</option>
                  <option value='unavailable'>Unavailable pair</option>
                </optgroup>
              </select>
            </label>
          </div>
          <div className={styles.count}>
            <span role='status'>
              {visible.length} of {samples.length} samples
            </span>
            <button type='button' onClick={reset}>
              Reset filters
            </button>
          </div>
        </>
      )}
      <div className={styles.heading} aria-hidden='true'>
        <span>
          Package <small>Image · Visual · Behavior · Combined</small>
        </span>
        <span>Hosanna</span>
        <span>brs-engine</span>
      </div>
      {visible.map(row => (
        <SampleDetails row={row} method={method} build={build} key={row.id} />
      ))}
    </div>
  );
}
