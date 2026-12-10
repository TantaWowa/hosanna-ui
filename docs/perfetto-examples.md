# Perfetto Tracing Examples

This document provides examples of how to use Perfetto tracing in the Hosanna UI framework. Perfetto is a performance tracing system available on Roku OS 15.1+ that allows you to measure and analyze performance bottlenecks in your application.

## Overview

Perfetto tracing can be integrated into your application code to track:
- **Scoped Events**: Measure the duration of specific operations
- **Instant Events**: Mark specific points in time
- **Flow Events**: Track multi-step operations across async boundaries

## Basic Setup

First, inject `PerfettoUtil` into your class:

```typescript
import { PerfettoUtil } from '@hs-src/hosanna-bridge-lib/PerfettoUtil';
import { inject } from '@hs-src/hosanna-bridge-lib/decorators';

export class MyClass {
  @inject() private perfettoUtil!: PerfettoUtil;

  // Check if Perfetto is enabled before tracing
  private get isPerfettoEnabled(): boolean {
    try {
      return this.perfettoUtil?.enabled || false;
    } catch {
      return false;
    }
  }
}
```

## Example 1: Scoped Events (Duration Tracking)

Scoped events automatically track the duration of a code block. Use `createScopedEvent()` for operations you want to measure:

```typescript
layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
  // PERF: Early exit if Perfetto is disabled to avoid object allocation (safe check)
  if (this.isPerfettoEnabled) {
    const scopedEvent = this.perfettoUtil.createScopedEvent('BaseView.layoutAt', {
      viewType: this.constructor.name,
      viewId: this._hid,
      parentWidth,
      parentHeight
    });
    try {
      this.calculatedX = x;
      this.calculatedY = y;

      const renderer = this.renderer as any;
      if (renderer) {
        if (renderer.translation) {
          renderer.translation = [x, y];
          this._rendereredTranslation = [x, y];
        }
        const width = this.calculatedWidth || this.width;
        if (width !== 0 && renderer.width !== undefined) {
          renderer.width = width;
        }
        const height = this.height;
        if (height !== 0 && renderer.height !== undefined) {
          renderer.height = height;
        }
      }
    } finally {
      scopedEvent?.end();
    }
  } else {
    // Fast path when Perfetto is disabled
    // ... same logic without tracing
  }
}
```

**Key Points:**
- Always check `isPerfettoEnabled` before creating events to avoid overhead when disabled
- Use try/finally to ensure `scopedEvent.end()` is always called
- Include relevant context in the event name and parameters

## Example 2: Instant Events (Point-in-Time Markers)

Instant events mark specific points in time without duration:

```typescript
addChild(child: IHosannaView<ViewState>, mountTarget?: IHosannaView<ViewState>): void {
  // PERF: Only trace if enabled (safe check)
  if (this.isPerfettoEnabled) {
    this.perfettoUtil.instantEvent('BaseView.addChild', {
      parentType: this.constructor.name,
      childType: child.constructor.name,
      childCount: this.children.length + 1
    });
  }
  this.insertChild(child, mountTarget);
}

invalidateLayout(): void {
  // PERF: Only trace if enabled (safe check for early constructor calls)
  if (this.isPerfettoEnabled) {
    this.perfettoUtil.instantEvent('BaseView.invalidateLayout', {
      viewType: this.constructor.name,
      viewId: this._hid
    });
  }
  this.isLayoutDirty = true;
  // ... rest of method
}
```

## Example 3: Flow Events (Multi-Step Operations)

Flow events track operations that span multiple async boundaries or method calls:

