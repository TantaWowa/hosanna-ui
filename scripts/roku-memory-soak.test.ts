import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOAK_THRESHOLDS,
  aggregateThreadGcMeasurements,
  classifyThreadRole,
  evaluateSoakAssertions,
  parseBscsOutput,
  parseChanperfTelnet,
  parseChanperfXml,
  parseDeviceInfoXml,
  parseGcOutput,
  parseLoadedTexturesOutput,
  parseR2d2BitmapsOutput,
  parseSgNodesOutput,
  parseThreadsOutput,
  summarizeSnapshots,
} from './roku-memory-telemetry.mjs';
import { DEFAULT_SCENARIO, loadScenario, parseSoakArgs } from './roku-memory-soak.mjs';

describe('roku-memory-telemetry parsers', () => {
  it('parses device info and chanperf XML/telnet output', () => {
    const dev = parseDeviceInfoXml(`
      <device-info>
        <model-name>Roku Ultra</model-name>
        <friendly-device-name>Test Ultra</friendly-device-name>
        <serial-number>TESTSERIAL001</serial-number>
        <software-version>16.0.0</software-version>
        <memory-level>high</memory-level>
        <uptime>420</uptime>
        <developer-enabled>true</developer-enabled>
      </device-info>
    `);
    expect(dev.modelName).toBe('Roku Ultra');
    expect(dev.uptimeSeconds).toBe(420);
    expect(dev.developerEnabled).toBe(true);

    const xmlPerf = parseChanperfXml(`
      <chanperf>
        <plugin>
          <id>dev</id>
          <cpu-percent><user>12.5</user><sys>3.5</sys></cpu-percent>
          <memory><res>104857600</res><anon>67108864</anon><file>37748736</file></memory>
        </plugin>
      </chanperf>
    `);
    expect(xmlPerf?.residentMiB).toBe(100);
    expect(xmlPerf?.cpuUserPercent).toBe(12.5);

    const telnetPerf = parseChanperfTelnet(
      'channel: mem=77516KiB{anon=54048,file=23216,shared=252,swap=0},%cpu=17{user=13,sys=4}'
    );
    expect(telnetPerf?.residentKiB).toBe(77516);
    expect(telnetPerf?.cpuTotalPercent).toBe(17);
  });

  it('parses sgnodes, loaded_textures, r2d2_bitmaps, threads, gc, and bscs', () => {
    const roots = parseSgNodesOutput('<Root_Nodes node-count="2">\n<Group id="a"/>\n<Group id="b"/>\n</Root_Nodes>');
    expect(roots.count).toBe(2);
    expect(roots.byType.Group).toBe(2);

    const tex = parseLoadedTexturesOutput(
      'Available texture memory: 50 MiB / 64 MiB\n0x1 320 x 180 (230400 bytes)\n0x2 640 x 360 (921600 bytes)\n'
    );
    expect(tex.count).toBe(2);
    expect(tex.usedBytes).toBe(14 * 1024 * 1024);

    const r2d2 = parseR2d2BitmapsOutput(
      'Available texture memory 126376960 used 113623040 max 240000000\n' +
      '0xabc001 320 180 4 230400 0 1 0 pkg:/assets/card.png\n' +
      '0xabc002 640 360 4 921600 0 1 0 https://cdn.example.invalid/hero.jpg\n'
    );
    expect(r2d2.count).toBe(2);
    expect(r2d2.channelBitmapCount).toBe(2);
    expect(r2d2.usedBytes).toBe(113623040);

    const os16Gc = parseGcOutput(
      'total number of current bscs: 34298\nnumber of root bscs: 12\nnumber of orphaned bscs: 0\n'
    );
    expect(os16Gc).toMatchObject({ count: 34298, root: 12, orphaned: 0 });

    const legacyGc = parseGcOutput('COUNT: 1204 ORPHANED: 17 ROOT: 1187');
    expect(legacyGc).toMatchObject({ count: 1204, orphaned: 17, root: 1187 });

    const threads = parseThreadsOutput('  0* pkg:/source/main.brs(10) hs_runMainLoop\n  1 pkg:/components/HosannaApp.brs(44) hs_app_tick\n  2 pkg:/components/HosannaTask.brs(18) hosannaTask_execute\n');
    expect(threads.map((t) => t.role)).toEqual(['main', 'render', 'task']);
    expect(classifyThreadRole('pkg:/source/AsyncManager.brs', '', '', 3)).toBe('task');

    const bscs = parseBscsOutput('roAssociativeArray: count=120\nroArray: count=40\nTotal # components: 160\n');
    expect(bscs.totalInstances).toBe(160);
    expect(bscs.byComponent.roAssociativeArray).toBe(120);
  });

  it('returns null measurements for unrecognized node/texture outputs and incomplete thread GC', () => {
    expect(parseSgNodesOutput('sgnodes roots\n>\n')).toMatchObject({ count: null, recognized: false });
    expect(parseLoadedTexturesOutput('loaded_textures\nUnknown command\n>\n')).toMatchObject({
      count: null,
      usedBytes: null,
      recognized: false,
    });
    expect(parseR2d2BitmapsOutput('r2d2_bitmaps\n>\n')).toMatchObject({
      count: null,
      usedBytes: null,
      recognized: false,
    });

    const partialGc = aggregateThreadGcMeasurements([
      { id: 0, role: 'main', orphaned: 0 },
      { id: 1, role: 'task', orphaned: null },
    ]);
    expect(partialGc.incomplete).toBe(true);
    expect(partialGc.totalOrphaned).toBeNull();
    expect(partialGc.taskOrphaned).toBeNull();

    const truncatedGc = aggregateThreadGcMeasurements(
      [{ id: 0, role: 'main', orphaned: 0 }],
      { expectedThreadCount: 2 }
    );
    expect(truncatedGc.incomplete).toBe(true);
    expect(truncatedGc.totalOrphaned).toBeNull();
  });
});

