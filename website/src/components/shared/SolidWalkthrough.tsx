import {useRef, useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import styles from './SolidWalkthrough.module.css';

const scenes = {
  counter: [
    [0, 'Open Count'], [2.6, 'First OK'], [4.4, 'Second OK'], [6.4, 'Back'], [8.3, 'Reopen'],
  ],
  journey: [
    [0, 'Open A15'], [3.3, 'Search'], [6.4, 'Select S1'], [9.2, 'See result'], [12.7, 'Back to A15'],
  ],
} as const;

export default function SolidWalkthrough({clip, title}: {clip: keyof typeof scenes; title: string}) {
  const base = useBaseUrl('/video/solid/');
  const video = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);
  const steps = scenes[clip];

  function playFrom(start: number) {
    const player = video.current;
    if (player) {
      player.currentTime = start;
      void player.play();
    }
  }

  return (
    <figure className={styles.walkthrough}>
      <video ref={video} controls playsInline preload="none" aria-label={title}
        src={`${base}${clip}.mp4`} poster={`${base}${clip}.jpg`}
        onTimeUpdate={event => {
          const time = event.currentTarget.currentTime;
          setCurrent(steps.filter(([start]) => start <= time).length - 1);
        }}>
        <a href={`${base}${clip}.mp4`}>{title}</a>
      </video>
      <div className={styles.steps} role="group" aria-label="Play from a step">
        {steps.map(([start, label], index) => (
          <button key={start} type="button" onClick={() => playFrom(start)}
            aria-current={index === current ? 'step' : undefined}>
            <span>0:{String(Math.floor(start)).padStart(2, '0')}</span>
            {label}
          </button>
        ))}
      </div>
      <figcaption>
        Roku emulator in Edge · Silent with key prompts · <a href={`${base}artwork.txt`}>Artwork credits</a>
      </figcaption>
    </figure>
  );
}
