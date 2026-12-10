import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { clearTimeout, setTimeout } from 'node:timers';
import { setTimeout as delay } from 'node:timers/promises';

export const DEFAULT_SOAK_THRESHOLDS = Object.freeze({
  maxOrphaned: 0,
  maxSgNodesRootsDelta: 0,
  maxSgNodesAllDelta: 25,
  maxTextureCountDelta: 5,
  maxTextureBytesDeltaMiB: 2,
  maxRamDeltaMiB: null,
});

function extractTag(xml, tagName) {
  const match = xml.match(new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`, 'i'));
  return match ? match[1].trim() : null;
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export function parseDeviceInfoXml(xml) {
  return {
    modelName: extractTag(xml, 'model-name'),
    friendlyDeviceName: extractTag(xml, 'friendly-device-name'),
    serialNumber: extractTag(xml, 'serial-number'),
    softwareVersion: extractTag(xml, 'software-version'),
    softwareBuild: extractTag(xml, 'software-build'),
    memoryLevel: extractTag(xml, 'memory-level'),
    powerMode: extractTag(xml, 'power-mode'),
    uptimeSeconds: toFiniteNumber(extractTag(xml, 'uptime')),
    developerEnabled: extractTag(xml, 'developer-enabled') === 'true',
  };
}

export function parseChanperfXml(xml) {
  const pluginBlocks = xml.match(/<plugin>[\s\S]*?<\/plugin>/gi) || [];
  const devBlock = pluginBlocks.find((block) => /<id>\s*dev\s*<\/id>/i.test(block)) || pluginBlocks[0] || '';
  if (!devBlock) {
    return null;
  }

  const cpuBlock = extractTag(devBlock, 'cpu-percent') || '';
  const memoryBlock = extractTag(devBlock, 'memory') || '';
  const residentBytes = toFiniteNumber(extractTag(memoryBlock, 'res'));
  const anonBytes = toFiniteNumber(extractTag(memoryBlock, 'anon'));
  const fileBytes = toFiniteNumber(extractTag(memoryBlock, 'file'));
  const sharedBytes = toFiniteNumber(extractTag(memoryBlock, 'shared'));
  const swapBytes = toFiniteNumber(extractTag(memoryBlock, 'swap'));
  const limitBytes = toFiniteNumber(extractTag(memoryBlock, 'limit'));

  return {
    pluginId: extractTag(devBlock, 'id') || 'dev',
    cpuUserPercent: toFiniteNumber(extractTag(cpuBlock, 'user')),
    cpuSysPercent: toFiniteNumber(extractTag(cpuBlock, 'sys')),
    residentBytes,
    residentKiB: residentBytes !== null ? Math.round(residentBytes / 1024) : null,
    residentMiB: residentBytes !== null ? Number((residentBytes / (1024 * 1024)).toFixed(2)) : null,
    anonBytes,
    fileBytes,
    sharedBytes,
    swapBytes,
    limitBytes,
  };
}

export function parseChanperfTelnet(text) {
  // Roku OS formats:
  // "channel: mem=77516KiB{anon=54048,file=23216,shared=252,swap=0},%cpu=17{user=13,sys=4}"
  // "channel: cpu=14.2%(user=10.1%,sys=4.1%), mem=131072KiB(anon=90000,file=30000,shared=11072)"
  const memMatch = text.match(
    /mem=(\d+)KiB(?:[({]anon=(\d+),file=(\d+),shared=(\d+)(?:,swap=(\d+))?[)}])?/i,
  );
  const cpuMatch = text.match(
    /%?cpu=([\d.]+)%?(?:[({]user=([\d.]+)%?,sys=([\d.]+)%?[)}])?/i,
  );
  if (!memMatch && !cpuMatch) {
    return null;
  }

  const residentKiB = memMatch ? Number(memMatch[1]) : null;
  const residentBytes = residentKiB !== null ? residentKiB * 1024 : null;
  return {
    residentKiB,
    residentBytes,
    residentMiB: residentKiB !== null ? Number((residentKiB / 1024).toFixed(2)) : null,
    anonBytes: memMatch?.[2] ? Number(memMatch[2]) * 1024 : null,
    fileBytes: memMatch?.[3] ? Number(memMatch[3]) * 1024 : null,
    sharedBytes: memMatch?.[4] ? Number(memMatch[4]) * 1024 : null,
    swapBytes: memMatch?.[5] ? Number(memMatch[5]) * 1024 : null,
    cpuTotalPercent: cpuMatch ? Number(cpuMatch[1]) : null,
    cpuUserPercent: cpuMatch?.[2] ? Number(cpuMatch[2]) : null,
    cpuSysPercent: cpuMatch?.[3] ? Number(cpuMatch[3]) : null,
    raw: text.trim(),
  };
}

export function parseSgNodesOutput(text) {
  const byType = {};
  const sample = [];
  let totalMatches = 0;
  let declaredCount = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === '>' || line.startsWith('sgnodes')) continue;

    const wrapperMatch = line.match(/^<(?:Root_Nodes|All_Nodes)\b[^>]*\bnode-count="(\d+)"/i);
    if (wrapperMatch) {
      declaredCount = Number(wrapperMatch[1]);
      continue;
    }
    if (/^<\/?(?:Root_Nodes|All_Nodes)\b/i.test(line)) {
      continue;
    }

    const tagMatch = line.match(/^<([A-Za-z0-9_.:-]+)(?:\s|>|\/>|$)/);
    if (tagMatch) {
      const nodeType = tagMatch[1];
      byType[nodeType] = (byType[nodeType] || 0) + 1;
      totalMatches += 1;
      if (sample.length < 25) {
        sample.push(line);
      }
    }
  }

  const countLineMatch = text.match(/Total\s+(?:nodes|roots)\s*:\s*(\d+)/i);
  const hasWrapperTag = /<\/?(?:Root_Nodes|All_Nodes)\b/i.test(text);
  const recognized = declaredCount !== null || countLineMatch !== null || totalMatches > 0 || hasWrapperTag;
  const count = !recognized
    ? null
    : (declaredCount !== null
        ? declaredCount
        : (countLineMatch ? Number(countLineMatch[1]) : totalMatches));

  return {
    count,
    recognized,
    byType,
    sample,
  };
}

function sizeToBytes(value, unit) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const normalized = (unit || 'B').toLowerCase();
  if (normalized === 'b' || normalized === 'bytes') return Math.round(num);
  if (normalized === 'k' || normalized === 'kb' || normalized === 'kib') return Math.round(num * 1024);
  if (normalized === 'm' || normalized === 'mb' || normalized === 'mib') return Math.round(num * 1024 * 1024);
  if (normalized === 'g' || normalized === 'gb' || normalized === 'gib') return Math.round(num * 1024 * 1024 * 1024);
  return Math.round(num);
}

export function parseLoadedTexturesOutput(text) {
  let textureCount = 0;
  let fontGlyphCount = 0;
  let summedBytes = 0;
  let usedBytes = null;
  let availableBytes = null;
  let totalBytes = null;
  let inFontSection = false;
  let notImplemented = false;
  const rawSummaryLines = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === '>' || line === 'loaded_textures') continue;

    if (/^Not implemented$/i.test(line)) {
      notImplemented = true;
      rawSummaryLines.push(line);
      continue;
    }

    if (/Font Glyph Textures/i.test(line)) {
      inFontSection = true;
      continue;
    }

    if (inFontSection) {
      if (line.startsWith('*') || line.startsWith('Family-Size')) continue;
      if (/\s+(?:pkg:|<SYSTEM FONT>)/i.test(line)) {
        fontGlyphCount += 1;
      }
      continue;
    }

    const availUsedMax = line.match(/Available\s+texture\s+memory\s+(\d+)\s+used\s+(\d+)\s+max\s+(\d+)/i);
    if (availUsedMax) {
      availableBytes = Number(availUsedMax[1]);
      usedBytes = Number(availUsedMax[2]);
      totalBytes = Number(availUsedMax[3]);
      rawSummaryLines.push(line);
      continue;
    }

    const availMatch = line.match(/Available\s+texture\s+memory\s*:\s*([\d.]+)\s*([KMG]?i?B)?\s*\/\s*([\d.]+)\s*([KMG]?i?B)?/i);
    if (availMatch) {
      availableBytes = sizeToBytes(availMatch[1], availMatch[2] || 'B');
      totalBytes = sizeToBytes(availMatch[3], availMatch[4] || availMatch[2] || 'B');
      if (availableBytes !== null && totalBytes !== null) {
        usedBytes = Math.max(0, totalBytes - availableBytes);
      }
      rawSummaryLines.push(line);
      continue;
    }

    const usedOfTotalMatch = line.match(/Used\s+texture\s+memory\s*:\s*([\d.]+)\s*([KMG]?i?B)?\s*(?:\/|of)\s*([\d.]+)\s*([KMG]?i?B)?/i);
    if (usedOfTotalMatch) {
      usedBytes = sizeToBytes(usedOfTotalMatch[1], usedOfTotalMatch[2] || 'B');
      totalBytes = sizeToBytes(usedOfTotalMatch[3], usedOfTotalMatch[4] || usedOfTotalMatch[2] || 'B');
      if (usedBytes !== null && totalBytes !== null) {
        availableBytes = Math.max(0, totalBytes - usedBytes);
      }
      rawSummaryLines.push(line);
      continue;
    }

    const totalSizeLine = line.match(/^(?:Total|Texture\s+memory\s+used)\s*:\s*([\d.]+)\s*([KMG]?i?B|bytes)?/i);
    if (totalSizeLine) {
      usedBytes = sizeToBytes(totalSizeLine[1], totalSizeLine[2] || 'B');
      rawSummaryLines.push(line);
      continue;
    }

    const dimsMatch = line.match(/(\d+)\s*x\s*(\d+)/i);
    if (dimsMatch) {
      textureCount += 1;
      const bytesMatch = line.match(/(?:\(|\s)(\d+)\s*bytes\b/i) || line.match(/\b([\d.]+)\s*([KMG]i?B)\b/i);
      if (bytesMatch) {
        summedBytes += bytesMatch[2] ? sizeToBytes(bytesMatch[1], bytesMatch[2]) : Number(bytesMatch[1]);
      } else {
        summedBytes += Number(dimsMatch[1]) * Number(dimsMatch[2]) * 4;
      }
    }
  }

  const recognized =
    usedBytes !== null ||
    availableBytes !== null ||
    totalBytes !== null ||
    textureCount > 0 ||
    inFontSection;
  const finalUsedBytes = !recognized
    ? null
    : (usedBytes !== null ? usedBytes : (textureCount > 0 ? summedBytes : 0));

  return {
    count: recognized ? textureCount : null,
    recognized,
    fontGlyphCount,
    notImplemented,
    usedBytes: finalUsedBytes,
    usedMiB: finalUsedBytes !== null ? Number((finalUsedBytes / (1024 * 1024)).toFixed(2)) : null,
    availableBytes,
    totalBytes,
    rawSummary: rawSummaryLines,
  };
}

export function parseR2d2BitmapsOutput(text, { channelUriPattern = /pkg:\/assets|pkg:\/images\/splash|https?:\/\//i } = {}) {
  let bitmapCount = 0;
  let summedBytes = 0;
  let channelBitmapCount = 0;
  let channelBitmapBytes = 0;
  let usedBytes = null;
  let availableBytes = null;
  let totalBytes = null;
  const rawSummary = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === '>' || line === 'r2d2_bitmaps') continue;

    const poolMatch = line.match(/Available\s+texture\s+memory\s+(\d+)\s+used\s+(\d+)\s+max\s+(\d+)/i);
    if (poolMatch) {
      const avail = Number(poolMatch[1]);
      const used = Number(poolMatch[2]);
      const max = Number(poolMatch[3]);
      if (usedBytes === null || used > usedBytes) {
        availableBytes = avail;
        usedBytes = used;
        totalBytes = max;
      }
      if (used > 0 && rawSummary.length < 4) {
        rawSummary.push(line);
      }
      continue;
    }

    const rowMatch = line.match(/^0x[0-9a-f]+\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/i);
    if (rowMatch) {
      const size = Number(rowMatch[4]);
      const rest = rowMatch[5] || '';
      bitmapCount += 1;
      summedBytes += size;
      if (channelUriPattern && channelUriPattern.test(rest)) {
        channelBitmapCount += 1;
        channelBitmapBytes += size;
      }
    }
  }

  const recognized = usedBytes !== null || bitmapCount > 0;
  const finalUsedBytes = !recognized ? null : (usedBytes !== null ? usedBytes : summedBytes);
  return {
    count: recognized ? bitmapCount : null,
    recognized,
    channelBitmapCount,
    channelBitmapBytes,
    usedBytes: finalUsedBytes,
    usedMiB: finalUsedBytes !== null ? Number((finalUsedBytes / (1024 * 1024)).toFixed(2)) : null,
    availableBytes,
    totalBytes,
    rawSummary,
  };
}

export function classifyThreadRole(location, backtrace = '', source = '', id = null) {
  const combined = `${location || ''}\n${backtrace || ''}\n${source || ''}`.toLowerCase();
  if (
    combined.includes('hosannatask_execute')
    || combined.includes('asyncmanager')
    || /\btask\b/.test(combined)
  ) {
    return 'task';
  }
  if (combined.includes('hs_runmainloop') || combined.includes('source/main.brs')) {
    return 'main';
  }
  if (combined.includes('hs_app_tick') || combined.includes('hosannaapp')) {
    return 'render';
  }
  if (id === 0) return 'main';
  if (id === 1) return 'render';
  if (typeof id === 'number' && id >= 2 && /wait\s*\(\s*\d+\s*,\s*m\._?port\s*\)/i.test(combined)) {
    return 'task';
  }
  return 'render';
}

export function parseThreadsOutput(text) {
  const threads = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const match = rawLine.match(/^\s*(\d+)(\*)?\s+(\S+)\s*(.*)$/);
    if (!match) continue;
    const id = Number(match[1]);
    const current = Boolean(match[2]);
    const location = match[3].trim();
    const source = (match[4] || '').trim();
    threads.push({
      id,
      current,
      role: classifyThreadRole(location, '', source, id),
      location,
      source,
    });
  }
  return threads;
}

export function parseGcOutput(text) {
  const countMatch = text.match(/total\s+number\s+of\s+current\s+bscs\s*:\s*(\d+)/i)
    || text.match(/\bCOUNT\s*:\s*(\d+)/i);
  const orphanedMatch = text.match(/number\s+of\s+orphaned\s+bscs\s*:\s*(\d+)/i)
    || text.match(/\bORPHANED\s*:\s*(\d+)/i);
  const rootMatch = text.match(/number\s+of\s+root\s+bscs\s*:\s*(\d+)/i)
    || text.match(/\bROOT\s*:\s*(\d+)/i);
  const noteMatch = text.match(/Found\s+(\d+)\s+orphaned\s+objects/i);

  const count = countMatch ? Number(countMatch[1]) : null;
  const orphaned = orphanedMatch
    ? Number(orphanedMatch[1])
    : (noteMatch ? Number(noteMatch[1]) : null);
  const root = rootMatch ? Number(rootMatch[1]) : null;

  return {
    count,
    orphaned,
    root,
    raw: text.trim(),
  };
}

export function parseBscsOutput(text) {
  const byComponent = {};
  let totalInstances = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || /^Bright[Ss]cript Debugger>/i.test(line) || line === 'bscs') continue;

    const totalComponentsMatch = line.match(/^Total\s*#?\s*components\s*:\s*(\d+)$/i);
    if (totalComponentsMatch) {
      totalInstances = Number(totalComponentsMatch[1]);
      continue;
    }

    const countEqMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*count=(\d+)$/i);
    if (countEqMatch) {
      const name = countEqMatch[1];
      byComponent[name] = (byComponent[name] || 0) + Number(countEqMatch[2]);
      continue;
    }

    let match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(\d+)$/);
    if (!match) {
      match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+(\d+)$/);
    }
    if (match) {
      const name = match[1];
      const count = Number(match[2]);
      if (name.toLowerCase() === 'total') {
        totalInstances = count;
      } else {
        byComponent[name] = (byComponent[name] || 0) + count;
      }
      continue;
    }

    const revMatch = line.match(/^(\d+)\s+([A-Za-z_][A-Za-z0-9_]*)$/);
    if (revMatch) {
      const count = Number(revMatch[1]);
      const name = revMatch[2];
      byComponent[name] = (byComponent[name] || 0) + count;
    }
  }

  if (totalInstances === 0) {
    totalInstances = Object.values(byComponent).reduce((sum, n) => sum + n, 0);
  }

  return {
    totalInstances,
    byComponent,
  };
}

export function summarizeSnapshots(postWarmup, iterations) {
  const all = [postWarmup, ...iterations].filter(Boolean);
  const final = iterations.length > 0 ? iterations[iterations.length - 1] : postWarmup;
  const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

  const ramValues = all.map((s) => numOrNull(s.ram?.residentKiB)).filter((v) => v !== null);
  const postRam = numOrNull(postWarmup?.ram?.residentKiB);
  const finalRam = numOrNull(final?.ram?.residentKiB);

  const rootValues = all.map((s) => numOrNull(s.sgNodesRoots?.count)).filter((v) => v !== null);
  const postRoots = numOrNull(postWarmup?.sgNodesRoots?.count);
  const finalRoots = numOrNull(final?.sgNodesRoots?.count);

  const allNodeValues = all.map((s) => numOrNull(s.sgNodesAll?.count)).filter((v) => v !== null);
  const postAllNodes = numOrNull(postWarmup?.sgNodesAll?.count);
  const finalAllNodes = numOrNull(final?.sgNodesAll?.count);

  const texCounts = all.map((s) => numOrNull(s.loadedTextures?.count)).filter((v) => v !== null);
  const texBytes = all.map((s) => numOrNull(s.loadedTextures?.usedBytes)).filter((v) => v !== null);
  const postTexCount = numOrNull(postWarmup?.loadedTextures?.count);
  const finalTexCount = numOrNull(final?.loadedTextures?.count);
  const postTexBytes = numOrNull(postWarmup?.loadedTextures?.usedBytes);
  const finalTexBytes = numOrNull(final?.loadedTextures?.usedBytes);

  const gcTotals = all.map((s) => numOrNull(s.gc?.totalOrphaned)).filter((v) => v !== null);
  const gcRenders = all.map((s) => numOrNull(s.gc?.renderOrphaned)).filter((v) => v !== null);
  const gcTasks = all.map((s) => numOrNull(s.gc?.taskOrphaned)).filter((v) => v !== null);
  const gcIncompleteCount = all.filter((s) => s.gc?.incomplete === true || numOrNull(s.gc?.totalOrphaned) === null).length;

  const postBscs = postWarmup?.bscs?.totals || {};
  const finalBscs = final?.bscs?.totals || {};
  const bscsKeys = new Set([...Object.keys(postBscs), ...Object.keys(finalBscs)]);
  const bscsTopDeltas = [...bscsKeys]
    .map((component) => ({
      component,
      postWarmup: postBscs[component] || 0,
      final: finalBscs[component] || 0,
      delta: (finalBscs[component] || 0) - (postBscs[component] || 0),
    }))
    .filter((entry) => entry.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 15);

  return {
    ram: {
      postWarmupKiB: postRam,
      finalKiB: finalRam,
      peakKiB: ramValues.length ? Math.max(...ramValues) : null,
      deltaKiB: postRam !== null && finalRam !== null ? finalRam - postRam : null,
      postWarmupMiB: postRam !== null ? Number((postRam / 1024).toFixed(2)) : null,
      finalMiB: finalRam !== null ? Number((finalRam / 1024).toFixed(2)) : null,
      peakMiB: ramValues.length ? Number((Math.max(...ramValues) / 1024).toFixed(2)) : null,
      deltaMiB: postRam !== null && finalRam !== null ? Number(((finalRam - postRam) / 1024).toFixed(2)) : null,
    },
    gcOrphaned: {
      postWarmupTotal: numOrNull(postWarmup?.gc?.totalOrphaned),
      finalTotal: numOrNull(final?.gc?.totalOrphaned),
      maxTotal: gcTotals.length ? Math.max(...gcTotals) : null,
      incompleteCount: gcIncompleteCount,
      postWarmupRender: numOrNull(postWarmup?.gc?.renderOrphaned),
      finalRender: numOrNull(final?.gc?.renderOrphaned),
      maxRender: gcRenders.length ? Math.max(...gcRenders) : null,
      postWarmupTask: numOrNull(postWarmup?.gc?.taskOrphaned),
      finalTask: numOrNull(final?.gc?.taskOrphaned),
      maxTask: gcTasks.length ? Math.max(...gcTasks) : null,
    },
    sgNodesRoots: {
      postWarmup: postRoots,
      final: finalRoots,
      max: rootValues.length ? Math.max(...rootValues) : null,
      delta: postRoots !== null && finalRoots !== null ? finalRoots - postRoots : null,
    },
    sgNodesAll: {
      postWarmup: postAllNodes,
      final: finalAllNodes,
      max: allNodeValues.length ? Math.max(...allNodeValues) : null,
      delta: postAllNodes !== null && finalAllNodes !== null ? finalAllNodes - postAllNodes : null,
    },
    loadedTextures: {
      postWarmupCount: postTexCount,
      finalCount: finalTexCount,
      maxCount: texCounts.length ? Math.max(...texCounts) : null,
      deltaCount: postTexCount !== null && finalTexCount !== null ? finalTexCount - postTexCount : null,
      postWarmupBytes: postTexBytes,
      finalBytes: finalTexBytes,
      maxBytes: texBytes.length ? Math.max(...texBytes) : null,
      deltaBytes: postTexBytes !== null && finalTexBytes !== null ? finalTexBytes - postTexBytes : null,
    },
    bscsTopDeltas,
  };
}

/**
 * Evaluates soak regression assertions against a post-warmup summary:
 * - `ORPHANED === 0` (by default `maxOrphaned = 0`) across all snapshots
 * - Flat SceneGraph node count trends (`sgnodes roots`, `sgnodes all`) after warmup
 * - Flat texture count and texture memory trends (`loaded_textures` / `r2d2_bitmaps`) after warmup
 * - Optional RAM delta ceiling when `maxRamDeltaMiB` is configured
 */
export function evaluateSoakAssertions(summary, rawThresholds = {}) {
  const thresholds = { ...DEFAULT_SOAK_THRESHOLDS, ...rawThresholds };
  const checks = [];

  const postOrphanedActual = summary?.gcOrphaned?.postWarmupTotal;
  const maxOrphanedActual = summary?.gcOrphaned?.maxTotal;
  const finalOrphanedActual = summary?.gcOrphaned?.finalTotal;
  const incompleteGcSnapshots = summary?.gcOrphaned?.incompleteCount ?? 0;
  if (
    incompleteGcSnapshots > 0 ||
    postOrphanedActual === null ||
    postOrphanedActual === undefined ||
    maxOrphanedActual === null ||
    maxOrphanedActual === undefined ||
    finalOrphanedActual === null ||
    finalOrphanedActual === undefined
  ) {
    checks.push({
      name: 'gc.orphaned',
      passed: false,
      actual: null,
      limit: thresholds.maxOrphaned,
      detail: `GC orphaned count was incomplete or missing in ${Math.max(1, incompleteGcSnapshots)} snapshot(s) (port 8085 gc output missing).`,
    });
  } else {
    const passed = maxOrphanedActual <= thresholds.maxOrphaned && finalOrphanedActual <= thresholds.maxOrphaned;
    checks.push({
      name: 'gc.orphaned',
      passed,
      actual: maxOrphanedActual,
      limit: thresholds.maxOrphaned,
      detail: passed
        ? `ORPHANED max=${maxOrphanedActual} final=${finalOrphanedActual} (<= ${thresholds.maxOrphaned})`
        : `ORPHANED max=${maxOrphanedActual} exceeded limit ${thresholds.maxOrphaned} (final=${finalOrphanedActual})`,
    });
  }

  const sgRootsDelta = summary?.sgNodesRoots?.delta;
  if (sgRootsDelta === null || sgRootsDelta === undefined) {
    checks.push({
      name: 'sgnodes.roots.delta',
      passed: false,
      actual: null,
      limit: thresholds.maxSgNodesRootsDelta,
      detail: 'sgnodes roots count was not collected.',
    });
  } else {
    const passed = sgRootsDelta <= thresholds.maxSgNodesRootsDelta;
    checks.push({
      name: 'sgnodes.roots.delta',
      passed,
      actual: sgRootsDelta,
      limit: thresholds.maxSgNodesRootsDelta,
      detail: passed
        ? `sgnodes roots delta=${sgRootsDelta} (postWarmup=${summary.sgNodesRoots.postWarmup}, final=${summary.sgNodesRoots.final}, limit <= ${thresholds.maxSgNodesRootsDelta})`
        : `sgnodes roots grew by ${sgRootsDelta} (postWarmup=${summary.sgNodesRoots.postWarmup}, final=${summary.sgNodesRoots.final}, limit <= ${thresholds.maxSgNodesRootsDelta})`,
    });
  }

  const sgAllDelta = summary?.sgNodesAll?.delta;
  if (thresholds.maxSgNodesAllDelta !== null) {
    if (sgAllDelta === null || sgAllDelta === undefined) {
      checks.push({
        name: 'sgnodes.all.delta',
        passed: false,
        actual: null,
        limit: thresholds.maxSgNodesAllDelta,
        detail: 'sgnodes all count was not collected.',
      });
    } else {
      const passed = sgAllDelta <= thresholds.maxSgNodesAllDelta;
      checks.push({
        name: 'sgnodes.all.delta',
        passed,
        actual: sgAllDelta,
        limit: thresholds.maxSgNodesAllDelta,
        detail: passed
          ? `sgnodes all delta=${sgAllDelta} (postWarmup=${summary.sgNodesAll.postWarmup}, final=${summary.sgNodesAll.final}, limit <= ${thresholds.maxSgNodesAllDelta})`
          : `sgnodes all grew by ${sgAllDelta} (postWarmup=${summary.sgNodesAll.postWarmup}, final=${summary.sgNodesAll.final}, limit <= ${thresholds.maxSgNodesAllDelta})`,
      });
    }
  }

  const texCountDelta = summary?.loadedTextures?.deltaCount;
  if (texCountDelta === null || texCountDelta === undefined) {
    checks.push({
      name: 'loaded_textures.count.delta',
      passed: false,
      actual: null,
      limit: thresholds.maxTextureCountDelta,
      detail: 'loaded_textures count was not collected.',
    });
  } else {
    const passed = texCountDelta <= thresholds.maxTextureCountDelta;
    checks.push({
      name: 'loaded_textures.count.delta',
      passed,
      actual: texCountDelta,
      limit: thresholds.maxTextureCountDelta,
      detail: passed
        ? `loaded_textures count delta=${texCountDelta} (postWarmup=${summary.loadedTextures.postWarmupCount}, final=${summary.loadedTextures.finalCount}, limit <= ${thresholds.maxTextureCountDelta})`
        : `loaded_textures count grew by ${texCountDelta} (postWarmup=${summary.loadedTextures.postWarmupCount}, final=${summary.loadedTextures.finalCount}, limit <= ${thresholds.maxTextureCountDelta})`,
    });
  }

  const texBytesDelta = summary?.loadedTextures?.deltaBytes;
  if (thresholds.maxTextureBytesDeltaMiB !== null) {
    if (texBytesDelta === null || texBytesDelta === undefined) {
      checks.push({
        name: 'loaded_textures.bytes.delta',
        passed: false,
        actual: null,
        limit: thresholds.maxTextureBytesDeltaMiB,
        detail: 'loaded_textures bytes were not collected.',
      });
    } else {
      const limitBytes = Math.round(thresholds.maxTextureBytesDeltaMiB * 1024 * 1024);
      const deltaMiB = Number((texBytesDelta / (1024 * 1024)).toFixed(2));
      const passed = texBytesDelta <= limitBytes;
      checks.push({
        name: 'loaded_textures.bytes.delta',
        passed,
        actual: deltaMiB,
        limit: thresholds.maxTextureBytesDeltaMiB,
        detail: passed
          ? `loaded_textures bytes delta=${deltaMiB} MiB (limit <= ${thresholds.maxTextureBytesDeltaMiB} MiB)`
          : `loaded_textures bytes grew by ${deltaMiB} MiB (limit <= ${thresholds.maxTextureBytesDeltaMiB} MiB)`,
      });
    }
  }

  const ramDeltaMiB = summary?.ram?.deltaMiB;
  if (thresholds.maxRamDeltaMiB !== null && ramDeltaMiB !== null && ramDeltaMiB !== undefined) {
    const passed = ramDeltaMiB <= thresholds.maxRamDeltaMiB;
    checks.push({
      name: 'ram.delta_mib',
      passed,
      actual: ramDeltaMiB,
      limit: thresholds.maxRamDeltaMiB,
      detail: passed
        ? `RAM delta=${ramDeltaMiB} MiB (limit <= ${thresholds.maxRamDeltaMiB} MiB)`
        : `RAM grew by ${ramDeltaMiB} MiB (limit <= ${thresholds.maxRamDeltaMiB} MiB)`,
    });
  }

  const failures = checks.filter((c) => !c.passed).map((c) => `${c.name}: ${c.detail}`);
  return {
    passed: failures.length === 0,
    thresholds,
    checks,
    failures,
  };
}

export async function ecpRequest(host, method, endpoint, timeoutMs = 10_000) {
  const attemptOnce = () => new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port: 8060,
        path: endpoint,
        method,
        agent: false,
        headers: { Connection: 'close' },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 500) >= 400) {
            reject(new Error(`ECP ${method} ${endpoint} failed with HTTP ${res.statusCode}: ${body.slice(0, 200)}`));
            return;
          }
          resolve({ statusCode: res.statusCode || 200, body });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`ECP ${method} ${endpoint} timed out after ${timeoutMs}ms`)));
    req.on('error', reject);
    req.end();
  });

  try {
    return await attemptOnce();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/socket hang up|ECONNRESET|EPIPE/i.test(message)) {
      await delay(250);
      return attemptOnce();
    }
    throw err;
  }
}

export async function ecpKeypress(host, key, waitAfterMs = 400) {
  await ecpRequest(host, 'POST', `/keypress/${encodeURIComponent(key)}`);
  if (waitAfterMs > 0) {
    await delay(waitAfterMs);
  }
}

export async function sendPort8080Commands(host, commands, { timeoutMs = 10_000, quietMs = 300 } = {}) {
  const socket = net.createConnection({ host, port: 8080 });
  let buffer = '';
  let closed = false;
  let socketError = null;

  await new Promise((resolve, reject) => {
    const onConnect = () => {
      clearTimeout(timer);
      socket.off('error', onError);
      resolve();
    };
    const onError = (err) => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.destroy();
      reject(err);
    };
    const timer = setTimeout(() => {
      socket.off('connect', onConnect);
      socket.off('error', onError);
      socket.destroy();
      reject(new Error('Port 8080 connect timed out'));
    }, 5000);
    socket.once('connect', onConnect);
    socket.once('error', onError);
  });

  socket.on('error', (err) => {
    socketError = err;
    closed = true;
  });
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
  });
  socket.on('close', () => {
    closed = true;
  });

  const waitForPrompt = async (maxMs, requirePrompt = true) => {
    const start = Date.now();
    let lastLen = buffer.length;
    let lastChange = Date.now();
    while (Date.now() - start < maxMs) {
      if (socketError) throw socketError;
      if (closed) break;
      if (buffer.length !== lastLen) {
        lastLen = buffer.length;
        lastChange = Date.now();
      }
      if (/(?:^|\r?\n)>\s*$/.test(buffer) && Date.now() - lastChange >= 120) {
        return buffer;
      }
      if (!requirePrompt && buffer.length > 0 && Date.now() - lastChange >= quietMs * 3) {
        return buffer;
      }
      await delay(40);
    }
    return buffer;
  };

  try {
    await waitForPrompt(3000, false);
    const outputs = [];
    for (const command of commands) {
      if (socketError) throw socketError;
      if (closed) throw new Error(`Port 8080 closed before running "${command}"`);
      buffer = '';
      socket.write(`${command}\r\n`);
      const out = await waitForPrompt(timeoutMs, true);
      if (out.trim().length === 0) {
        throw new Error(`Port 8080 returned empty output for "${command}"`);
      }
      outputs.push(out);
    }
    return outputs;
  } finally {
    if (!closed) {
      socket.destroy();
    }
  }
}

export async function sendPort8080Command(host, command, options = {}) {
  const [out] = await sendPort8080Commands(host, [command], options);
  return out;
}

const DEBUGGER_PROMPT_RE = /Brightscript Debugger>\s*$/i;
const DEBUGGER_ANY_PROMPT_RE = /Brightscript Debugger>/i;

export async function collectDebuggerGcAndBscs(host, { timeoutMs = 20_000, promptWaitMs = 4000 } = {}) {
  const socket = net.createConnection({ host, port: 8085 });
  let buffer = '';
  let closed = false;
  let socketError = null;

  const waitForPrompt = async (matcher, waitMs = promptWaitMs) => {
    const start = Date.now();
    while (Date.now() - start < waitMs) {
      if (closed || socketError) break;
      if (matcher(buffer)) {
        return buffer;
      }
      await delay(40);
    }
    return buffer;
  };

  await new Promise((resolve, reject) => {
    const onConnect = () => {
      clearTimeout(timer);
      socket.off('error', onConnectError);
      resolve();
    };
    const onConnectError = (err) => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.destroy();
      reject(err);
    };
    const timer = setTimeout(() => {
      socket.off('connect', onConnect);
      socket.off('error', onConnectError);
      socket.destroy();
      reject(new Error('Port 8085 connect timed out'));
    }, 5000);
    socket.once('connect', onConnect);
    socket.once('error', onConnectError);
  });

  socket.on('error', (err) => {
    socketError = err;
    closed = true;
  });
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
  });
  socket.on('close', () => {
    closed = true;
  });

  const runDebuggerCmd = async (cmd, waitMs = promptWaitMs) => {
    if (socketError) throw socketError;
    if (closed) throw new Error(`Port 8085 closed before running "${cmd}"`);
    buffer = '';
    socket.write(`${cmd}\r\n`);
    await waitForPrompt((text) => DEBUGGER_PROMPT_RE.test(text), waitMs);
    if (socketError) throw socketError;
    return buffer;
  };

  const gcThreads = [];
  const bscsThreads = [];
  const aggregatedBscs = {};
  let expectedThreadCount = 0;
  let error = null;

  try {
    // Drain initial port 8085 console scrollback so a stale prompt from an earlier
    // session never masquerades as a live break, then explicitly send Ctrl+C.
    await delay(300);
    buffer = '';
    socket.write('\x03');
    const breakOutput = await waitForPrompt(
      (text) => DEBUGGER_ANY_PROMPT_RE.test(text),
      Math.min(timeoutMs, 6000),
    );

    if (!DEBUGGER_ANY_PROMPT_RE.test(breakOutput)) {
      throw new Error(`Did not reach BrightScript Debugger prompt on port 8085 (received: ${breakOutput.slice(-200)})`);
    }

    await delay(150);
    await runDebuggerCmd('', 1500);

    const threadsRaw = await runDebuggerCmd('threads');
    let threads = parseThreadsOutput(threadsRaw);

    if (threads.length === 0) {
      threads = [{ id: 0, current: true, role: 'render', location: 'current', source: '' }];
    }
    expectedThreadCount = threads.length;

    for (const thread of threads) {
      await runDebuggerCmd(`thread ${thread.id}`);
      const btRaw = await runDebuggerCmd('bt', 2500);
      const role = classifyThreadRole(thread.location, btRaw, thread.source, thread.id);

      let gcRaw = await runDebuggerCmd('gc', 6000);
      let gcParsed = parseGcOutput(gcRaw);
      if (gcParsed.orphaned === null && gcParsed.count === null) {
        gcRaw = await runDebuggerCmd('print RunGarbageCollector()', 6000);
        gcParsed = parseGcOutput(gcRaw);
      }
      gcThreads.push({
        id: thread.id,
        role,
        location: thread.location,
        count: gcParsed.count,
        orphaned: gcParsed.orphaned,
        root: gcParsed.root,
        raw: gcParsed.raw,
      });

      const bscsRaw = await runDebuggerCmd('bscs', 4000);
      const bscsParsed = parseBscsOutput(bscsRaw);
      bscsThreads.push({
        id: thread.id,
        role,
        location: thread.location,
        totalInstances: bscsParsed.totalInstances,
        byComponent: bscsParsed.byComponent,
      });
      for (const [component, count] of Object.entries(bscsParsed.byComponent)) {
        aggregatedBscs[component] = (aggregatedBscs[component] || 0) + count;
      }
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  } finally {
    if (!closed) {
      try {
        socket.write('c\r\n');
        await delay(250);
      } catch {
        // Ignore write-after-close errors.
      }
      socket.destroy();
    }
  }

  return {
    error,
    gc: aggregateThreadGcMeasurements(gcThreads, {
      expectedThreadCount,
      hasCollectionError: error !== null,
    }),
    bscs: {
      totals: aggregatedBscs,
      totalInstances: Object.values(aggregatedBscs).reduce((a, b) => a + b, 0),
      threads: bscsThreads,
    },
  };
}

export function aggregateThreadGcMeasurements(
  gcThreads,
  { expectedThreadCount = gcThreads.length, hasCollectionError = false } = {},
) {
  const incomplete =
    hasCollectionError ||
    gcThreads.length === 0 ||
    gcThreads.length < expectedThreadCount ||
    gcThreads.some((t) => typeof t.orphaned !== 'number' || !Number.isFinite(t.orphaned));

  const sumStrict = (predicate, { allowEmpty = false } = {}) => {
    if (incomplete) return null;
    const matching = gcThreads.filter(predicate);
    if (matching.length === 0) return allowEmpty ? 0 : null;
    return matching.reduce((sum, t) => sum + t.orphaned, 0);
  };

  return {
    totalOrphaned: sumStrict(() => true),
    renderOrphaned: sumStrict((t) => t.role === 'render' || t.role === 'main', { allowEmpty: true }),
    taskOrphaned: sumStrict((t) => t.role === 'task', { allowEmpty: true }),
    incomplete,
    threads: gcThreads,
  };
}

export function curlDigest(url, password, extraArgs = []) {
  if (/[\r\n]/.test(password)) {
    throw new Error('Roku developer password must not contain CR/LF characters.');
  }
  const escaped = password.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const configInput = `user = "rokudev:${escaped}"\n`;
  const res = spawnSync(
    'curl',
    ['-sS', '--fail', '--digest', '--config', '-', '--max-time', '60', ...extraArgs, url],
    { input: configInput, maxBuffer: 64 * 1024 * 1024 },
  );
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const stderr = (res.stderr || Buffer.alloc(0)).toString('utf8').trim();
    throw new Error(`curl ${url} failed (exit ${res.status}): ${stderr}`);
  }
  return res.stdout;
}

export async function downloadBsprofLocal(host, password, destPath) {
  const triggerBody = curlDigest(`http://${host}/plugin_inspect`, password, ['-F', 'mysubmit=dloadProf']).toString('utf8');
  const linkMatch = triggerBody.match(/(?:href="|')(?:\/)?(pkgs\/[^"'<>]+\.bsprof)(?:"|')/i)
    || triggerBody.match(/\b(pkgs\/[^\s"'<>]+\.bsprof)\b/i);
  const candidateUri = linkMatch ? `/${linkMatch[1].replace(/^\/+/, '')}` : '/pkgs/channel.bsprof';

  curlDigest(`http://${host}${candidateUri}`, password, ['-o', destPath]);
  const stat = fs.statSync(destPath);
  if (stat.size < 8) {
    throw new Error(`Downloaded ${candidateUri} is too small (${stat.size} bytes)`);
  }
  const fd = fs.openSync(destPath, 'r');
  const header = Buffer.alloc(6);
  try {
    fs.readSync(fd, header, 0, 6, 0);
  } finally {
    fs.closeSync(fd);
  }
  const magic = header.toString('ascii');
  if (magic !== 'bsprof') {
    throw new Error(`Downloaded payload from ${candidateUri} is not a .bsprof file (header: ${JSON.stringify(magic)})`);
  }
  return { uri: candidateUri, bytes: stat.size, path: destPath };
}

export function analyzeBsprofWithCli(bsprofPath, { top = 20 } = {}) {
  const runCli = (args) => {
    const opts = { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 };
    const direct = spawnSync('bsprof', args, opts);
    if (!direct.error && direct.status === 0) {
      return direct.stdout;
    }
    const viaNpx = spawnSync('npx', ['--yes', 'bsprof-cli', ...args], opts);
    if (viaNpx.error) throw viaNpx.error;
    if (viaNpx.status !== 0) {
      throw new Error(`bsprof-cli ${args.join(' ')} failed: ${viaNpx.stderr || viaNpx.stdout}`);
    }
    return viaNpx.stdout;
  };

  const infoRaw = runCli(['info', bsprofPath, '--format', 'json']);
  const memoryRaw = runCli(['analyze', 'memory', bsprofPath, '--format', 'json', '--top', String(top)]);

  return {
    tool: 'bsprof-cli',
    file: bsprofPath,
    info: JSON.parse(infoRaw),
    memory: JSON.parse(memoryRaw),
  };
}
