import {useState} from 'react';
import styles from './CompilerTimeline.module.css';

const runs = [
  {
    start: '17:45:42',
    duration: 302,
    shards: [
      {start: 72, end: 135, testStart: 101, testEnd: 130},
      {start: 2, end: 70, testStart: 34, testEnd: 66},
      {start: 3, end: 293, testStart: 126, testEnd: 287},
    ],
    gate: {start: 295, end: 301},
  },
  {
    start: '02:41:35',
    duration: 358,
    shards: [
      {start: 2, end: 79, testStart: 35, testEnd: 74},
      {start: 2, end: 83, testStart: 35, testEnd: 78},
      {start: 2, end: 350, testStart: 95, testEnd: 345},
    ],
    gate: {start: 352, end: 357},
  },
];

function interval(start: number, end: number) {
  return {left: `${100 * start / 360}%`, width: `${100 * (end - start) / 360}%`};
}

function elapsed(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export default function CompilerTimeline() {
  const [run, selectRun] = useState(runs[0]);

  return (
    <figure className={styles.chart} aria-label="Compiler regression jobs on December 26, 2026">
      <div className={styles.selector} role="group" aria-label="Workflow start time">
        {runs.map(item => (
          <button key={item.start} type="button" aria-pressed={item === run} onClick={() => selectRun(item)}>
            {item.start} UTC
          </button>
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div className={styles.heading}>
          <strong>{elapsed(run.duration)} elapsed</strong>
          <span>3,732 passed · 53 skipped</span>
        </div>
        <div className={styles.scale} aria-hidden="true">
          {[0, 2, 4, 6].map(minute => <span key={minute}>{minute} min</span>)}
        </div>
        {run.shards.map(({start, end, testStart, testEnd}, index) => (
          <div className={styles.row} key={index}>
            <div className={styles.label}>
              <b>Shard {index + 1}</b>
              <span>{elapsed(start)}–{elapsed(end)} · Tests {testEnd - testStart}s</span>
            </div>
            <div className={styles.track} aria-hidden="true">
              <span className={styles.job} style={interval(start, end)} />
              <span className={styles.test} style={interval(testStart, testEnd)} />
            </div>
          </div>
        ))}
        <div className={styles.row}>
          <div className={styles.label}>
            <b>Final check</b>
            <span>{elapsed(run.gate.start)}–{elapsed(run.gate.end)}</span>
          </div>
          <div className={styles.track} aria-hidden="true">
            <span className={styles.gate} style={interval(run.gate.start, run.gate.end)} />
          </div>
        </div>
      </div>
      <figcaption className={styles.key}>
        <span><i className={styles.job} />Whole job</span>
        <span><i className={styles.test} />Test step</span>
        <span><i className={styles.gate} />Final check</span>
      </figcaption>
    </figure>
  );
}
