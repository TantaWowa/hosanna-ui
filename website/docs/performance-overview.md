---
sidebar_position: 1
id: performance-overview
title: Performance Overview
description: Measure Hosanna startup, navigation, scrolling, rendering, and memory on real targets.
---

# Performance Overview

Profile the application in the web simulator for fast diagnosis, then measure rendering, memory and playback on representative Roku hardware.

[Compare Roku runtime performance](./roku-runtime-performance.md) for a
worked example covering both BrightScript clocks and Hermes, including
memory, input latency, frame pacing and separate Solid measurements.

## Define a Scenario First

Record a repeatable path and the outcome that matters:

| Scenario | Useful observations |
| --- | --- |
| Cold launch | Time to first usable screen and first focus |
| Open a screen | Input-to-visible-state latency and renderer/view creation |
| Scroll a rail or grid | Frame pacing, focus continuity, image readiness, pool growth |
| Navigate deeply and return | Retained views/renderers and recovery latency |
| Play video while browsing | Decoder/UI contention and memory pressure |
| Suspend and resume | State restoration and duplicate work/listeners |

Use production-like data and a production/bundled build when validating a release. Debug logging, remote inspection, source maps, and recording can change timing.

## Measurement Loop

1. Reproduce one scenario on a named target and build revision.
2. Capture timing, logs, a recording, and memory/pool evidence.
3. Classify the bottleneck: application work, layout/reconciliation, images, native rendering, network, video, or retained memory.
4. Change one variable.
5. Repeat the identical scenario and compare with the baseline.
6. Verify the change on every supported renderer family.

![Performance diagnosis flow from a fixed scenario and evidence through view, pool, memory, renderer, media, network, and tooling ownership layers](/img/diagrams/performance-diagnosis-flow.svg "diagram:performance-diagnosis-flow")

Do not optimize from a single slow frame or an unconstrained development build. Warm caches, device temperature, background work, and network variation can dominate one run.

## Hosanna Performance Mechanisms

Hosanna provides mechanisms, not automatic guarantees:

- generated view state and reconciliation avoid rebuilding native trees blindly;
- `CollectionView` virtualizes rows/cells and reuses pooled instances;
- `NodePool` reuses renderer nodes;
- `InstancePool` reuses framework/application objects that implement the reuse contract;
- view hibernation can release renderers while retaining logical navigation state;
- performance tiers can preload selected fragments/instances and choose animation, graphics, and navigation-hibernation policy.

Incorrect IDs, unstable data, oversized images, side effects in render paths, or excessive preloading can defeat those mechanisms.

## Performance Tiers

The AppConfig `performance` section has `low`, `medium`, and `high` settings. `AppPerformanceManager` selects a tier from `hosannaDevice.deviceQuality`; an explicit `active` object can override selection.

```json
{
  "performance": {
    "low": {
      "animationsEnabled": true,
      "forceHDGraphics": false,
      "aggregateViewHibernationPolicy": "Balanced",
      "cellPoolSettings": [],
      "instancePoolSettings": []
    },
    "medium": {
      "animationsEnabled": true,
      "forceHDGraphics": false,
      "aggregateViewHibernationPolicy": "Light",
      "cellPoolSettings": [],
      "instancePoolSettings": []
    },
    "high": {
      "animationsEnabled": true,
      "forceHDGraphics": false,
      "aggregateViewHibernationPolicy": "Never",
      "cellPoolSettings": [],
      "instancePoolSettings": []
    }
  }
}
```

The hibernation values are `Never`, `Light`, `Balanced`, and `Aggressive`. For navigation transitions, `Light` applies after depth 10, `Balanced` after depth 5, and `Aggressive` whenever the supported policy context permits it. Navigation stacks under a `TabController` are excluded from this transition policy.

Start with empty preload arrays. Add measured entries only for a repeatable cold-path allocation spike; every preloaded object increases startup work and retained memory.

## Tools and Evidence

- Hosanna DevTools exposes view/focus state and reusable instance-pool diagnostics.
- Browser Performance and Memory tools are useful for the Web renderer.
- Roku device logs and memory tools reveal device-only constraints.
- Regression proofs make a scenario repeatable, but video is evidence rather than a timing assertion.

Framework contributors can run the source repository’s focused `test:sanity`, `test:sanity:baseline`, and `test:perf:*` scripts. Application repositories should define their own representative scenarios instead of treating a framework microbenchmark as an app performance result.

## Completion Criteria

A performance change is ready when it improves the named scenario, preserves behavior and focus, does not shift the cost to startup or memory, and holds on the lowest supported target. Record the before/after revision, build mode, device, data set, and measurement method.
