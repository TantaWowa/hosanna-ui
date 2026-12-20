import {useState} from 'react';
import styles from './RuntimeCosts.module.css';

type Sample = {build: string; idle: number; navigation: number; memory: number};

export default function RuntimeCosts({samples}: {samples: Sample[]}) {
  const [phase, setPhase] = useState<'idle' | 'navigation'>('idle');
  // Both CPU phases use the same scale so the bars stay comparable when switching.
  const maxCpu = Math.max(...samples.flatMap(sample => [sample.idle, sample.navigation]));
  const maxMemory = Math.max(...samples.map(sample => sample.memory));

  return (
    <figure className={styles.chart} aria-label="Roku Ultra 4850X resource usage">
      <div className={styles.selector} role="group" aria-label="CPU sampling period">
        <strong>CPU usage</strong>
        <button type="button" aria-pressed={phase === 'idle'} onClick={() => setPhase('idle')}>Idle</button>
        <button type="button" aria-pressed={phase === 'navigation'} onClick={() => setPhase('navigation')}>Navigation</button>
      </div>
      <div className={styles.metrics} aria-live="polite">
        <section>
          <strong>{phase === 'idle' ? 'Idle' : 'Navigation'} CPU · one core</strong>
          {samples.map(sample => (
            <div key={sample.build}>
              <div className={styles.label}>{sample.build} <b>{sample[phase].toFixed(2)}%</b></div>
              <div className={styles.track}><div style={{width: `${100 * sample[phase] / maxCpu}%`}} /></div>
            </div>
          ))}
        </section>
        <section>
          <strong>Peak memory · whole run</strong>
          {samples.map(sample => (
            <div key={sample.build}>
              <div className={styles.label}>{sample.build} <b>{sample.memory.toFixed(1)} MiB</b></div>
              <div className={styles.track}><div style={{width: `${100 * sample.memory / maxMemory}%`}} /></div>
            </div>
          ))}
        </section>
      </div>
      <figcaption>One trace per build on a Roku Ultra 4850X. Both CPU views use the same scale.</figcaption>
    </figure>
  );
}
