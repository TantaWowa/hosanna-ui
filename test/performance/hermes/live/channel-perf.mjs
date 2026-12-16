import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export function channelPerf(xml) {
  const number = tag => {
    const value = xml.match(new RegExp('<' + tag + '>([0-9.]+)</' + tag + '>'))?.[1];
    if (!value || !Number.isFinite(Number(value)) || (tag === 'clk-tck' && Number(value) === 0)) {
      throw new Error('Missing or invalid channel metric ' + tag);
    }
    return Number(value);
  };
  if (!xml.includes('<id>dev</id>') || !xml.includes('<status>OK</status>')) throw new Error('Expected developer channel metrics');
  return Object.fromEntries(['timestamp', 'utime', 'stime', 'starttime', 'clk-tck', 'used', 'anon', 'file', 'shared'].map(k => [k, number(k)]));
}

export function makeSampler(screen, ecp, out) {
  const samples = [];
  return async function sample(label) {
    const metrics = channelPerf(await ecp('query/chanperf', 'GET'));
    samples.push({label, ...metrics});
    await writeFile(path.join(out, 'chanperf.json'), JSON.stringify({screen, samples}, undefined, 2));
  };
}
