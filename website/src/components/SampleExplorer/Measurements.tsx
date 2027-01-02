import Link from '@docusaurus/Link';
import {
  keys,
  methods,
  scores,
  simulators,
  statuses,
  categories,
  recording,
  evidenceLink,
} from '../SampleScorecard/results';
import type { Method, Region, Sample, Status } from '../SampleScorecard/results';
import { firstDifference, formatReading, regionStatus } from '../SampleScorecard/outcomes.mjs';
import measurements from '../SampleScorecard/measurements.json';
import colors from '../SampleScorecard/styles.module.css';
import styles from './styles.module.css';

const percentage = (count: number, total: number) =>
  formatReading((count * 100) / total, measurements.tolerances.maxChangedFractionPerRegion * 100, 2) + '%';

function Reading({ region, method }: { region?: Region; method: Method }) {
  if (!region) return <span>Unmeasured</span>;
  const { rect, changed, calibrated, perceptual } = region;
  const total = rect[2] * rect[3];
  if (method === 'perceptual')
    return perceptual ? (
      <>
        <strong>{formatReading(perceptual.mean, measurements.perceptual.minMean, 4)} mean</strong>
        <span>
          {formatReading(perceptual.worst, measurements.perceptual.minWindow, 4)} lowest · at ({perceptual.window[0]},{' '}
          {perceptual.window[1]})
        </span>
      </>
    ) : (
      <span>Unmeasured</span>
    );
  if (method === 'calibrated')
    return calibrated ? (
      <>
        <strong>{percentage(calibrated.changed, total)} residual</strong>
        <span>
          {calibrated.changed} of {total} pixels · worst tile{' '}
          {formatReading(calibrated.tile, measurements.calibration.maxTileMean, 2)}
        </span>
      </>
    ) : (
      <span>Unmeasured</span>
    );
  return (
    <>
      <strong>{percentage(changed, total)} changed</strong>
      <span>
        {changed} of {total} pixels
      </span>
    </>
  );
}

export function Measurements({
  row,
  item,
  method,
  matched,
  step,
  number,
  outline,
  video,
  change,
}: {
  row: Sample;
  item: Sample['cases'][number];
  method: Method;
  matched: boolean;
  step: number;
  number: number;
  outline: boolean;
  video: boolean;
  change: (patch: Record<string, string | number>) => void;
}) {
  const { images, resolution } = item;
  const regions = images.hosanna.frames[step] ?? images.engine.frames[step];
  const index = number - 1;
  const rect = regions?.[index]?.rect;
  const entry = recording(row, resolution);
  const control = row.mode === 'external';
  const title = control ? 'Offline control · excluded from totals' : 'Original ZIP';
  const limits = {
    strict: 'At most 2% changed per region · RGB difference over 24',
    calibrated: !measurements.calibration.validated[resolution as 'hd' | 'fhd']
      ? 'HD calibration failed validation · no calibrated image score'
      : 'At most 2% changed per region · maximum tile error 2',
    perceptual: 'Mean ≥ 0.985 · lowest window ≥ 0.75 · higher is closer',
  };
  return (
    <section className={styles.measurements} aria-label='Roku measurements'>
      <div className={styles.legend}>
        <h2>
          {title} · {measurements.head.slice(0, 10)}
        </h2>
        <div className={styles.controls} role='group' aria-label='Image test'>
          {keys(methods).map(key => (
            <button key={key} aria-pressed={method === key} onClick={() => change({ metric: key })}>
              {methods[key]}
            </button>
          ))}
        </div>
      </div>
      {!matched && (
        <p className={styles.warning}>
          These measurements apply only to the scorecard build.{' '}
          {entry && <Link to={evidenceLink(row, resolution, step, method)}>Open the scored recording</Link>}
        </p>
      )}
      <div className={styles.readings}>
        <div>
          <h3>
            {resolution.toUpperCase()} · Checkpoint {step} · {step ? row.keys[step - 1] : 'Start'}
          </h3>
          {rect ? (
            <>
              <div className={styles.controls}>
                <label>
                  Region
                  <select value={index} onChange={e => change({ region: Number(e.target.value) + 1, outline: '' })}>
                    {regions.map(({ rect: [x, y, w, h] }, i) => (
                      <option key={i} value={i}>
                        {i + 1} · {w} × {h} at ({x}, {y})
                      </option>
                    ))}
                  </select>
                </label>
                {matched && !video && (
                  <button
                    aria-pressed={outline}
                    onClick={() => change({ region: number, outline: outline ? 'off' : '' })}
                  >
                    Outline
                  </button>
                )}
              </div>
              <small>{limits[method]}</small>
            </>
          ) : (
            <p>
              {images.hosanna.unmatched || images.engine.unmatched
                ? 'Animation phases differ. Check motion separately.'
                : 'No matched foreground measurements.'}
            </p>
          )}
          {video && <p>Numbers refer to the still checkpoint. Video frames show motion.</p>}
        </div>
        {keys(simulators).map(target => {
          const result = scores(row, method)[target];
          const image = images[target];
          const region = image.frames[step]?.[index];
          const local = image[method] === 'unsupported' ? 'unsupported' : regionStatus(region, method, measurements);
          const first = firstDifference(image.frames, method, measurements);
          return (
            <div key={target}>
              <h3>{simulators[target]} vs Roku</h3>
              {rect && (
                <div className={styles.reading}>
                  <b className={colors[local]}>
                    Region {number} · {statuses[local]}
                  </b>
                  {(local === 'pass' || local === 'mismatch') && <Reading region={region} method={method} />}
                </div>
              )}
              <div className={styles.overall}>Whole sample</div>
              <dl aria-label={simulators[target] + ' across all resolutions and checkpoints'}>
                {keys(categories).map(category => {
                  const status = result[category] as Status;
                  return (
                    <div key={category}>
                      <dt>{categories[category]}</dt>
                      <dd className={colors[status]}>{statuses[status]}</dd>
                    </div>
                  );
                })}
              </dl>
              {first && (
                <div className={styles.jump}>
                  {matched ? (
                    <button
                      onClick={() =>
                        change({ step: first.step, region: first.region, outline: '', ...(video && { view: 'side' }) })
                      }
                    >
                      First miss · checkpoint {first.step}, region {first.region}
                    </button>
                  ) : (
                    <small>
                      First miss · checkpoint {first.step}, region {first.region}
                    </small>
                  )}
                </div>
              )}
              {image.launchTiming && (
                <small>
                  Launch timing · {image.launchTiming.basis} · {image.launchTiming.status}
                </small>
              )}
            </div>
          );
        })}
      </div>
      <small>Verdicts cover all checkpoints and requested resolutions. Counts come from the original stills.</small>
    </section>
  );
}
