# CollectionView Performance Tracking System

## Overview

A lightweight performance tracking system for Hosanna UI that captures frame timing, pool utilization, and provides actionable diagnostics for both AI agents and human developers.

**Key Principle:** Capture detail only for slow frames. Normal frames just increment counters.

---

## How It Works (Plain English)

### The Big Picture

```
┌─────────────────────────────────────────────────────────────────┐
│                     Your Hosanna App                             │
│                                                                  │
│   User scrolls → CollectionView animates → Cells render          │
│                         │                                        │
│                         ▼                                        │
│              ┌─────────────────────┐                            │
│              │ Performance Tracker │  ← Watches everything       │
│              │   (runs silently)   │                            │
│              └─────────────────────┘                            │
│                         │                                        │
│                         ▼                                        │
│   Frame took 52ms? → Capture full breakdown → Store for report   │
│   Frame took 14ms? → Just count it → Move on                    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                          │
                          ▼
              ┌─────────────────────┐
              │   Console Output    │
              │   "Frame 47 dropped │
              │    because pool     │
              │    ran out"         │
              └─────────────────────┘
```

### Step by Step: What Happens When User Scrolls

#### 1. User Presses Down on Remote

```
Remote → Hosanna receives key → CollectionView starts animating
```

#### 2. Every Frame (60 times per second on Web, 30 on Roku)

Hosanna already calls `_tick()` every frame to update animations. We add timing:

```
Frame starts
  │
  ├─ Timer starts: "How long will this frame take?"
  │
  ├─ Animation code runs (move rows, update positions)
  │   │
  │   ├─ New row enters screen
  │   │   │
  │   │   ├─ Need 8 cells for this row
  │   │   │
  │   │   ├─ Ask InstancePool: "Give me a DynamicCell"
  │   │   │   └─ Pool says: "I have one!" (HIT) or "I need to create one" (MISS)
  │   │   │
  │   │   └─ Configure each cell with data
  │   │
  │   └─ Old row exits screen
  │       └─ Return cells to pool for reuse
  │
  ├─ Timer stops: "Frame took 52ms"
  │
  └─ 52ms > 16ms? → THIS IS A SLOW FRAME → Save the breakdown
```

#### 3. Slow Frame Detected

When a frame takes too long, we save WHAT happened during that frame:

```
Slow Frame #47 Breakdown:
├─ _tick                        2ms   (normal)
├─ animateBetweenIndices        3ms   (normal)
└─ onEnterScreen               38ms   ← PROBLEM HERE
    ├─ configureCell (x12)     25ms   ← 12 cells is a lot
    │   └─ poolGet MISS (x8)   10ms   ← Pool ran out!
    └─ applyDataMap             3ms   (normal)
```

#### 4. At End of Test (or When You Ask)

Print the report:

```
═══════════════════════════════════════════════════════════════
HOSANNA PERFORMANCE REPORT
═══════════════════════════════════════════════════════════════

SUMMARY
  Total Frames:    312
  Dropped Frames:  3 (1%)

PROBLEM DETECTED
  Frame 47 took 52ms

  WHY: New row needed 12 cells, but pool only had 4.
       8 new cells had to be created during animation.

  FIX: Increase DynamicCell pool size from 10 to 25
       In your app init: instancePool.prepopulate('DynamicCell', 25)

═══════════════════════════════════════════════════════════════
```

### Where Does The Code Go?

We add small timing hooks to existing Hosanna code:

#### In CollectionView._tick() (already runs every frame)

```typescript
// BEFORE (current code)
_tick(delta: number): void {
  this.animateBetweenIndices(delta);
}

// AFTER (with performance tracking)
_tick(delta: number): void {
  if (__DEV__) perf.startFrame();      // ← Start timer

  this.animateBetweenIndices(delta);   // ← Same code as before

  if (__DEV__) perf.endFrame();        // ← Stop timer, check if slow
}
```

#### In InstancePool.get() (already runs when getting cells)

```typescript
// BEFORE
get(className) {
  let item = this.pool[className].pop();
  if (!item) {
    item = new clazz();  // Create new one
  }
  return item;
}

// AFTER
get(className) {
  let item = this.pool[className].pop();
  const wasInPool = item !== undefined;

  if (__DEV__) perf.event('poolGet', {
    key: className,
    hit: wasInPool  // ← Track if we reused or created
  });

  if (!item) {
    item = new clazz();
  }
  return item;
}
```

### What `__DEV__` Means

```typescript
if (__DEV__) {
  // This code only runs during development
  // In production builds, it's completely removed
}
```

- **Development build:** Performance tracking runs, you see reports
- **Production build:** Zero overhead, code doesn't exist

### On Roku: How Timing Works

Roku has `roTimespan` which gives millisecond precision:

```brightscript
' Start timing
timer = CreateObject("roTimespan")
timer.Mark()

' ... do some work ...

' How long did it take?
elapsed = timer.TotalMilliseconds()  ' e.g., 45
```

We also check memory pressure:

```brightscript
deviceInfo = CreateObject("roDeviceInfo")
memoryLevel = deviceInfo.GetGeneralMemoryLevel()
' Returns: "normal", "low", or "critical"
```

If memory is "low" and frames start dropping, the report tells you:

```
PROBLEM: Frame drops correlate with low memory
FIX: Reduce pool sizes or optimize asset loading
```

### The Flow in Plain English

1. **App runs normally** - User doesn't notice anything different

2. **Behind the scenes** - Every frame, we check:
   - How long did it take?
   - Did pools have enough items?
   - Is memory running low?

3. **If frame is slow** - We record exactly what happened:
   - Which function took the longest?
   - How many pool misses?
   - What was being rendered?

4. **When you want the report** - Console shows:
   - Which frames dropped
   - WHY they dropped (the breakdown)
   - HOW TO FIX (specific recommendation)

5. **For CI/automated testing** - JSON output:
   - Compare against baseline
   - Fail build if performance regressed

### Real Example

**Scenario:** App stutters when scrolling to "Documentaries" row

**Without our system:**
```
"It feels slow sometimes" 🤷
```

**With our system:**
```
Frame 47: 52ms (DROPPED)
├─ onEnterScreen took 38ms
│   └─ 12 cells configured
│       └─ 8 pool misses (DynamicCell)
│
DIAGNOSIS: Pool exhausted during row transition
FIX: instancePool.prepopulate('DynamicCell', DynamicCell, 25)
```

Now you know exactly what to fix.

### Quick Summary

| What | How |
|------|-----|
| **When does it run?** | Every frame, silently |
| **What does it measure?** | Frame time, pool usage, memory |
| **When does it log?** | Only when frames are slow |
| **What does it tell you?** | What caused the problem + how to fix |
| **Production impact?** | Zero - code is removed |
| **Works on Roku?** | Yes, uses native roTimespan API |

