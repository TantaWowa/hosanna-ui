import { useEffect, useState } from 'react';
import Link from '@docusaurus/Link';
import useIsBrowser from '@docusaurus/useIsBrowser';
import { useHistory, useLocation } from '@docusaurus/router';
import {
  categories,
  controls,
  evidenceLink,
  keys,
  methodFrom,
  methods,
  originals,
  recording,
  scores,
  simulators,
  statuses,
} from './results';
import type { Category, Method, Sample, Status } from './results';
import { firstDifference, imageChange } from './outcomes.mjs';
import measurements from './measurements.json';
import observations from './observations.json';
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
const samples = originals.map((row, index) => ({
  ...row,
  index,
  ...observations.samples[row.id as keyof typeof observations.samples],
}));

function useMethod() {
  const history = useHistory();
  const { pathname, search, hash } = useLocation();
  const params = new URLSearchParams(search);
  const method = methodFrom(params);
  function choose(metric: Method) {
    params.set('metric', metric);
    history.replace({ pathname, search: params.toString(), hash });
  }
  return { method, choose };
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

export function SampleTotals() {
  const { method, choose } = useMethod();
  return (
    <figure data-sample-scorecard='' className={styles.totals} aria-label='Outcomes across all 64 original packages'>
      <div className={styles.methods} role='group' aria-label='Image test'>
        {keys(methods).map(key => (
          <button type='button' key={key} aria-pressed={method === key} onClick={() => choose(key)}>
            {methods[key]}
          </button>
        ))}
      </div>
      <p>{explanations[method]}</p>
      <figcaption>
        <strong>{originals.length} originals</strong>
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
      <details className={styles.control}>
        <summary>{controls.length} offline controls · excluded from the 64 originals</summary>
        <p>These packages used local URLs on all three targets. Their results apply only to the substituted copies.</p>
        <Totals method={method} rows={controls} />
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
        {label} · {resolution.toUpperCase()} · {measurements.head.slice(0, 10)}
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

function SampleDetails({ row, method }: { row: (typeof samples)[number]; method: Method }) {
  const control = controls.find(item => item.id === row.id);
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
        <p>{row.note}</p>
        <p>
          <strong>Inputs</strong> {row.keys.join(' → ')}
        </p>
        <div className={styles.links}>
          <Link to={evidenceLink(proof, resolution, row.checkpoint, method)}>Compare checkpoints</Link>
          <a href={observations.sheets[Math.floor(row.index / 8)]}>
            Checkpoint {row.checkpoint} · sheet row {(row.index % 8) + 1}
          </a>
          <a href={source}>Roku source</a>
          <a href={'?metric=' + method + '#' + row.id}>Link to sample</a>
        </div>
        {control && <p>The explorer shows a separate offline control. The original has no device measurements.</p>}
        {row.cases.map(item => (
          <div key={item.resolution}>
            <Evidence row={proof} item={proof.cases.find(c => c.resolution === item.resolution)!} method={method} />
            <table aria-label={row.id + ' ' + item.resolution.toUpperCase()}>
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
                <tr>
                  <th scope='row'>{methods[method]} image</th>
                  {keys(simulators).map(target => {
                    const result = item.images[target][method] as Status;
                    return (
                      <td className={styles[result]} key={target}>
                        {labels[result]}
                      </td>
                    );
                  })}
                </tr>
                {checks.map(check => (
                  <tr key={check}>
                    <th scope='row'>{check.charAt(0).toUpperCase() + check.slice(1)}</th>
                    {keys(simulators).map(target => {
                      const result = item[target][check] as keyof typeof labels;
                      return (
                        <td className={styles[result]} key={target}>
                          {labels[result]}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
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
  const { method, choose } = useMethod();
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
      if (!samples.some(row => row.id === id)) return;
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
    const current = scores(row, method);
    const { hosanna, engine } = current;
    if (filter === 'hosanna' || filter === 'engine') {
      const other = filter === 'hosanna' ? engine : hosanna;
      return current[filter][category] === 'pass' && ['mismatch', 'unsupported'].includes(other[category]);
    }
    if (filter === 'different') return hosanna[category] !== engine[category];
    if (filter === 'external') return row.mode === 'external';
    return !filter || hosanna[category] === filter || engine[category] === filter;
  });

  return (
    <div className={styles.browser}>
      {interactive && (
        <>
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
        <SampleDetails row={row} method={method} key={row.id} />
      ))}
    </div>
  );
}
