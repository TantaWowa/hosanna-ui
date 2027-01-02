import { useEffect, useState } from 'react';
import type gallery from './gallery.json';
import styles from './styles.module.css';

type Capture = (typeof gallery)[number];
// Each composite has 30 frames per second. The HDMI and browser sources have lower frame rates.
const fps = 30;
const targets = ['Roku Ultra', 'Hosanna', 'brs-engine'];

export function Stills({
  entry,
  step,
  view,
  left,
  right,
  amount,
  change,
  onError,
  rect,
}: {
  onError: () => void;
  entry: Capture;
  rect?: number[];
  step: number;
  view: string;
  left: string;
  right: string;
  amount: number;
  change: (patch: Record<string, string | number>) => void;
}) {
  const [loading, setLoading] = useState(true);
  const width = entry.resolution === 'hd' ? 1280 : 1920;
  const height = (width * 9) / 16;
  const outline = rect && (
    <span
      className={styles.outline}
      aria-hidden='true'
      style={{
        left: (rect[0] * 100) / width + '%',
        top: (rect[1] * 100) / height + '%',
        width: (rect[2] * 100) / width + '%',
        height: (rect[3] * 100) / height + '%',
      }}
    />
  );
  function tile(column: number) {
    return (
      <img
        src={entry.stills}
        alt={targets[column] + ' · ' + entry.id + ' · checkpoint ' + step}
        onLoad={() => setLoading(false)}
        onError={onError}
        draggable={false}
        style={{ top: -100 * step + '%', left: -100 * column + '%' }}
      />
    );
  }

  if (view === 'side') {
    const versions = ['OS 16.0.4', entry.head.slice(0, 10), '2.7.4'];
    return (
      <div className={styles.triplet}>
        {targets.map((name, i) => (
          <figure key={name}>
            <figcaption>
              <strong>{name}</strong>
              <small>{versions[i]}</small>
            </figcaption>
            <a href={entry.stills} aria-busy={loading} className={styles.frame}>
              {tile(i)}
              {outline}
            </a>
          </figure>
        ))}
      </div>
    );
  }

  function target(side: string) {
    const first = side === 'Left';
    return (
      <label>
        {side}
        <select
          aria-label={side + ' target'}
          value={first ? left : right}
          onChange={e => {
            const pair = first ? e.target.value + right : left + e.target.value;
            change({ pair: pair[0] === pair[1] ? right + left : pair });
          }}
        >
          {targets.map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function adjust(e: React.PointerEvent<HTMLDivElement>) {
    if (view === 'difference') return;
    const rect = e.currentTarget.getBoundingClientRect();
    change({ amount: Math.min(100, Math.max(0, Math.round((100 * (e.clientX - rect.left)) / rect.width))) });
  }

  return (
    <div className={styles.compare}>
      <div className={styles.pair}>
        {target('Left')}
        {view === 'difference' ? (
          <span>Black means equal displayed pixels</span>
        ) : (
          <label>
            {view === 'wipe' ? 'Divider' : 'Right opacity'} {amount}%
            <input type='range' min={0} max={100} value={amount} onChange={e => change({ amount: e.target.value })} />
          </label>
        )}
        {target('Right')}
      </div>
      <div
        className={styles.frame}
        data-mode={view}
        aria-busy={loading}
        onPointerDown={e => {
          e.currentTarget.setPointerCapture(e.pointerId);
          adjust(e);
        }}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) adjust(e);
        }}
      >
        {tile(Number(left))}
        <div
          className={styles.layer}
          style={
            view === 'difference'
              ? { mixBlendMode: 'difference' }
              : view === 'wipe'
                ? { clipPath: 'inset(0 0 0 ' + amount + '%)' }
                : { opacity: amount / 100 }
          }
        >
          {tile(Number(right))}
        </div>
        {outline}
        {view === 'wipe' && <span className={styles.divider} style={{ left: amount + '%' }} />}
      </div>
    </div>
  );
}

export function Movie({
  entry,
  step,
  player,
  onStep,
  onError,
}: {
  onError: () => void;
  entry: Capture;
  step: number;
  player: React.RefObject<HTMLVideoElement | null>;
  onStep: (step: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const video = player.current;
    return () => {
      if (!video) return;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, []);

  function togglePlayback() {
    const video = player.current;
    if (!video) return;
    if (!video.paused) video.pause();
    else
      video.play().catch(error => {
        // Selecting another clip can cancel a pending play request.
        if (error.name !== 'AbortError') onError();
      });
  }

  function move(frames: number) {
    const video = player.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.pause();
    video.currentTime = Math.max(
      0,
      Math.min(video.duration, (Math.floor(video.currentTime * fps + 0.001) + frames) / fps)
    );
  }

  function update(video: HTMLVideoElement) {
    setTime(video.currentTime);
    const index = entry.at?.filter(t => t <= video.currentTime + 0.001).length;
    if (index && index - 1 !== step) onStep(index - 1);
  }

  return (
    <figure className={styles.movie}>
      {'frameClock' in entry && entry.frameClock === 'edge-frame-swap' ? (
        <p>
          Edge uses compositor timestamps sampled every 40 ms. Roku HDMI samples about every 67 ms and can repeat
          frames. Use the stills to compare color.
        </p>
      ) : (
        <p>
          <strong>Timing limit.</strong> Playwright’s 25 fps recordings can stretch short moves. Compare geometry,
          sequence and direction. These clips cannot establish precise duration or latency.
        </p>
      )}
      <video
        ref={player}
        controls
        playsInline
        preload='metadata'
        aria-label={entry.id + ' recorded on Roku and in both previews'}
        src={entry.video}
        onError={onError}
        onLoadedMetadata={e => {
          setReady(true);
          if (entry.at) e.currentTarget.currentTime = entry.at[step];
        }}
        onTimeUpdate={e => update(e.currentTarget)}
        onSeeked={e => update(e.currentTarget)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onRateChange={e => setSpeed(e.currentTarget.playbackRate)}
      />
      <div className={styles.controls}>
        <button onClick={togglePlayback}>{playing ? 'Pause' : 'Play'}</button>
        <button disabled={!ready} onClick={() => move(-1)}>
          Previous frame
        </button>
        <button disabled={!ready} onClick={() => move(1)}>
          Next frame
        </button>
        <select
          aria-label='Playback speed'
          value={speed}
          onChange={e => {
            if (player.current) player.current.playbackRate = Number(e.target.value);
          }}
        >
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map(n => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
        <span>{ready ? time.toFixed(3) + ' s' : 'Loading video…'}</span>
        <a href={entry.video}>Open MP4</a>
      </div>
      <figcaption>
        Roku HDMI at 15 fps · Edge at 25 fps · Composite at {fps} fps.
        {entry.at ? ' Choose a key or press ← or → to seek.' : ' No verified checkpoint times for this recording.'}
      </figcaption>
    </figure>
  );
}