```typescript
scrollToRow(rowIndex: number, itemIndex?: number, force = false): void {
  // PERF: Only generate flow ID and trace if enabled (safe check)
  if (this.isPerfettoEnabled) {
    const flowId = this.perfettoUtil.generateFlowId();
    this.perfettoUtil.flowEvent(flowId, 'CollectionView.scrollToRow.start');
    this.perfettoUtil.instantEvent('CollectionView.scrollToRow', {
      rowIndex,
      itemIndex,
      force
    });

    if (this.blockKeyEvents) {
      console.warn('Currently animating another request - ignoring request to go to row with animation');
      this.perfettoUtil.terminateFlow(flowId, 'CollectionView.scrollToRow.blocked');
      return;
    }

    const clampedIndices = this.determineClampedIndicesWhenGoTo(rowIndex, itemIndex);
    if (clampedIndices[0] === -1 || clampedIndices[1] === -1) {
      console.warn('Cannot animate to row - invalid indices determined');
      this.perfettoUtil.terminateFlow(flowId, 'CollectionView.scrollToRow.invalidIndices');
      return;
    }

    // Store flowId to terminate when animation completes
    this.scrollToRowFlowId = flowId;
    this.scrollToIndices(clampedIndices[0], clampedIndices[1], force);
  } else {
    // Fast path when Perfetto is disabled
    // ... same logic without tracing
  }
}

// Later, when the operation completes:
onInteractionComplete() {
  this.hasCalledOnInteractionComplete = true;

  // Terminate scrollToRow flow if one is active (animation has completed)
  if (this.scrollToRowFlowId > 0 && this.isPerfettoEnabled) {
    this.perfettoUtil.terminateFlow(this.scrollToRowFlowId, 'CollectionView.scrollToRow.complete');
    this.scrollToRowFlowId = 0;
  }
}
```

**Key Points:**
- Generate a unique flow ID with `generateFlowId()`
- Start the flow with `flowEvent(flowId, 'operation.start')`
- Terminate the flow with `terminateFlow(flowId, 'operation.complete')` or error states
- Store the flowId if you need to terminate it later (e.g., in a callback)

## Example 4: HTTP Request Tracing

Tracing async HTTP operations:

```typescript
private execute(command: IAsyncCommand<HttpArgs>, method: HttpMethod) {
  const isPerfettoEnabled = this.perfettoUtil?.enabled;
  let flowId = 0;

  const url = command.args!.url;
  const options: HsFetchOptions = this.getOptionsFromCommnad(command);
  options.method = method;

  if (isPerfettoEnabled) {
    flowId = this.perfettoUtil.generateFlowId();
    this.perfettoUtil.flowEvent(flowId, `Http.${method}.start`);
    this.perfettoUtil.instantEvent('Http.request', {
      method,
      url,
      commandId: command.id
    });
  }

  if (this.returnMockResponseIfActive(command, options, url)) {
    AppUtils.sendSystemMessage(SystemMessageLevel.Warn, `Mocked call: ${options?.method} ${url}`)
    if (isPerfettoEnabled) {
      this.perfettoUtil.terminateFlow(flowId, `Http.${method}.mocked`);
    }
    return;
  }

  return this.hsFetch.fetch(url, options)
    .then((response: IHsFetchResponse) => {
      if (isPerfettoEnabled) {
        this.perfettoUtil.instantEvent('Http.response', {
          method,
          url,
          status: response.status
        });
        this.perfettoUtil.terminateFlow(flowId, `Http.${method}.success`);
      }
      // ... handle response
    })
    .catch((reason: unknown) => {
      if (isPerfettoEnabled) {
        this.perfettoUtil.terminateFlow(flowId, `Http.${method}.error`);
      }
      // ... handle error
    });
}
```

## Example 5: ViewManager Tick Tracing

Tracing operations in the main render loop:

