// Prepare a private production performance host, never mutate the shared fixture or the SDK.
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { installFrameworkSource } from '../runner/performance-framework-source.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const [out, scenario] = process.argv.slice(2);
if (!['cv-vertical-longpress-floating', 'cv-horizontal-disabled-recycling'].includes(scenario)) {
  throw new Error('Supply a fresh destination and a supported performance scenario');
}
const template = path.resolve(import.meta.dirname, '../app');
await mkdir(out);
await cp(template, out, { recursive: true, filter: file =>
  !['dist', 'node_modules', 'src-generated', 'test-results', 'CollectionViewMixedListenersScenario.ts',
    'FocusPercentRecyclingListenerProbe.ts'].includes(path.basename(file)) });
await symlink(path.join(root, 'node_modules'), path.join(out, 'node_modules'), 'dir');
const src = await installFrameworkSource(out, path.join(root, 'src'), path.join(out, 'app-src'));
async function replace(file, before, after) {
  const input = await readFile(file, 'utf8');
  if (input.split(before).length !== 2) throw new Error('Missing or ambiguous fixture hook: ' + before);
  await writeFile(file, input.replace(before, () => after));
}
await replace(path.join(src, 'performance/PerformanceApp.ts'), '__HS_PERF_SCENARIO__', scenario);
const host = path.join(src, 'performance/scenarios/CollectionViewHorizontalScrollScenario.ts');
await replace(host, '__HS_PERF_RUN_TOKEN__', 'hermes-' + scenario);
const sample = await readFile(path.join(import.meta.dirname, 'sample.brs'), 'utf8');
await replace(host, '    this.observeMeasuredScroll(collectionView);', `
    if (this.completedRuns === 0) {
      const captureRoot = collectionView.renderer;
      const captureFocus = collectionView.focusedIndices;
      hs_native_roku(\`${sample}\`);
    }
    this.observeMeasuredScroll(collectionView);`);
await replace(host, '    this.completedRuns++;', `
    if (this.completedRuns === 0) {
      hs_native_roku(\`
        for each frame in m.captureFrames
          print "SPIKE_FRAME " + frame
        end for
        m.captureFrames = invalid
        print "SPIKE_CAPTURE_END"
      \`);
    }
    this.completedRuns++;`);
await replace(host, "hs_native_roku('print resultLine');", `
      hs_native_roku('print resultLine');
      hs_native_roku('GetGlobalAA().spikeIdle = {timer: CreateObject("roTimespan"), ticks: 0}');
`);
await replace(path.join(src, 'performance/HosannaApp.ts'), '  this.app.tick(16);', `
  this.app.tick(16);
  hs_native_roku(\`
    probe = GetGlobalAA().spikeIdle
    if probe <> invalid
      probe.ticks = probe.ticks + 1
      elapsed = probe.timer.TotalMilliseconds()
      if elapsed >= 3000
        monitor = CreateObject("roAppMemoryMonitor")
        print "SPIKE_IDLE " + formatJson({ticks: probe.ticks, elapsed: elapsed, available: monitor.GetChannelAvailableMemory(), limit: monitor.GetChannelMemoryLimit()})
        GetGlobalAA().spikeIdle = invalid
      end if
    end if
  \`);
`);
// Show the logical item on the reused node. All other cell and header settings are the fixture's.
const config = path.join(out, 'assets/meta/app.config.json');
const settings = JSON.parse(await readFile(config, 'utf8'));
settings.cells.performance.views.base.push({
  id: 'title', subType: 'Label', text: '${data.title}', width: 295, height: 100, translation: [18, 10], color: '#FFFFFF',
});
await writeFile(config, JSON.stringify(settings));
const run = args => execFileSync('npx', ['--no-install', 'hst', ...args], { cwd: out, stdio: 'inherit' });
run(['generate:all', '--rootFolder', './src']);
run(['build', 'roku', 'prod', 'device', '--shape-delivery', 'embedded', '--font-delivery', 'embedded',
  '--hsc-project', 'platforms/hsconfig-roku.prod.json', '--source-root', './platforms/roku/src', '--non-interactive']);