---

## Table of Contents

1. [Goals](#goals)
2. [Why CollectionView Is Performant Today](#why-collectionview-is-performant-today)
3. [Architecture](#architecture)
4. [Scoped Timing Implementation](#scoped-timing-implementation)
5. [Diagnosis Patterns](#diagnosis-patterns)
6. [Instrumentation Points](#instrumentation-points)
7. [Output Formats](#output-formats)
8. [Compile-Out Strategy](#compile-out-strategy)
9. [CI Integration](#ci-integration)
10. [Roku Integration](#roku-integration)
11. [Implementation Order](#implementation-order)
12. [Files to Create/Modify](#files-to-createmodify)
13. [Design Principles](#design-principles)

---

## Goals

1. **Detect frame drops** and identify root causes
2. **Track pool health** (hit rates, exhaustion)
3. **Provide actionable fixes** without complex tools like Perfetto
4. **Low overhead** - compile out in production, capture detail only for slow frames
5. **Roku and browser emulation** - shared timing contract
6. **Agent-friendly** - JSON output for automated analysis

---

## Why CollectionView Is Performant Today

### 1. Two-Level Virtualization

```
Vertical (rows):  Only rows in viewport + 1 buffer row are rendered
                  Binary search O(log n) to find first visible row
                  onEnterScreen() / onExitScreen() lifecycle

Horizontal (cells): Only visible cells + 2 buffer cells per row
                    Linear calculation O(1) per row
                    Cells recycled as user scrolls
```

**Result:** A 100-row, 20-cells-per-row grid (2000 total items) only renders ~30-50 cells at any time.

### 2. Object Pooling (Zero Allocation During Scroll)

```
InstancePool → DynamicCell, HorizontalRow, GridRow
NodePool     → ISGNLabel, ISGNRectangle, ISGNGroup, ISGNPoster

Pattern: get() returns pooled item OR creates new
         release() returns item to pool
         prepopulate() pre-creates items at startup
```

**Result:** During scrolling, no `new` allocations occur - items are recycled.

### 3. Time-Based Animation with Input Queuing

```
_tick(delta) called every frame
  → accumulates time, interpolates position
  → easing: 1 - (1 - t)^2.5 (ease-out cubic)
  → key presses queued during animation, replayed after
```

**Result:** Smooth 200ms animations even with rapid key presses.

---

## Architecture

### Core Components

```
┌─────────────────────────────────────────────────────────────────┐
│                    PerformanceCollector                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │ ScopedTimer │  │  EventLog   │  │  Analyzer   │              │
│  │             │  │             │  │             │              │
│  │ startFrame()│  │ slowFrames[]│  │ diagnose()  │              │
│  │ startScope()│  │ events[]    │  │ recommend() │              │
│  │ event()     │  │             │  │             │              │
│  └─────────────┘  └─────────────┘  └─────────────┘              │
│                           │                                      │
│                           ▼                                      │
│               ┌─────────────────────┐                           │
│               │   ReportGenerator   │                           │
│               │                     │                           │
│               │ toASCII()           │                           │
│               │ toJSON()            │                           │
│               └─────────────────────┘                           │
└─────────────────────────────────────────────────────────────────┘
```

### Capture Strategy: Slow Frames Only

- Normal frames (≤16ms): increment counters only (~0.001ms overhead)
- Slow frames (>16ms): capture full scope breakdown with nested timing
- Keeps logs manageable, overhead minimal

---

## Scoped Timing Implementation

### How Nested Timers Work

```typescript
class ScopedTimer {
  private stack: Scope[] = [];
  private currentFrame: FrameRecord | null = null;
  private frameCount = 0;
  private slowFrames: FrameRecord[] = [];
  private stats = { normalFrames: 0, totalDuration: 0 };

  startFrame(): FrameHandle {
    const frame: FrameRecord = {
      index: this.frameCount++,
      startTime: HsDate.now(),
      rootScope: null,
      events: []
    };
    this.currentFrame = frame;
    return {
      end: () => this.endFrame(frame)
    };
  }

  startScope(name: string): ScopeHandle {
    const scope: Scope = {
      name,
      startTime: HsDate.now(),
      duration: 0,
      children: [],
      parent: this.stack[this.stack.length - 1] || null
    };

    // Attach to parent or root
    if (scope.parent) {
      scope.parent.children.push(scope);
    } else if (this.currentFrame) {
      this.currentFrame.rootScope = scope;
    }

    this.stack.push(scope);

    return {
      end: () => {
        scope.duration = HsDate.now() - scope.startTime;
        this.stack.pop();
      }
    };
  }

  event(name: string, data: Record<string, unknown>): void {
    if (!this.currentFrame) return;
    this.currentFrame.events.push({
      name,
      time: HsDate.now() - this.currentFrame.startTime,
      scope: this.stack.map(s => s.name).join(' > '),
      data
    });
  }

  private endFrame(frame: FrameRecord): void {
    frame.duration = HsDate.now() - frame.startTime;

    // Only capture detail for slow frames
    if (frame.duration > 16) {
      this.slowFrames.push(frame);
    } else {
      // Just update counters
      this.stats.normalFrames++;
      this.stats.totalDuration += frame.duration;
    }

    this.currentFrame = null;
  }
}
```

### Memory Structure During Frame

```
Frame 47:
  ├─ rootScope: { name: "_tick", duration: 52ms, children: [...] }
  │     ├─ child: { name: "animateBetweenIndices", duration: 3ms }
  │     └─ child: { name: "onEnterScreen", duration: 38ms, children: [...] }
  │           ├─ child: { name: "configureCell", duration: 25ms }
  │           └─ child: { name: "configureCell", duration: 8ms }
  └─ events: [
       { name: "poolGet", time: 5ms, scope: "_tick > onEnterScreen > configureCell", data: { hit: false } },
       { name: "poolGet", time: 8ms, scope: "_tick > onEnterScreen > configureCell", data: { hit: false } },
       ...
     ]
```

---

## Animation Tracking

### How Animation Works in CollectionView

```
┌─────────────────────────────────────────────────────────────────┐
│                     Animation Flow                               │
│                                                                  │
│   User presses Down                                              │
│         │                                                        │
│         ▼                                                        │
│   CollectionViewInteractions.addInteraction()                    │
│         │                                                        │
│         ├─ If already animating → Queue the key                 │
│         └─ If idle → Start animation                            │
│                │                                                 │
│                ▼                                                 │
│   TimerService calls _tick(delta) every frame                   │
│         │                                                        │
│         ▼                                                        │
│   animateBetweenIndices(delta)                                  │
│         │                                                        │
│         ├─ Calculate elapsed time                               │
│         ├─ Apply easing: t = 1 - (1 - progress)^2.5             │
│         ├─ Interpolate position                                 │
│         └─ Update currentScrollPosition                         │
│                │                                                 │
│                ▼                                                 │
│   When progress reaches 1.0 → Animation complete                │
│         │                                                        │
│         ├─ Check queue for next key                             │
│         └─ Either start next animation or become idle            │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### Animation Performance Problems

| Problem | Symptoms | Root Cause |
|---------|----------|------------|
| **Stutter** | Animation jerks/hesitates | Frame drop during animation |
| **Jump** | Position jumps suddenly | Missing frames or time accumulation error |
| **Stuck** | Animation doesn't complete | Timer lost, `isAnimating` stuck true |
| **Lag** | Delayed response to keys | Queue too deep, not draining |
| **Overlap** | Visual artifacts | Multiple animations conflicting |

### What We Track for Animation

#### 1. Animation Lifecycle

```typescript
// Start of animation
perf.event('animationStart', {
  viewId: this.id,
  from: { row: fromRow, cell: fromCell },
  to: { row: toRow, cell: toCell },
  duration: this.baseAnimationDuration
});

// Each tick during animation
perf.event('animationTick', {
  progress: currentProgress,  // 0.0 to 1.0
  elapsed: elapsedMs,
  delta: delta,               // Frame delta (should be ~16ms or ~33ms)
  position: currentScrollPosition
});

// Animation completion
perf.event('animationComplete', {
  actualDuration: elapsedMs,   // Compare to expected
  expectedDuration: this.baseAnimationDuration,
  wasInterrupted: timeLeftFromPrevious > 0
});
```

#### 2. Frame Delta Consistency

```
Expected: delta ≈ 16ms (60fps) or ≈ 33ms (30fps on Roku)

Good animation (smooth):
  Frame 1: delta = 16ms
  Frame 2: delta = 17ms
  Frame 3: delta = 16ms

Bad animation (stuttering):
  Frame 1: delta = 16ms
  Frame 2: delta = 45ms  ← PROBLEM: something blocked
  Frame 3: delta = 16ms
```

#### 3. Input Queue Monitoring

```typescript
perf.event('inputQueued', {
  key: keyName,
  queueDepth: this.interactions.queue.length,
  isAnimating: this.isAnimating
});

// Warn if queue grows too deep
if (queueDepth > 3) {
  perf.event('queueBacklog', {
    depth: queueDepth,
    oldestKeyAge: Date.now() - oldestKey.timestamp
  });
}
```

#### 4. Animation Interruption Detection

```typescript
// When starting new animation before previous finished
if (this.timeLeftFromPreviousAnimation > 0) {
  perf.event('animationInterrupted', {
    remainingProgress: this.timeLeftFromPreviousAnimation / this.baseAnimationDuration,
    cause: 'new_key_pressed'
  });
}
```

#### 5. Stuck Animation Detection

```typescript
// In _tick(), check for stuck state
if (this.isAnimating && this.currentTimeToNextRow === 0 && this.delta === 0) {
  perf.event('animationStuck', {
    isAnimating: true,
    currentTimeToNextRow: 0,
    lastDelta: this.lastDelta
  });
}
```

### Animation Instrumentation Points

```typescript
// ═══════════════════════════════════════════════════════════════
// CollectionView.ts - animateBetweenIndices
// ═══════════════════════════════════════════════════════════════

private animateBetweenIndices(delta: number): void {
  if (__DEV__) {
    perf.event('animationTick', {
      delta,
      isAnimating: this.isAnimating,
      progress: this.currentTimeToNextRow / this.baseAnimationDuration,
      targetRow: this.targetIndices[0],
      currentRow: this.focusedIndices[0]
    });
  }

  // ... existing animation code ...

  if (animationComplete) {
    if (__DEV__) {
      perf.event('animationComplete', {
        actualDuration: this.currentTimeToNextRow,
        expectedDuration: this.baseAnimationDuration
      });
    }
  }
}


// ═══════════════════════════════════════════════════════════════
// CollectionViewInteractions.ts - addInteraction
// ═══════════════════════════════════════════════════════════════

addInteraction(key: Key, direction: number): void {
  if (__DEV__) {
    perf.event('inputQueued', {
      key: Key[key],
      direction,
      queueDepth: this.queue.length,
      isAnimating: this.owner.isAnimating
    });
  }

  // ... existing queue logic ...
}


// ═══════════════════════════════════════════════════════════════
// BaseCollectionViewRow.ts - animateBetweenIndexesUsingTime
// ═══════════════════════════════════════════════════════════════

animateBetweenIndexesUsingTime(event: CellAnimationEvent): void {
  if (__DEV__) {
    perf.event('cellAnimationTick', {
      rowIndex: this.rowIndex,
      fromCell: event.fromIndex,
      toCell: event.toIndex,
      progress: event.progress
    });
  }

  // ... existing cell animation code ...
}
```

### Animation Report Section

```
ANIMATION ANALYSIS
──────────────────

Animation Summary:
  Total Animations:    25
  Completed:           22 (88%)
  Interrupted:          3 (12%)
  Avg Duration:        198ms (expected: 200ms) ✓

Frame Delta Consistency:
  Avg Delta:          16.8ms ✓
  Max Delta:          52ms ⚠️
  Delta Jitter:        4.2ms (acceptable < 5ms)

Input Queue:
  Max Depth:           2 keys ✓
  Avg Response Time:   45ms ✓
  Backlog Events:      0 ✓

PROBLEMS DETECTED:

  Animation #8 (Frame 47-59):
  ├─ Frame 52: delta=52ms (3x expected)
  │            Concurrent: onEnterScreen with 12 cell configs
  │
  └─ CAUSE: New row entered during animation, causing frame drop
     FIX: Pre-load adjacent rows OR reduce cells per row

  Animation #17 (Frame 134-146):
  ├─ Interrupted at 65% progress
  │            User pressed key before animation finished
  │
  └─ INFO: This is normal fast-scrolling behavior (not a bug)

STUCK ANIMATION CHECK:
  ✓ No stuck animations detected
  ✓ All timers properly registered/unregistered
```

### Animation Diagnosis Patterns

| Pattern | Detection | Cause | Fix |
|---------|-----------|-------|-----|
| `animation_stutter` | delta > 2x avg during `isAnimating` | Frame blocked by other work | Profile blocking scope |
| `animation_stuck` | `isAnimating: true` + `currentTimeToNextRow: 0` for > 500ms | Timer lost | Re-register tickable |
| `animation_jump` | Position change > expected for delta | Time accumulation error | Check delta handling |
| `input_lag` | Queue depth > 3 or response > 200ms | Animation taking too long | Reduce animation duration |
| `interrupted_often` | > 20% animations interrupted | User scrolling faster than animations | Use `fastScrollDuration` |

```typescript
function diagnoseAnimation(events: PerfEvent[]): AnimationDiagnosis[] {
  const diagnoses: AnimationDiagnosis[] = [];

  // Check for stutters
  const ticks = events.filter(e => e.name === 'animationTick');
  const avgDelta = average(ticks.map(t => t.data.delta));

  for (const tick of ticks) {
    if (tick.data.delta > avgDelta * 2) {
      diagnoses.push({
        pattern: 'animation_stutter',
        frame: tick.frame,
        detail: `Delta ${tick.data.delta}ms, expected ~${avgDelta}ms`,
        concurrent: findConcurrentWork(tick.frame, events)
      });
    }
  }

  // Check for stuck animations
  const starts = events.filter(e => e.name === 'animationStart');
  const completes = events.filter(e => e.name === 'animationComplete');

  if (starts.length > completes.length + 1) {
    diagnoses.push({
      pattern: 'animation_stuck',
      detail: `${starts.length - completes.length} animations never completed`
    });
  }

  // Check input queue backlog
  const queueEvents = events.filter(e => e.name === 'inputQueued');
  const maxDepth = Math.max(...queueEvents.map(e => e.data.queueDepth));

  if (maxDepth > 3) {
    diagnoses.push({
      pattern: 'input_lag',
      detail: `Queue reached ${maxDepth} pending keys`,
      fix: 'Consider reducing baseAnimationDuration or enabling fast scroll'
    });
  }

  return diagnoses;
}
```

---

## Re-Rendering Tracking

### How Re-Rendering Works in Hosanna

```
┌─────────────────────────────────────────────────────────────────┐
│                     View Render Cycle                            │
│                                                                  │
│   @state property changes                                        │
│         │                                                        │
│         ▼                                                        │
│   setState({ prop: newValue })                                   │
│         │                                                        │
│         ▼                                                        │
│   View marked "dirty"                                            │
│         │                                                        │
│         ▼                                                        │
│   ViewManager schedules rebuild                                  │
│         │                                                        │
│         ▼                                                        │
│   getViews() called ← EXPENSIVE! Rebuilds entire view tree      │
│         │                                                        │
│         ▼                                                        │
│   onStateChanged() called                                        │
│         │                                                        │
│         ▼                                                        │
│   Renderer updates (SGNodes)                                     │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

### What Causes Re-Renders

| Trigger | Cost | Example |
|---------|------|---------|
| `@state` property change | Full `getViews()` rebuild | `this.selectedIndex = 5` |
| `setState()` call | Full rebuild | `this.setState({ loading: true })` |
| `@layoutState` change | Layout recalc + rebuild | `this.width = 500` |
| Parent re-renders | Children may rebuild | Parent `@state` changes |

### The Problem: Re-Render During Animation

```typescript
// BAD - causes stutter during scroll
onKeyEvent(event) {
  this.highlightedIndex = newIndex;  // @state → triggers rebuild
  // Frame drops because getViews() runs during animation
}

// GOOD - no rebuild, direct update
onKeyEvent(event) {
  this._highlightedIndex = newIndex;  // private field, no rebuild
  const cell = this.getSubView('cell_' + newIndex);
  cell.viewStatus = ViewStatus.Focused;  // direct property update
}
```

### What We Track for Re-Rendering

#### 1. setState Calls

```typescript
perf.event('setState', {
  viewId: this.id,
  viewType: this.constructor.name,
  changedKeys: Object.keys(changes),
  duringAnimation: this.isAnimating,  // ← RED FLAG if true
});
```

#### 2. getViews() Calls

```typescript
perf.startScope('getViews');
const views = this.getViews();
perf.endScope();  // Records duration
// If getViews takes > 5ms, that's suspicious
```

#### 3. Render Count Per View

```json
{
  "renderCounts": {
    "HomeScreen": 2,
    "SideMenu": 47,
    "CollectionView": 1,
    "CategoryRow": 156
  }
}
```

#### 4. Cascade Detection

When parent rebuilds, children rebuild too:

```
HomeScreen.setState()
  └─ triggers getViews()
      ├─ SideMenu rebuilds (unnecessary!)
      ├─ TopBar rebuilds (unnecessary!)
      └─ ContentArea rebuilds (unnecessary!)

DIAGNOSIS: setState on HomeScreen caused 4 view rebuilds
FIX: Move state to ContentArea, or use direct property updates
```

### Re-Render Instrumentation Points

```typescript
// ═══════════════════════════════════════════════════════════════
// BaseView.ts - setState method
// ═══════════════════════════════════════════════════════════════

setState(changes: Partial<State>): void {
  if (__DEV__) {
    perf.event('setState', {
      viewId: this.id,
      viewType: this.constructor.name,
      keys: Object.keys(changes),
      duringAnimation: this.isAnimating || false
    });

    // Warn if setState during animation
    if (this.isAnimating) {
      console.warn(`[PERF] setState during animation in ${this.id}`);
    }
  }

  // ... existing setState logic
}


// ═══════════════════════════════════════════════════════════════
// BaseView.ts - getViews method
// ═══════════════════════════════════════════════════════════════

protected getViews(): ViewStruct[] {
  if (__DEV__) {
    var scope = perf.startScope('getViews');
    perf.event('viewRebuild', { viewId: this.id });
    this._renderCount = (this._renderCount || 0) + 1;
  }

  const views = this.buildViews();

  if (__DEV__) scope.end();

  return views;
}


// ═══════════════════════════════════════════════════════════════
// ViewManager.ts - processUpdates
// ═══════════════════════════════════════════════════════════════

processUpdates(): void {
  if (__DEV__) var scope = perf.startScope('ViewManager.processUpdates');

  for (const view of this.dirtyViews) {
    if (__DEV__) perf.event('processDirtyView', { viewId: view.id });
    view.rebuild();
  }

  if (__DEV__) scope.end();
}
```

### Re-Render Report Section

```
RE-RENDER ANALYSIS
──────────────────

Render Counts (this session):
  HomeScreen        2 renders    ✓ normal
  SideMenu         47 renders    ⚠️ excessive
  CollectionView    1 render     ✓ normal
  CategoryRow     156 renders    🚨 problem

setState During Animation:
  3 occurrences detected

  ├─ Frame 89: HomeScreen.setState({ selectedIndex: 5 })
  │            Called from: onKeyEvent (HomeScreen.ts:234)
  │
  ├─ Frame 112: SideMenu.setState({ expanded: true })
  │             Called from: onFocus (SideMenu.ts:89)
  │
  └─ Frame 145: CategoryRow.setState({ highlighted: true })
                Called from: onFocusedChildChange (CategoryRow.ts:156)

RECOMMENDATIONS:
  1. SideMenu: 47 renders is excessive
     → Check if parent is triggering unnecessary rebuilds
     → Consider memoization or shouldUpdate optimization

  2. CategoryRow: 156 renders indicates a loop
     → Likely setState in onFocusedChildChange or onStateChanged
     → Use private fields instead of @state for focus tracking

  3. setState during animation (3 occurrences)
     → Move these to use direct property updates
     → See "Avoiding setState in Handlers" pattern
```

### Slow Frame with Re-Render Breakdown

```
▼ FRAME 89 ──────────────────────────────────────── 45ms (DROPPED)
  │
  ├─ _tick                           2ms  ██
  ├─ onKeyEvent                      3ms  ███
  │   └─ setState                    1ms  █  ← TRIGGERED REBUILD
  │
  └─ ViewManager.processUpdates     38ms  ██████████████████████████████████████ ⚠️
      └─ HomeScreen.getViews()      35ms  ███████████████████████████████████
          ├─ SideMenu.getViews()    12ms  ████████████
          ├─ TopBar.getViews()       8ms  ████████
          └─ ContentArea.getViews() 15ms  ███████████████

  CAUSE: setState in onKeyEvent triggered full view tree rebuild
  FIX: Use private field + direct property update instead of @state

  EXAMPLE:
    // Instead of:
    this.selectedIndex = newIndex;  // @state

    // Do this:
    this._selectedIndex = newIndex;  // private
    this.getSubView('item_' + newIndex).viewStatus = ViewStatus.Focused;
```

### Common Re-Render Fixes

| Problem | Fix |
|---------|-----|
| setState in onKeyEvent | Use private field + direct update |
| setState in onFocus/onBlur | Update viewStatus directly |
| setState in onFocusedChildChange | Use getSubView + property update |
| Parent setState rebuilds children | Move state closer to where it's used |
| Render loop (100+ renders) | Check onStateChanged for setState calls |

---

## Diagnosis Patterns

### Pattern Detection Table

| Pattern ID | Detection Logic | Cause | Auto-Fix Suggestion |
|------------|-----------------|-------|---------------------|
| `pool_exhausted` | `poolGet.miss > 5` in one frame | Pool too small | `prepopulate(key, currentCount * 2)` |
| `setState_in_handler` | `setState` scope inside `onKeyEvent` | Full rebuild on keypress | Use private field + direct update |
| `too_many_cells` | `configureCell.count > 10` in one frame | Row has too many visible cells | Reduce `cellsPerRow` or viewport |
| `fragment_cache_miss` | `fragmentCreate` event in slow frame | Style not pre-warmed | Add to fragment warmup list |
| `animation_stutter` | Frame gaps > 50ms during `isAnimating` | Main thread blocked | Find blocking scope |
| `layout_thrash` | `calculateVisibleCells > 3` calls per frame | Redundant calculations | Debounce or cache |

### Detection Code

```typescript
function diagnoseSlowFrame(frame: FrameRecord): Diagnosis {
  const events = frame.events;
  const scopes = flattenScopes(frame.rootScope);

  // Check pool exhaustion
  const poolMisses = events.filter(e => e.name === 'poolGet' && !e.data.hit);
  if (poolMisses.length > 5) {
    const byKey = groupBy(poolMisses, e => e.data.key);
    const worstKey = maxBy(Object.entries(byKey), ([_, misses]) => misses.length);
    return {
      cause: 'pool_exhausted',
      detail: `${worstKey[0]} had ${worstKey[1].length} misses`,
      fix: `Increase ${worstKey[0]} prepopulate to ${worstKey[1].length * 2}`,
      scope: poolMisses[0].scope
    };
  }

  // Check setState in handler
  const keyEventScope = scopes.find(s => s.name === 'onKeyEvent');
  if (keyEventScope) {
    const setStateChild = keyEventScope.children.find(c => c.name === 'setState');
    if (setStateChild && setStateChild.duration > 10) {
      return {
        cause: 'setState_in_handler',
        detail: `setState took ${setStateChild.duration}ms inside onKeyEvent`,
        fix: 'Use private field + getSubView().property = value instead of @state',
        scope: 'onKeyEvent > setState'
      };
    }
  }

  // Check too many cells
  const cellConfigures = events.filter(e => e.name === 'cellConfigure');
  if (cellConfigures.length > 10) {
    return {
      cause: 'too_many_cells',
      detail: `${cellConfigures.length} cells configured in one frame`,
      fix: 'Reduce visible cells per row or split row entry across frames',
      scope: 'onEnterScreen > configureCell'
    };
  }

  // Default: find slowest scope
  const slowest = maxBy(scopes, s => s.duration);
  return {
    cause: 'slow_scope',
    detail: `${slowest.name} took ${slowest.duration}ms`,
    fix: 'Profile this scope for optimization',
    scope: getFullScopePath(slowest)
  };
}
```

---

## Instrumentation Points

### Exact Locations in Code

```typescript
// ═══════════════════════════════════════════════════════════════
// CollectionView.ts - Line ~1416
// ═══════════════════════════════════════════════════════════════

_tick(delta: number): void {
  if (__DEV__) var frame = perf.startFrame();  // ← FRAME START

  if (this.isContentSet) {
    if (this.targetIndices[0] !== this.startIndices[0] || ...) {
      if (__DEV__) var anim = perf.startScope('animateBetweenIndices');
      this.animateBetweenIndices(delta);
      if (__DEV__) anim.end();
    }
  }

  if (__DEV__) frame.end();  // ← FRAME END (captures if slow)
}

// Line ~1874
private updateRowVisibility(): void {
  for (let rowIndex = 0; rowIndex < rowsLength; rowIndex++) {
    if (rowIndex >= firstVisible && rowIndex <= lastVisible) {
      if (!row.isOnScreen && !row.isHidden) {
        if (__DEV__) var scope = perf.startScope('onEnterScreen');
        if (__DEV__) perf.event('rowEnter', { rowIndex });
        row.onEnterScreen();  // ← This triggers cell creation
        if (__DEV__) scope.end();
      }
    } else {
      if (row.isOnScreen && !row.isSticky) {
        if (__DEV__) perf.event('rowExit', { rowIndex });
        row.onExitScreen();
      }
    }
  }
}


// ═══════════════════════════════════════════════════════════════
// BaseCollectionViewLayout.ts - Line ~478
// ═══════════════════════════════════════════════════════════════

calculateVisibleCells(virtualPosition: number, ...): void {
  if (__DEV__) var scope = perf.startScope('calculateVisibleCells');
  if (__DEV__) perf.event('visibleCellsCalc', {
    first: firstVisibleCellIndex,
    last: lastVisibleCellIndex
  });

  for (let i = firstVisibleCellIndex; i <= lastVisibleCellIndex; i++) {
    if (__DEV__) var cellScope = perf.startScope('configureCell');
    const cell = this.configureCell(i, content.items[i]);
    if (__DEV__) cellScope.end();
  }

  if (__DEV__) scope.end();
}


// ═══════════════════════════════════════════════════════════════
// InstancePool.ts - Line ~36
// ═══════════════════════════════════════════════════════════════

get<T extends IReusable>(className: string, clazz?: new () => T): T {
  let item = this.pool[className].pop();
  const isHit = item !== undefined;

  if (__DEV__) perf.event('poolGet', {
    pool: 'instance',
    key: className,
    hit: isHit
  });

  if (!item) {
    item = new clazz!();
  }
  // ...
}

// Line ~83
release<T extends IReusable>(item: T): void {
  if (__DEV__) perf.event('poolRelease', {
    pool: 'instance',
    key: item._cacheKey
  });
  // ...
}


// ═══════════════════════════════════════════════════════════════
// NodePool.ts - Line ~119
// ═══════════════════════════════════════════════════════════════

get<T extends ISGNNode>(componentType: string, ...): T {
  let node = this.pool[componentType].pop();
  const isHit = node !== undefined;

  if (__DEV__) perf.event('poolGet', {
    pool: 'node',
    key: componentType,
    hit: isHit
  });

  if (!node) {
    node = this.holder.createChild(componentType);
  }
  // ...
}

// Line ~149
release(node: ISGNNode): void {
  if (__DEV__) perf.event('poolRelease', {
    pool: 'node',
    key: node.subtype()
  });
  // ...
}
```

---

## Output Formats

### 1. ASCII Report (Human-Readable)

Printed to console, works in SSH, CI logs, Roku debug console.

```
╔══════════════════════════════════════════════════════════════════╗
║  HOSANNA PERFORMANCE REPORT                                      ║
║  Session: perf_1711612800_a3f2 | Duration: 5.2s | Frames: 312   ║
╚══════════════════════════════════════════════════════════════════╝

SUMMARY
───────
  Total Frames:    312
  Avg Frame Time:  14.8ms ✓
  Dropped (60fps): 3 frames (1.0%)
  Dropped (30fps): 0 frames ✓

POOL HEALTH
───────────
  DynamicCell:    95.2% hit rate (478 hits, 24 misses) ✓
  HorizontalRow:  100% hit rate (12 hits, 0 misses) ✓
  Group (nodes):  88.1% hit rate (156 hits, 21 misses) ⚠️

SLOW FRAMES (3)
───────────────

▼ FRAME 47 ──────────────────────────────────────── 52ms (DROPPED)
  │
  ├─ _tick                           2ms  ██
  ├─ animateBetweenIndices           3ms  ███
  ├─ onEnterScreen                  38ms  ██████████████████████████████████████ ⚠️
  │   ├─ configureCell (x12)        25ms  █████████████████████████
  │   │   └─ poolGet MISS (x8)      10ms  ██████████ ← POOL EXHAUSTED
  │   └─ applyDataMap                3ms  ███
  └─ focusManager.render             2ms  ██

  CAUSE: New row entered with 12 cells, pool had only 4 available
  FIX:   Increase DynamicCell prepopulate from 10 to 25

▼ FRAME 89 ──────────────────────────────────────── 28ms (DROPPED)
  │
  ├─ _tick                           2ms  ██
  └─ onKeyEvent                     24ms  ████████████████████████ ⚠️
      └─ setState                   22ms  ██████████████████████

  CAUSE: setState triggered full view rebuild
  FIX:   Avoid @state mutation in key handler, use direct property update

▼ FRAME 201 ─────────────────────────────────────── 19ms (DROPPED)
  │
  └─ calculateVisibleCells          17ms  █████████████████ ⚠️
      └─ getViewFragmentByStyleKey  15ms  ███████████████

  CAUSE: View fragment cache miss, new fragment created
  FIX:   Pre-warm fragment cache for this cell style

RECOMMENDATIONS
───────────────
  1. Increase pool prepopulate: DynamicCell 10 → 25
  2. Avoid setState in onKeyEvent handlers
  3. Pre-warm view fragments during app init

[PERF_BASELINE] {"sessionId":"perf_1711612800_a3f2",...}
```

### 2. JSON Output (For Agents & CI)

Structured data for automated analysis and baseline comparison.

```json
{
  "sessionId": "perf_1711612800_a3f2",
  "durationMs": 5200,
  "summary": {
    "totalFrames": 312,
    "avgFrameMs": 14.8,
    "droppedFrames60fps": 3,
    "droppedFrames30fps": 0,
    "poolHitRates": {
      "DynamicCell": 0.952,
      "HorizontalRow": 1.0,
      "Group": 0.881
    }
  },
  "slowFrames": [
    {
      "index": 47,
      "durationMs": 52,
      "breakdown": [
        { "scope": "onEnterScreen", "ms": 38, "children": [
          { "scope": "configureCell", "ms": 25, "count": 12 },
          { "scope": "poolGet", "ms": 10, "misses": 8 }
        ]}
      ],
      "diagnosis": {
        "cause": "pool_exhausted",
        "detail": "DynamicCell pool had 4, needed 12",
        "fix": "Increase DynamicCell prepopulate to 25"
      }
    }
  ],
  "recommendations": [
    { "priority": 1, "action": "increase_pool", "target": "DynamicCell", "from": 10, "to": 25 },
    { "priority": 2, "action": "avoid_setState", "location": "onKeyEvent" }
  ]
}
```

---

## Compile-Out Strategy

### How `__DEV__` Works

```typescript
// In build config (vite/webpack/transpiler):
// __DEV__ is replaced with `true` or `false` at build time

// Development build:
if (true) perf.startScope('test');  // Kept

// Production build:
if (false) perf.startScope('test');  // Tree-shaken away
```

### Verification That Code Is Removed

```bash
# Check production bundle for perf calls
grep -c "startScope\|startFrame\|perf\." dist/production/bundle.js
# Should return 0
```

### Alternative: Conditional Export

```typescript
// PerformanceCollector.ts
export const perf: IPerformanceCollector = __DEV__
  ? new PerformanceCollector()
  : {
      // No-op implementation
      startFrame: () => ({ end: () => {} }),
      startScope: () => ({ end: () => {} }),
      event: () => {},
      // ...
    };
```

**Trade-off:**
- `if (__DEV__)` pattern: Zero runtime cost, but verbose
- Conditional export: Cleaner code, but ~0.001ms per no-op call

**Recommendation:** Use `if (__DEV__)` for hot paths (_tick, pools), conditional export for less frequent calls.

### Overhead Analysis

| Mode | Per-Frame Overhead | Memory |
|------|-------------------|--------|
| Disabled (prod) | 0ms | 0 |
| Enabled, normal frame | ~0.01ms | ~2KB |
| Enabled, slow frame | ~0.1ms | ~10KB per slow frame |

---

## CI Integration

### Full Pipeline

```yaml
# .github/workflows/perf-test.yml
name: Performance Regression Test

on:
  pull_request:
    branches: [main]

jobs:
  perf-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Install dependencies
        run: npm ci

      - name: Build (with __DEV__=true for perf)
        run: npm run build:perf

      - name: Run performance test scenario
        run: |
          npm run test:perf 2>&1 | tee perf.log
          # Test scrolls through 100 rows, triggers animations

      - name: Extract baseline
        run: |
          grep '\[PERF_BASELINE\]' perf.log | \
            sed 's/.*\[PERF_BASELINE\] //' > current.json

      - name: Compare against baseline
        run: |
          node scripts/compare-baseline.js \
            perf-baselines/main.json \
            current.json \
            --fail-on-regression

      - name: Upload report on failure
        if: failure()
        uses: actions/upload-artifact@v3
        with:
          name: perf-report
          path: |
            current.json
            perf.log
```

### Comparison Script

```javascript
// scripts/compare-baseline.js
const baseline = require(process.argv[2]);
const current = require(process.argv[3]);

const regressions = [];

// Check frame time regression (>10% increase)
const frameTimeChange = (current.summary.avgFrameMs - baseline.summary.avgFrameMs)
                        / baseline.summary.avgFrameMs;
if (frameTimeChange > 0.10) {
  regressions.push({
    metric: 'avgFrameMs',
    baseline: baseline.summary.avgFrameMs,
    current: current.summary.avgFrameMs,
    change: `+${(frameTimeChange * 100).toFixed(1)}%`
  });
}

// Check dropped frames increase
if (current.summary.droppedFrames60fps > baseline.summary.droppedFrames60fps) {
  regressions.push({
    metric: 'droppedFrames60fps',
    baseline: baseline.summary.droppedFrames60fps,
    current: current.summary.droppedFrames60fps,
    change: `+${current.summary.droppedFrames60fps - baseline.summary.droppedFrames60fps}`
  });
}

// Check pool hit rate decrease (>5% drop)
for (const [pool, rate] of Object.entries(current.summary.poolHitRates)) {
  const baselineRate = baseline.summary.poolHitRates[pool] || 1;
  if (rate < baselineRate - 0.05) {
    regressions.push({
      metric: `${pool} hit rate`,
      baseline: baselineRate,
      current: rate,
      change: `${((rate - baselineRate) * 100).toFixed(1)}%`
    });
  }
}

if (regressions.length > 0) {
  console.error('❌ PERFORMANCE REGRESSION DETECTED');
  console.table(regressions);
  process.exit(1);
} else {
  console.log('✓ No performance regression');
  process.exit(0);
}
```

### Baseline Storage

```
perf-baselines/
  v1.0.0.json
  v1.1.0.json
  main.json       ← Current baseline for PRs
```

---

## Roku Integration

### Roku Rendering Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     Roku Device                              │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐     ┌─────────────────────────────┐   │
│  │  Main Thread    │     │  SceneGraph Render Thread   │   │
│  │  (BrightScript) │     │  (Native C++)               │   │
│  │                 │     │                             │   │
│  │  - TimerService │────▶│  - Node property changes    │   │
│  │  - _tick()      │     │  - Layout calculation       │   │
│  │  - Our code     │     │  - GPU draw calls           │   │
│  │                 │     │  - VSync                    │   │
│  └─────────────────┘     └─────────────────────────────┘   │
│                                      │                      │
│                                      ▼                      │
│                          ┌─────────────────┐               │
│                          │  Display (30fps) │               │
│                          └─────────────────┘               │
└─────────────────────────────────────────────────────────────┘
```

### Available Roku APIs for Performance Monitoring

#### 1. roTimespan (High-Precision Timing)

```brightscript
' Millisecond-precision timing
timer = CreateObject("roTimespan")
timer.Mark()
' ... do work ...
elapsed = timer.TotalMilliseconds()  ' Returns ms since Mark()
```

**Use for:** Measuring scope durations with ms precision.

#### 2. roDeviceInfo (Device State)

```brightscript
deviceInfo = CreateObject("roDeviceInfo")

' Memory pressure level
memLevel = deviceInfo.GetGeneralMemoryLevel()  ' "normal", "low", "critical"

' Display refresh rate setting
autoRefresh = deviceInfo.IsAutoAdjustRefreshRateEnabled()  ' true/false
```

**Use for:** Correlating frame drops with system memory pressure.

#### 3. roAppMemoryMonitor (Memory Events)

```brightscript
' Subscribe to low-memory warnings at custom thresholds
memMonitor = CreateObject("roAppMemoryMonitor")
memMonitor.EnableMemoryWarningEvent(true)
memMonitor.SetMemoryWarningThreshold(85)  ' Warn at 85% memory usage
```

**Use for:** Detecting memory pressure that causes GC pauses.

#### 4. ECP chanperf Command (Roku OS 15.2+)

```bash
# Poll CPU stats via HTTP
curl http://<roku-ip>:8060/query/chanperf

# Response includes:
# <proc-stat>...</proc-stat>  ← Raw Linux /proc/pid/stat data
```

**Use for:** External monitoring of CPU usage during tests.

### What We Measure vs What We Miss

| What We Measure | What We Miss |
|-----------------|--------------|
| BrightScript execution time (roTimespan) | GPU render time |
| Pool allocation delays | Texture upload time |
| Main thread blocking | SceneGraph layout cost |
| Animation calculation time | Actual vsync timing |
| Memory pressure (roDeviceInfo) | Exact memory usage in bytes |
| CPU stats (chanperf) | Per-frame GPU metrics |

### Why Our Measurements Catch Real Problems

| Scenario | Our Measurement | User Experience | Detected? |
|----------|-----------------|-----------------|-----------|
| Pool miss during scroll | `poolGet miss, frame 45ms` | Animation stutters | ✓ YES |
| setState in handler | `setState 30ms in onKeyEvent` | Key response delayed | ✓ YES |
| Too many cells | `configureCell x15` | Scroll hesitates | ✓ YES |
| Memory pressure | `memoryLevel: "low"` | App slows down | ✓ YES |
| GC pause | Frame spike + memory event | Micro-stutter | ✓ YES |
| GPU overload | Not detected | Tearing/artifacts | ✗ NO |

**Key insight:** Most Hosanna apps are 2D (rectangles, text, images). GPU is rarely the bottleneck - our BrightScript code is.

### Roku-Specific Implementation

#### RokuPerfTimer Class

```typescript
// Roku and web timing that uses roTimespan on Roku
class PerfTimer {
  private startTime: number = 0;

  // On Roku: uses roTimespan for ms precision
  // On Web: uses performance.now() or Date.now()
  start(): void {
    if (__ROKU__) {
      this._timespan = CreateObject('roTimespan');
      this._timespan.Mark();
    } else {
      this.startTime = HsDate.now();
    }
  }

  elapsed(): number {
    if (__ROKU__) {
      return this._timespan.TotalMilliseconds();
    } else {
      return HsDate.now() - this.startTime;
    }
  }
}
```

#### Memory Pressure Tracking

```typescript
// Track memory level changes
class MemoryMonitor {
  private lastLevel: string = 'normal';
  private deviceInfo = CreateObject('roDeviceInfo');

  checkMemory(): void {
    const level = this.deviceInfo.GetGeneralMemoryLevel();
    if (level !== this.lastLevel) {
      perf.event('memoryLevelChange', {
        from: this.lastLevel,
        to: level
      });
      this.lastLevel = level;
    }
  }

  getCurrentLevel(): string {
    return this.deviceInfo.GetGeneralMemoryLevel();
  }
}
```

#### Frame Jitter Detection

```typescript
// Detect inconsistent frame pacing (indicates stutter)
function calculateJitter(frameDeltas: number[]): number {
  const avg = frameDeltas.reduce((a, b) => a + b, 0) / frameDeltas.length;
  const variance = frameDeltas.reduce((v, d) => v + Math.pow(d - avg, 2), 0) / frameDeltas.length;
  return Math.sqrt(variance);
}

// In frame end:
const jitter = calculateJitter(this.recentFrames);
if (jitter > 5) {
  // High jitter = inconsistent frame pacing = user perceives stutter
  perf.event('frameJitter', { jitter, avgFrame: avg });
}
```

### ECP chanperf Integration (External Tool)

For CI or external monitoring, poll chanperf during test runs:

```javascript
// scripts/roku-perf-monitor.js
const http = require('http');

async function pollChanperf(rokuIp) {
  const response = await fetch(`http://${rokuIp}:8060/query/chanperf`);
  const xml = await response.text();

  // Parse <proc-stat> field for CPU stats
  const procStat = xml.match(/<proc-stat>(.*?)<\/proc-stat>/)?.[1];

  // Linux /proc/pid/stat fields:
  // Field 14: utime (user mode CPU time)
  // Field 15: stime (kernel mode CPU time)
  const fields = procStat?.split(' ');
  return {
    userCpu: parseInt(fields?.[13] || '0'),
    systemCpu: parseInt(fields?.[14] || '0'),
    timestamp: Date.now()
  };
}

// Poll every 100ms during test
async function monitorPerformance(rokuIp, durationMs) {
  const samples = [];
  const interval = setInterval(async () => {
    samples.push(await pollChanperf(rokuIp));
  }, 100);

  await sleep(durationMs);
  clearInterval(interval);

  return {
    samples,
    avgCpuPerSample: calculateCpuUsage(samples)
  };
}
```

### Complete Roku Performance Stack

```
┌─────────────────────────────────────────────────────────────┐
│                 Our Performance System                       │
├─────────────────────────────────────────────────────────────┤
│  In-App (BrightScript)                                       │
│  ├─ Scoped timing via roTimespan                            │
│  ├─ Pool hit/miss tracking                                  │
│  ├─ Memory level via roDeviceInfo                           │
│  ├─ Frame jitter calculation                                │
│  └─ Auto-diagnosis + JSON/ASCII output                      │
├─────────────────────────────────────────────────────────────┤
│  External (CI/Test Tools)                                    │
│  ├─ ECP chanperf polling for CPU stats                      │
│  ├─ Baseline JSON comparison                                │
│  └─ Regression detection                                    │
└─────────────────────────────────────────────────────────────┘
```

### Roku-Specific Output Fields

```json
{
  "platform": "roku",
  "deviceInfo": {
    "memoryLevel": "normal",
    "autoRefreshRate": true
  },
  "summary": {
    "totalFrames": 312,
    "avgFrameMs": 14.8,
    "frameJitter": 2.3,
    "memoryWarnings": 0
  },
  "slowFrames": [...],
  "cpuSamples": [...]  // If chanperf was polled externally
}
```

---

## Implementation Order

1. **PerformanceCollector with scoped timing** - Core timing infrastructure
2. **Instrumentation hooks** - Add to CollectionView, pools, layouts (with `__DEV__` guards)
3. **ASCII report generator** - Human-readable output
4. **Diagnosis engine** - Pattern detection and recommendations
5. **CI comparison script** - Baseline comparison tool

---

## Files to Create/Modify

| File | Change |
|------|--------|
| `src/hosanna-ui/lib/PerformanceCollector.ts` | Core collector with scoped timing |
| `src/hosanna-ui/lib/PerfReportGenerator.ts` | ASCII and JSON report generation |
| `src/hosanna-ui/lib/PerfDiagnostics.ts` | Pattern detection and recommendations |
| `src/hosanna-ui/lib/InstancePool.ts` | Add perf events (with `__DEV__` guard) |
| `src/hosanna-ui/lib/NodePool.ts` | Add perf events (with `__DEV__` guard) |
| `src/hosanna-list/CollectionView.ts` | Add scoped timing in `_tick` |
| `src/hosanna-list/BaseCollectionViewLayout.ts` | Add cell/row events |
| `scripts/compare-baseline.js` | CI comparison tool |

---

## Design Principles

### Why Build Our Own System?

| Problem | Our Solution |
|---------|--------------|
| External tools are complex | Console output, no extra tools |
| Manual trace analysis | Auto-detect patterns, suggest fixes |
| No CI integration | JSON baseline comparison |
| Platform-specific tools | Same system on Web + Roku |
| Raw data, no insights | Actionable recommendations |

### What Makes This System Effective

1. **Captures only what matters** - Slow frames get full detail, normal frames just count
2. **Diagnoses automatically** - Pattern detection identifies root causes
3. **Suggests fixes** - Not just "frame dropped" but "increase DynamicCell pool to 25"
4. **Device/emulator parity** - Same output format on Roku and its browser emulator
5. **Zero prod overhead** - Compiles out with `__DEV__` flag
6. **CI-ready** - JSON output for automated regression testing

### Comparison with Raw Timing

| Raw Approach | Our Approach |
|--------------|--------------|
| `console.log('frame took', delta)` | Scoped breakdown showing WHERE time went |
| Thousands of log lines | Only slow frames logged with full context |
| Manual grep/analysis | Structured JSON + ASCII report |
| No correlation | Events linked to scopes (pool miss during configureCell) |
| No recommendations | Auto-generated fix suggestions |

---

## Summary

This performance tracking system provides:

- **For Developers:** Readable console output with visual frame breakdown
- **For AI Agents:** Structured JSON with diagnosis and recommendations
- **For CI:** Baseline comparison with regression detection
- **For Roku:** Native API integration (roTimespan, roDeviceInfo, chanperf)
- **For Production:** Zero overhead via compile-out

---

*Created: 2026-03-28*
*Last Updated: 2026-03-28*
*Status: Planning - Ready for Implementation*