describe('evaluateSoakAssertions', () => {
  function makeSnapshot({ ramKiB, orphaned, sgRoots, sgAll, texCount, texBytes }) {
    return {
      ram: { residentKiB: ramKiB },
      gc: { totalOrphaned: orphaned, renderOrphaned: orphaned, taskOrphaned: 0 },
      sgNodesRoots: { count: sgRoots },
      sgNodesAll: { count: sgAll },
      loadedTextures: { count: texCount, usedBytes: texBytes },
      bscs: { totals: { roAssociativeArray: 500 } },
    };
  }

  it('passes when ORPHANED === 0 and node and texture trends stay flat after warmup', () => {
    const postWarmup = makeSnapshot({
      ramKiB: 90_000,
      orphaned: 0,
      sgRoots: 2,
      sgAll: 420,
      texCount: 48,
      texBytes: 30 * 1024 * 1024,
    });
    const iter1 = makeSnapshot({
      ramKiB: 90_512,
      orphaned: 0,
      sgRoots: 2,
      sgAll: 424,
      texCount: 49,
      texBytes: 30.5 * 1024 * 1024,
    });
    const iter2 = makeSnapshot({
      ramKiB: 90_256,
      orphaned: 0,
      sgRoots: 2,
      sgAll: 420,
      texCount: 48,
      texBytes: 30 * 1024 * 1024,
    });

    const summary = summarizeSnapshots(postWarmup, [iter1, iter2]);
    const verdict = evaluateSoakAssertions(summary, DEFAULT_SOAK_THRESHOLDS);

    expect(verdict.passed).toBe(true);
    expect(verdict.failures).toEqual([]);
  });

  it('fails when ORPHANED > 0 in any snapshot', () => {
    const postWarmup = makeSnapshot({
      ramKiB: 90_000,
      orphaned: 0,
      sgRoots: 2,
      sgAll: 400,
      texCount: 40,
      texBytes: 20 * 1024 * 1024,
    });
    const iter1 = makeSnapshot({
      ramKiB: 90_000,
      orphaned: 4,
      sgRoots: 2,
      sgAll: 400,
      texCount: 40,
      texBytes: 20 * 1024 * 1024,
    });

    const summary = summarizeSnapshots(postWarmup, [iter1]);
    const verdict = evaluateSoakAssertions(summary);

    expect(verdict.passed).toBe(false);
    expect(verdict.failures.some((f) => f.startsWith('gc.orphaned:'))).toBe(true);
  });

  it('fails when sgnodes roots/all or loaded_textures grow beyond thresholds', () => {
    const postWarmup = makeSnapshot({
      ramKiB: 90_000,
      orphaned: 0,
      sgRoots: 2,
      sgAll: 400,
      texCount: 40,
      texBytes: 20 * 1024 * 1024,
    });
    const iter1 = makeSnapshot({
      ramKiB: 98_000,
      orphaned: 0,
      sgRoots: 5,
      sgAll: 460,
      texCount: 55,
      texBytes: 28 * 1024 * 1024,
    });

    const summary = summarizeSnapshots(postWarmup, [iter1]);
    const verdict = evaluateSoakAssertions(summary, { maxRamDeltaMiB: 4 });

    expect(verdict.passed).toBe(false);
    expect(verdict.failures.some((f) => f.startsWith('sgnodes.roots.delta:'))).toBe(true);
    expect(verdict.failures.some((f) => f.startsWith('sgnodes.all.delta:'))).toBe(true);
    expect(verdict.failures.some((f) => f.startsWith('loaded_textures.count.delta:'))).toBe(true);
    expect(verdict.failures.some((f) => f.startsWith('loaded_textures.bytes.delta:'))).toBe(true);
    expect(verdict.failures.some((f) => f.startsWith('ram.delta_mib:'))).toBe(true);
  });

  it('fails cleanly when GC telemetry is missing in post-warmup or final snapshot', () => {
    const missingAll = makeSnapshot({
      ramKiB: 90_000,
      orphaned: null,
      sgRoots: 2,
      sgAll: 400,
      texCount: 40,
      texBytes: 20 * 1024 * 1024,
    });
    expect(evaluateSoakAssertions(summarizeSnapshots(missingAll, [])).passed).toBe(false);

    const validPost = makeSnapshot({
      ramKiB: 90_000,
      orphaned: 0,
      sgRoots: 2,
      sgAll: 400,
      texCount: 40,
      texBytes: 20 * 1024 * 1024,
    });
    const verdict = evaluateSoakAssertions(summarizeSnapshots(validPost, [missingAll]));
    expect(verdict.passed).toBe(false);
    expect(verdict.failures.some((f) => f.includes('gc.orphaned'))).toBe(true);

    const missingPostVerdict = evaluateSoakAssertions(summarizeSnapshots(missingAll, [validPost]));
    expect(missingPostVerdict.passed).toBe(false);
    expect(missingPostVerdict.failures.some((f) => f.includes('gc.orphaned'))).toBe(true);

    const missingMiddleVerdict = evaluateSoakAssertions(
      summarizeSnapshots(validPost, [missingAll, validPost])
    );
    expect(missingMiddleVerdict.passed).toBe(false);
    expect(missingMiddleVerdict.failures.some((f) => f.includes('gc.orphaned'))).toBe(true);
  });
});

