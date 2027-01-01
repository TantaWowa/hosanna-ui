import { useEffect, useState } from 'react';
import Link from '@docusaurus/Link';
import useIsBrowser from '@docusaurus/useIsBrowser';
import measurements from './measurements.json';
import observations from './observations.json';
import styles from './styles.module.css';

const simulators = { hosanna: 'Hosanna', engine: 'brs-engine' };
const categories = { visual: 'Visual', behavior: 'Behavior', combined: 'Combined' };
const statuses = { pass: 'Pass', mismatch: 'Mismatch', unsupported: 'Unsupported', unmeasured: 'Unmeasured' };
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
const keys = <T extends object>(object: T) => Object.keys(object) as (keyof T)[];
type Sample = (typeof measurements.rows)[number];
type Category = keyof typeof categories;
const samples = measurements.rows.map((row, index) => ({
  ...row,
  index,
  ...observations.samples[row.id as keyof typeof observations.samples],
}));

export function SampleTotals() {
  return (
    <figure className={styles.totals} aria-label='Outcomes across all 64 original packages'>
      <figcaption>
        {keys(statuses).map(status => (
          <span key={status}>
            <b aria-hidden='true' className={styles[status]}>
              {marks[status]}
            </b>{' '}
            {statuses[status]}
          </span>
        ))}
      </figcaption>
      <div className={styles.pair}>
        {keys(simulators).map(target => (
          <section key={target}>
            <div className={styles.metric}>
              <strong>{simulators[target]}</strong>
              {keys(statuses).map(status => (
                <b key={status} className={styles[status]} aria-hidden='true'>
                  {marks[status]}
                </b>
              ))}
            </div>
            {keys(categories).map(category => {
              const counts = observations.counts[target][category];
              return (
                <div key={category} className={styles.metric}>
                  <span>{categories[category]}</span>
                  <span className={styles.bar} aria-hidden='true'>
                    {keys(statuses).map(status => (
                      <i key={status} className={styles[status]} style={{ flex: counts[status] }} />
                    ))}
                  </span>
                  {keys(statuses).map(status => (
                    <b key={status} className={styles[status]} title={statuses[status]}>
                      <span className={styles.srOnly}>{statuses[status]} </span>
                      {counts[status]}
                    </b>
                  ))}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </figure>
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

function SampleDetails({ row }: { row: (typeof samples)[number] }) {
  const source = 'https://github.com/rokudev/samples/tree/' + measurements.revision + '/' + encodeURI(row.path);
  return (
    <details className={styles.sample} id={row.id}>
      <summary>
        <span className={styles.name}>{row.id}</span>
        <Score scores={row.scores} />
      </summary>
      <div className={styles.detail}>
        <p>{row.note}</p>
        <p>
          <strong>Inputs</strong> {row.keys.join(' → ')}
        </p>
        <div className={styles.links}>
          <Link to={'/roku-comparisons?sample=' + row.id + '&step=' + row.checkpoint}>
            Compare checkpoints
          </Link>
          <a href={observations.sheets[Math.floor(row.index / 8)]}>
            Checkpoint {row.checkpoint} · sheet row {(row.index % 8) + 1}
          </a>
          <a href={source}>Roku source</a>
          <a href={'#' + row.id}>Link to sample</a>
        </div>
        {row.cases.map(item => (
          <table key={item.resolution} aria-label={row.id + ' ' + item.resolution.toUpperCase()}>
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
    const { hosanna, engine } = row.scores;
    if (filter === 'hosanna' || filter === 'engine') {
      const other = filter === 'hosanna' ? engine : hosanna;
      return row.scores[filter][category] === 'pass' && ['mismatch', 'unsupported'].includes(other[category]);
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
          Package <small>Visual · Behavior · Combined</small>
        </span>
        <span>Hosanna</span>
        <span>brs-engine</span>
      </div>
      {visible.map(row => (
        <SampleDetails row={row} key={row.id} />
      ))}
    </div>
  );
}
