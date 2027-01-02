import { useEffect, useRef, useState } from 'react';
import Link from '@docusaurus/Link';
import { useHistory, useLocation } from '@docusaurus/router';
import measurements from '../SampleScorecard/measurements.json';
import gallery from './gallery.json';
import { current, findBenchmark, methodFrom } from '../SampleScorecard/results';
import { Measurements } from './Measurements';
import styles from './styles.module.css';
import { Movie, Stills } from './Media';

const views = { side: 'Side by side', wipe: 'Wipe', overlay: 'Opacity', difference: 'Difference', video: 'Video' };
const movies = new Set(gallery.filter(entry => entry.video).map(entry => entry.id));
const scorecard = '/docs/platforms/platforms-roku-sample-scorecard';

export default function Explorer() {
  const history = useHistory();
  const { search, pathname } = useLocation();
  const params = new URLSearchParams(search);
  const [query, setQuery] = useState('');
  const [films, setFilms] = useState(false);
  const [failed, setFailed] = useState<string>();
  const player = useRef<HTMLVideoElement>(null);
  const method = methodFrom(params);
  const head = params.get('head');
  const build = findBenchmark(head) ?? current;
  const { samples: rows, controls } = build;
  const matches = rows.filter(
    ({ id }) => (!films || movies.has(id)) && id.toLowerCase().includes(query.toLowerCase().trim())
  );
  const selected = params.get('sample');
  const row = rows.find(r => r.id === selected) ?? rows[0];
  const resolution =
    row.cases.find(c => c.resolution === params.get('resolution'))?.resolution ?? row.cases[0].resolution;
  const captures = gallery.filter(entry => entry.id === row.id && entry.resolution === resolution);
  const entry = captures.find(c => c.head === (head || current.head));
  const view = Object.keys(views).find(key => key === params.get('view')) ?? 'side';
  const video = view === 'video';
  const keys = ['Start', ...row.keys];
  const step = keys[Number(params.get('step'))] ? Number(params.get('step')) : 0;
  const proof = controls.find(control => control.id === row.id) ?? row;
  const item = proof.cases.find(c => c.resolution === resolution)!;
  const regions = item.images.hosanna.frames[step] ?? item.images.engine.frames[step];
  const requested = Number(params.get('region'));
  const number = regions?.[requested - 1] ? requested : 1;
  const outline = params.has('region') && params.get('outline') !== 'off';
  const matched = entry?.head === proof.head && entry.sha === proof.sha;
  const rect = matched && outline ? regions?.[number - 1]?.rect : undefined;
  const asset = video ? entry?.video : entry?.stills;
  const unavailable = asset && asset === failed;
  const canStep = !!entry && !unavailable && (!video || !!entry.at);
  const onError = () => setFailed(asset);
  const [left, right] = ['01', '02', '10', '12', '20', '21'].find(pair => pair === params.get('pair')) ?? '01';
  const amount = Math.min(100, Math.max(0, Number(params.get('amount') ?? 50) || 0));

  function change(patch: Record<string, string | number>) {
    const next = new URLSearchParams(search);
    for (const [name, value] of Object.entries(patch)) {
      if (value === '') next.delete(name);
      else next.set(name, String(value));
    }
    history.replace({ pathname, search: next.toString() });
  }

  function select(id: string) {
    if (!id) return;
    change({ sample: id, step: 0, resolution: '', head: build.head, region: '', outline: '' });
  }

  function go(i: number) {
    if (!canStep || !keys[i]) return;
    if (player.current && entry.at && player.current.readyState >= 1) {
      player.current.pause();
      player.current.currentTime = entry.at[i];
    }
    change({ step: i });
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('input,select,video,textarea,[contenteditable=true]')) return;
      if (canStep && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        go(step + (e.key === 'ArrowLeft' ? -1 : 1));
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  const permalink = new URLSearchParams({ sample: row.id, resolution, view, step: String(step), metric: method });
  if (regions && params.has('region')) {
    permalink.set('region', String(number));
    if (!outline) permalink.set('outline', 'off');
  }
  permalink.set('head', entry?.head ?? head ?? build.head);
  if (view !== 'side' && !video) permalink.set('pair', left + right);
  if (view === 'wipe' || view === 'overlay') permalink.set('amount', String(amount));
  const original = entry?.variant === 'original';

  return (
    <main className={styles.explorer} data-sample-explorer=''>
      {selected && row.id !== selected && <p role='status'>Unknown sample. Showing {row.id}.</p>}
      <div className={styles.line}>
        <div>
          <div className={styles.eyebrow}>
            Roku comparisons · {rows.length} samples · {movies.size} with video
          </div>
          <h1>{row.id}</h1>
          <div className={styles.links}>
            <Link to={scorecard + '?metric=' + method + '&head=' + build.head + '#' + row.id}>Sample scorecard</Link>
            <a href={pathname + '?' + permalink}>Link to this view</a>
          </div>
        </div>
        <div className={styles.filters}>
          <label>
            Search samples
            <input
              type='search'
              value={query}
              placeholder='Name, then Enter'
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') select(matches[0]?.id);
              }}
            />
          </label>
          <label>
            Sample{' '}
            <span role='status'>
              ({matches.length} of {rows.length})
            </span>
            <select
              value={matches.includes(row) ? row.id : ''}
              disabled={!matches.length}
              onChange={e => select(e.target.value)}
            >
              <option disabled value=''>
                {matches.length ? 'Choose a sample' : 'No matches'}
              </option>
              {matches.map(r => (
                <option key={r.id}>{r.id}</option>
              ))}
            </select>
          </label>
          <label className={styles.check}>
            <input type='checkbox' checked={films} onChange={e => setFilms(e.target.checked)} /> Videos only
          </label>
        </div>
      </div>
      <div className={styles.line}>
        <div className={styles.controls} role='group' aria-label='Comparison view'>
          {Object.entries(views).map(([key, label]) => (
            <button key={key} aria-pressed={key === view} onClick={() => change({ view: key })}>
              {label}
            </button>
          ))}
        </div>
        <div className={styles.controls}>
          {row.cases.length > 1 && (
            <select
              aria-label='Resolution'
              value={resolution}
              onChange={e => change({ resolution: e.target.value, head: build.head })}
            >
              {row.cases.map(c => (
                <option key={c.resolution} value={c.resolution}>
                  {c.resolution.toUpperCase()}
                </option>
              ))}
            </select>
          )}
          {entry && <strong>{original ? 'Original ZIP' : 'Offline control'}</strong>}
          {resolution === 'hd' ? '1280 × 720' : '1920 × 1080'}
          {captures.length > 1 && (
            <select
              aria-label='Hosanna build'
              value={entry?.head ?? ''}
              onChange={e => change({ head: e.target.value })}
            >
              {!entry && (
                <option disabled value=''>
                  No matching build
                </option>
              )}
              {captures.map(c => (
                <option key={c.head} value={c.head}>
                  {findBenchmark(c.head)?.date ?? 'Other replay'} · {c.head.slice(0, 10)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <div className={styles.sequence} role='group' aria-label='Remote checkpoints'>
        <button aria-label='Previous checkpoint' disabled={!canStep || step === 0} onClick={() => go(step - 1)}>
          ←
        </button>
        {keys.map((label, i) => (
          <button
            key={i}
            aria-current={canStep && i === step ? 'step' : undefined}
            disabled={!canStep}
            onClick={() => go(i)}
          >
            {i > 0 && <small>{i}</small>}
            {label}
          </button>
        ))}
        <button
          aria-label='Next checkpoint'
          disabled={!canStep || step === keys.length - 1}
          onClick={() => go(step + 1)}
        >
          →
        </button>
      </div>
      {!entry ? (
        <p role='status'>
          No verified recording for this sample, resolution and build.
          {captures.length > 0 && (
            <button onClick={() => change({ head: captures[0].head })}>Show available build</button>
          )}
        </p>
      ) : unavailable ? (
        <p role='alert'>
          {video ? 'This video could not load.' : 'These stills could not load.'}{' '}
          <button onClick={() => setFailed(undefined)}>Retry</button>{' '}
          <a href={asset}>Open {video ? 'the MP4' : 'the stills'} on GitHub</a>
        </p>
      ) : video ? (
        entry.video ? (
          <Movie
            key={entry.video}
            entry={entry}
            step={step}
            player={player}
            onError={onError}
            onStep={next => change({ step: next })}
          />
        ) : (
          <p role='status'>
            No verified HDMI recording for this capture.{' '}
            <button onClick={() => change({ view: 'side' })}>Show stills</button>
          </p>
        )
      ) : (
        <Stills key={entry.stills} {...{ entry, step, view, left, right, amount, change, onError, rect }} />
      )}
      <Measurements {...{ row: proof, item, method, matched, step, number, outline, video, change }} />
      <aside className={styles.notes}>
        {entry && (
          <div>
            <h2>
              {matched ? 'Scorecard build' : 'Separate replay'} · {entry.head.slice(0, 10)}
            </h2>
            {!original && <p>All three targets used local replacements for external URLs.</p>}
            <p>
              {video
                ? entry.alignment
                : 'Use ← and → to step through stills. A wait sends no input. Stills cannot establish motion timing.'}{' '}
              {entry.note}
            </p>
          </div>
        )}
        <div>
          <h2>
            {proof === row ? 'Scored original' : 'Offline control'} · {build.date} · {build.head.slice(0, 10)}
          </h2>
          <p>{row.note}</p>
        </div>
      </aside>
      <details className={styles.details}>
        <summary>Capture details and source</summary>
        <p>
          {matched ? build.date + ', 2027 UTC · ' : ''}Roku Ultra 4850X · OS 16.0.4 · 1080p display. Both previews ran
          in Microsoft Edge. The reference used brs-engine 2.7.4 and brs-scenegraph 0.7.4.
        </p>
        {entry && (
          <div>
            Hosanna build <code>{entry.head}</code>
          </div>
        )}
        {entry && !original && (
          <div>
            Control ZIP SHA-256 <code>{entry.sha}</code>
          </div>
        )}
        <div>
          Original ZIP SHA-256 <code>{row.sha}</code>
        </div>
        <a href={'https://github.com/rokudev/samples/tree/' + measurements.revision + '/' + encodeURI(row.path)}>
          Roku sample source
        </a>{' '}
        · © 2020 Roku, Inc. ·{' '}
        <a href={'https://github.com/rokudev/samples/blob/' + measurements.revision + '/LICENSE'}>MIT license</a> ·{' '}
        <a href='https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158'>
          brs-engine source
        </a>
      </details>
    </main>
  );
}
