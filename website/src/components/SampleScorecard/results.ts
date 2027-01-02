import measurements from './measurements.json';
import observations from './observations.json';
import baseline from './baseline.json';
import history from './baseline-observations.json';
import gallery from '../SampleExplorer/gallery.json';

export const methods = { strict: 'Strict', calibrated: 'Calibrated', perceptual: 'Perceptual' };
export const simulators = { hosanna: 'Hosanna', engine: 'brs-engine' };
export const categories = { pixels: 'Image', visual: 'Visual', behavior: 'Behavior', combined: 'Combined' };
export const statuses = { pass: 'Pass', mismatch: 'Mismatch', unsupported: 'Unsupported', unmeasured: 'Unmeasured' };
export const keys = <T extends object>(object: T) => Object.keys(object) as (keyof T)[];
export type Method = keyof typeof methods;
export type Target = keyof typeof simulators;
export type Category = keyof typeof categories;
export type Status = keyof typeof statuses;
export type Region = {
  rect: number[];
  changed: number;
  calibrated?: { changed: number; tile: number };
  perceptual?: { mean: number; worst: number; window: number[] };
};
type Image = Record<Method, string> & {
  frames: Region[][];
  unmatched?: boolean;
  launchTiming?: { basis: string; status: string };
};
type Row = (typeof measurements.rows)[number];
type Input = Omit<Row, 'cases'> & {
  cases: (Omit<Row['cases'][number], 'images'> & { images: Record<Target, Image> })[];
};
export type Sample = Input & { head: string };
type Notes = { samples: Record<string, { note: string; checkpoint: number }>; sheets?: string[] };

function benchmark(data: { head: string; rows: Input[]; controls: Input[] }, notes: Notes, date: string) {
  const { head } = data;
  return {
    date,
    head,
    samples: data.rows.map((row, index) => ({
      ...row,
      ...notes.samples[row.id],
      index,
      head,
      sheet: notes.sheets?.[Math.floor(index / 8)],
    })),
    controls: data.controls.map(row => ({ ...row, head })),
  };
}

export const current = benchmark(measurements, observations, 'January 2');
export const previous = benchmark(baseline, history, 'January 1');
export const benchmarks = [current, previous];
export type Benchmark = typeof current;
export type Original = Benchmark['samples'][number];

export function findBenchmark(head: string | null) {
  return benchmarks.find(build => build.head === head);
}

export function methodFrom(params: URLSearchParams): Method {
  return keys(methods).find(key => key === params.get('metric')) ?? 'strict';
}

export function scores(row: Sample, method: Method) {
  return row[method === 'strict' ? 'scores' : method];
}

export function recording(row: Sample, resolution: string) {
  return gallery.find(
    entry => entry.id === row.id && entry.resolution === resolution && entry.sha === row.sha && entry.head === row.head
  );
}

export function evidenceLink(row: Sample, resolution: string, step: number, method: Method, view = 'side') {
  const params = new URLSearchParams({ sample: row.id, resolution, step: String(step), metric: method, view });
  params.set('head', row.head);
  return '/roku-comparisons?' + params;
}