```typescript
_tick(): void {
  if (this.dirtyViews.length > 0) {
    // PERF: Check enabled state once before allocating any objects (safe check)
    const isPerfettoEnabled = this.perfettoUtil?.enabled;
    const dirtyViewsScope = isPerfettoEnabled ? this.perfettoUtil.createScopedEvent('ViewManager.applyStateChanges', {
      dirtyViewCount: this.dirtyViews.length
    }) : null;

    try {
      for (const view of this.dirtyViews) {
        const viewScope = isPerfettoEnabled ? this.perfettoUtil.createScopedEvent('ViewManager.applyStateChanges.view', {
          viewType: view.constructor.name,
          viewId: view._hid
        }) : null;
        try {
          this.currentView = view;
          view.onWillApplyStateChanges();
          view.applyStateChanges();
        } finally {
          viewScope?.end();
        }
      }
      this.dirtyViews = [];
    } finally {
      dirtyViewsScope?.end();
    }
  }

  if (this.layoutInvalidatedViews.length > 0) {
    const isPerfettoEnabled = this.perfettoUtil?.enabled;
    const layoutScope = isPerfettoEnabled ? this.perfettoUtil.createScopedEvent('ViewManager.layoutInvalidatedViews', {
      layoutDirtyCount: this.layoutInvalidatedViews.length
    }) : null;

    try {
      const layoutInvalidatedViewsToProceed = this.layoutInvalidatedViews;
      this.layoutInvalidatedViews = [];
      this.layoutDirtyViewsById = {};

      for (let i = layoutInvalidatedViewsToProceed.length - 1; i >= 0; i--) {
        const view = layoutInvalidatedViewsToProceed[i];
        const viewLayoutScope = isPerfettoEnabled ? this.perfettoUtil.createScopedEvent('ViewManager.layoutView', {
          viewType: view.constructor.name,
          viewId: view._hid
        }) : null;
        try {
          this.currentView = view;
          view.performViewManagerLayoutChildren();
        } finally {
          viewLayoutScope?.end();
        }
      }
    } finally {
      layoutScope?.end();
    }
  }
}
```

## Example 6: Animation Tracing

Tracing animation lifecycle:

```typescript
_tick(delta: number): void {
  if (this.frameTimer.TotalMilliseconds() < 16) {
    return;
  } else {
    this.frameTimer.Mark();
  }
  delta = 16;
  this.runDuration += delta;

  // PERF: Only trace if enabled (checked after early frame skip, safe check)
  const isPerfettoEnabled = this.perfettoUtil?.enabled;
  const scopedEvent = isPerfettoEnabled ? this.perfettoUtil.createScopedEvent('ViewJsonAnimator.tick', {
    animatorId: this.id,
    state: this.state,
    duration: this.runDuration
  }) : null;
  try {
    // ... animation logic
  } finally {
    scopedEvent?.end();
  }
}

start(resume = false, useCurrentState = false) {
  // PERF: Only trace if enabled (safe check)
  if (this.perfettoUtil?.enabled) {
    this.perfettoUtil.instantEvent('ViewJsonAnimator.start', {
      animatorId: this.id,
      duration: this.options.duration,
      viewCount: Object.keys(this.viewMap).length,
      resume
    });
  }
  // ... start logic
}

stop() {
  // PERF: Only trace if enabled (safe check)
  if (this.perfettoUtil?.enabled) {
    this.perfettoUtil.instantEvent('ViewJsonAnimator.stop', {
      animatorId: this.id,
      completedNaturally: this.completedNaturally
    });
  }
  // ... stop logic
}
```

## Best Practices

1. **Always check `isPerfettoEnabled`** before creating events to avoid overhead when tracing is disabled
2. **Use try/finally** for scoped events to ensure `end()` is always called
3. **Include context** in event names and parameters (view types, IDs, counts, etc.)
4. **Use descriptive names** that clearly indicate what operation is being traced
5. **Group related events** with consistent naming patterns (e.g., `Operation.start`, `Operation.complete`, `Operation.error`)
6. **Store flow IDs** when operations span multiple method calls or async boundaries
7. **Terminate flows** in all code paths (success, error, cancellation)

## Performance Considerations

- Perfetto tracing has minimal overhead when disabled (just a boolean check)
- When enabled, there is some overhead from creating event objects and calling native APIs
- Use scoped events sparingly in hot paths (called 60+ times per second)
- Consider using instant events instead of scoped events for very frequent operations
- Always use the fast path (else branch) when Perfetto is disabled to maintain performance

## Enabling Perfetto

Perfetto tracing is controlled via debug flags. Ensure your `debug-flags.*.json` includes:

```json
{
  "perfetto": {
    "enabled": true
  }
}
```

Note: Perfetto requires Roku OS 15.1+ and will automatically disable itself on older versions.