describe('roku-memory-soak CLI options and scenario loading', () => {
  it('parses CLI flags and threshold overrides', () => {
    const opts = parseSoakArgs(
      [
        '--host', '192.0.2.10',
        '--password', 'devpass',
        '--warmup-cycles', '2',
        '--iterations', '5',
        '--max-orphaned', '0',
        '--max-sg-roots-delta', '1',
        '--max-sg-all-delta', '15',
        '--max-texture-count-delta', '3',
        '--max-texture-bytes-delta-mib', '1.5',
        '--max-ram-delta-mib', '8',
        '--no-assert',
      ],
      {}
    );

    expect(opts.host).toBe('192.0.2.10');
    expect(opts.warmupCycles).toBe(2);
    expect(opts.iterations).toBe(5);
    expect(opts.assertGate).toBe(false);
    expect(opts.thresholds).toEqual({
      maxOrphaned: 0,
      maxSgNodesRootsDelta: 1,
      maxSgNodesAllDelta: 15,
      maxTextureCountDelta: 3,
      maxTextureBytesDeltaMiB: 1.5,
      maxRamDeltaMiB: 8,
    });
  });

  it('loads default scenario and custom JSON scenarios', () => {
    expect(loadScenario('')).toBe(DEFAULT_SCENARIO);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-soak-scenario-'));
    const scenarioFile = path.join(tmpDir, 'custom.json');
    try {
      fs.writeFileSync(
        scenarioFile,
        JSON.stringify({
          name: 'client1-browse-soak',
          launchWaitSeconds: 10,
          startupSteps: [{ key: 'Select', waitMs: 500 }],
          cycleSteps: [{ key: 'Down', repeat: 2, waitMs: 300 }, { key: 'Back', waitMs: 600 }],
        })
      );
      const loaded = loadScenario(scenarioFile);
      expect(loaded.name).toBe('client1-browse-soak');
      expect(loaded.launchWaitSeconds).toBe(10);
      expect(loaded.startupSteps).toHaveLength(1);
      expect(loaded.cycleSteps).toHaveLength(2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
