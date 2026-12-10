### **Async Work Dispatch in Hosanna**

Hosanna handles asynchronous tasks through a structured framework built around `AsyncManager`, `AsyncCommand`, and `HsPromise`. This system efficiently orchestrates and executes async work using platform-specific mechanisms like Roku’s port-based system, while maintaining the same API in the Roku browser emulator.

* * *

**Core Components**
-------------------

### 1\. **`AsyncManager`**

The `AsyncManager` is the central controller for async tasks. It:

*   Manages a group of background tasks.
*   Dispatches async commands to the appropriate handler based on their category and type.
*   Integrates with the `TimerService` to tick port-based promises (e.g., on Roku).

* * *

**Task Isolation and Web Emulation**
------------------------------------

Hosanna async commands run inside SceneGraph Task-style execution. On Roku this is a real
SceneGraph task. On web, Hosanna emulates the same task boundary; it is not implemented as a
browser Web Worker.

That distinction is important:

*   Web tasks can access SceneGraph nodes that are reachable in the same ways they are on Roku:
    through `m.global`, `m.top.getScene()`, fields passed in command arguments, or fields stored
    on shared SceneGraph nodes.
*   The task's GlobalAA is separate from the render thread GlobalAA. Service lookup, IoC
    registration, and ordinary GlobalAA values are task-local.
*   Each task instance gets its own GlobalAA. If a pool contains multiple task instances, those
    task instances do not share their GlobalAA or task-local IoC state with each other.
*   `m.global` and the SceneGraph scene are shared SceneGraph objects. Field changes on those
    nodes can be observed across the render/task boundary, but observers run in the GlobalAA scope
    in which they were registered.
*   Do not use task GlobalAA state as cross-task storage. Put shared state on explicit SceneGraph
    nodes, command arguments/results, or another deliberate shared service.

This mirrors Roku behavior closely enough that code should not special-case web tasks as if they
were plain JavaScript background workers.

* * *

**Task Pool Configuration and Routing**
---------------------------------------

Async task pools are configured with the `tasks` debug flag. The value maps a pool ID to the number
of task instances to create for that pool:

```json
{
  "tasks": {
    "default": 1,
    "analytics": 2,
    "storeOnly": 1
  }
}
```

Every app gets a `default` pool. If no valid task config is provided, Hosanna falls back to:

```json
{ "default": 1 }
```

Commands route to the `default` pool unless a task ID is specified. The optional task ID on
`dispatch` / `dispatchAsync` names the pool, not an individual task instance:

```typescript
this.dispatch<MyResult>(
  MyCommands.Process,
  { id: 'item-1' },
  undefined,
  'analytics'
);
```

With `{ "analytics": 2 }`, Hosanna creates task instances named `analytics-0` and `analytics-1`
and routes queued commands round-robin across that pool. Because every task instance has
its own GlobalAA and task-local IoC container, two commands routed through the same pool may run
on different isolated task instances.

### Dedicated message loops

Use `AsyncTaskMessageLoop` when one ordinary annotated command must own a native
service for a whole session, such as Video playback with an ad SDK. Keep that
command pending until the service has stopped and its observers and SDK resources
have been cleaned up. Send requests and status through a shared SceneGraph
context node while the command is active.

Configure a separate pool with exactly one task and route the session command to
it explicitly:

```json
{ "tasks": { "default": 1, "video": 1 } }
```

The command handler should check `this.manager.taskId === 'video-0'` and reject a
second active session. The queue uses round-robin routing, so a one-task pool
provides affinity but does not enforce exclusive command execution on web. Keep
ordinary network and other work in the `default` pool.

Import the loop from
`@hs-src/hosanna-ui/async/AsyncTaskMessageLoop`. The handler connects it to its
context like this:

```typescript
this.activeLoop = new AsyncTaskMessageLoop<IROSGNodeEvent<PlaybackRequest>>(
  port,
  event => this.handleRequest(event.getData()),
);
if (!context.observeFieldScopedEx('command', port)) {
  this.finishSession(true);
  return;
}
// Observe first, then read: Stop may have been written before the task started.
this.handleRequest(context.getField<PlaybackRequest>('command'));
this.activeLoop.run().then<void>(
  () => this.finishSession(false),
  () => this.finishSession(true),
);
```

Here `port` is a task-created `roMessagePort`, `handleRequest` validates the
session token and sequence number, and `finishSession` removes task observers,
releases SDK resources, then completes or fails the original command.
`handleRequest` calls `this.activeLoop.stop()` for Stop. Store the loop on the
handler: Roku closures capture local values at creation, so a callback must not
capture a local loop variable assigned later. A stop before `run()` is terminal;
repeated `run()` calls return the same `HsPromise<void>`, and repeated stops do
nothing. Messages queued after stop are not dispatched by that loop.

On Roku, `run()` waits on the private port and ticks the task's `SystemService`
and `TimerService` between messages. It occupies the normal command dispatcher
until it stops. On web and other JavaScript targets it registers with the
existing task scheduler, drains a bounded batch, and yields. Callbacks execute
in the owning task's GlobalAA. It rejects use outside a Hosanna command task.

**Send Stop through the context. Do not call `AsyncCommand.cancel()` or attach a
view cancellation token to this session.** Cancellation uses the occupied Roku
command channel and removes the foreground completion registration. The
application would then lose the signal needed to release session resources.
The context's status field is a separate event channel; a status update or Stop
acknowledgement must not complete the command early.

### Shared context and playback ownership

Create the context in the foreground, attach the actual native Video with a
`node` field, and pass the context in the command arguments. Use a separate
context node to keep session commands and status separate from Video's native
fields. Install foreground status observers before dispatch, and publish Ready
only after the task has installed its own observers and checked the initial
command field.

Plain arrays and records written to these custom context fields and queued event
data are snapshots. Nested SceneGraph node references retain their identity,
including inside command arguments read during task startup. Mutating an earlier
context request object does not change an already queued request. Create command
and status fields with `addField(name, 'assocarray', true)` when repeated
assignments must notify.
On web, `unobserveFieldScoped` removes only observers registered in the current
GlobalAA, including port subscriptions, so task cleanup preserves foreground
Video observers. Use `unobserveField`, which removes all observers of a field,
only when that wider ownership is intended.

Use `observeFieldScopedEx(field, port, infoFields?)` for SceneGraph port
observers. The old `observeFieldScoped(field, port)` overload is deprecated;
function and string callback overloads remain supported. The Ex method returns
the native registration result, or `false` without registering when the Roku
runtime does not provide it. It does not fall back to the legacy port API.

On Roku, port cleanup requires the compiler helper that tracks Ex registrations
and calls native `unobserveFieldScoped` even when no callback is registered. Roku's [Ex port API](https://developer.roku.com/dev/docs/ifsgnodefield)
is available from OS 12. The dedicated video rig verified on OS 15.3.4 that
cleanup stops new events reaching the old Task port while preserving foreground
observers, and that a restarted session receives events on its fresh port.
The legacy port-registration fallback has not passed this cleanup proof.

Coordinate a task-owned Video with `SharedVideoPlayerState` and
`VideoPlayerView`:

```typescript
playerState.beginExternalPlayback(sessionId);
player.retainRendererUntil(sessionCompletion);
command.dispatch(PlaybackCommands.RunSession, { sessionId, context, video });
```

Here the command targets the `video` pool and `sessionCompletion` is the
foreground lifecycle promise. Settle it only after command completion and
foreground cleanup. Register retention before dispatch so synchronous failure
or navigation cannot release the renderer first.

`beginExternalPlayback(sessionId)` must happen before the task changes playback.
While locked, Hosanna drops normal playback controls and playback state writes,
ignores native events from external playback, and continues layout updates.
`endExternalPlayback(sessionId)` accepts only the current ownership token, clears
pending control/seek intents, and unlocks. A stale session cannot unlock a newer
one. Use a fresh token for each session or ad break; do not reuse a token across
independent owners.

After releasing ownership of the content Video, call
`player.refreshPlaybackMetadata()` to restore audio/subtitle tracks, captions,
play-start information and thumbnails that arrived while native events were
blocked. It reads the current renderer and invokes the metadata callbacks without
replaying playback commands or terminal state. It does nothing while locked.

Set `deferPlaybackCompletion` before content finishes when postroll still has to
run. It suppresses normal Finished and Stopped transitions. After postroll cleanup, the
session controller clears the flag and publishes its final playback state. This
flag does not acquire playback ownership or retain the renderer.

`retainRendererUntil(completion)` binds the current renderer's lifetime to actual
task completion. Screen removal immediately detaches its presentation and view
observers, but keeps the native Video out of the pool until that promise resolves
or rejects. Register it while the renderer is mounted. Keep the context, any
foreground-created SDK host node, and their cleanup callbacks alive until the
same completion. On both success and failure, release the matching playback
token and remove foreground context observers. Guard late callbacks with the
captured context identity so a reused view is not updated by its old session.

A blocking native SDK call cannot process Stop, tick services, or report progress
until it returns. Retention prevents premature renderer reuse; it cannot make
that SDK interruptible. Validate SDK cancellation, host-node lifetime, and exit
during ads on a real device. Browser emulation cannot prove those behaviors.

The [dedicated Video Task rig](../../rigs/src/hosanna-ui-examples/rigs/async/VideoTaskRig.ts),
its [command handler](../../rigs/src/hosanna-ui-examples/rigs/async/VideoTaskRigCommands.ts),
and its [semantic journey](../../test/rigs/integration/scenegraph/video-task.test.ts)
show this protocol through public framework APIs. They cover shared node identity,
early Stop, ordinary work during a session, and cleanup/restart. Device validation
is required separately before relying on native playback or ad SDK behavior.

* * *

### 2\. **`AsyncCommand`**

The `AsyncCommand` represents a unit of async work. Commands:

*   Are categorized by `@commandCategory` decorators (e.g., `DataLoader`).
*   Define specific operations via methods decorated with `@command` (e.g., `LoadJsonData`).
*   Automatically dispatch themselves to the `AsyncManager`.

#### Example:

```typescript
@commandCategory('DataLoader')
class LoadDataHandler {
  @command('LoadJsonData')
  loadJsonData(payload: any): HsPromise<any> {
    // Perform async work here
  }
}
```

* * *

### 3\. **`HsPromise` and `PortPromise`**

Hosanna provides specialized promise implementations to handle async operations efficiently:

*   **`HsPromise`**: A general-purpose promise implementation.
*   **`PortPromise`**: Extends `HsPromise` and integrates with Roku's `roMessagePort` system for event-driven async work.

#### Example: `PortPromise`

```typescript
export class PortPromise<T> extends HsPromise<T> implements ITickable {
  constructor(port: ISGROMessagePort) {
    super();
    this.timerService.registerTickable(this); // Register for ticking
  }

  _tick(): void {
    const message = this.port.GetMessage();
    if (message) {
      this.resolve(message); // Resolve when a message is received
    }
  }
}
```

* * *

### 4\. **`BaseView.dispatchAsync`**

Hosanna views leverage `dispatchAsync` to create and execute async commands seamlessly.

#### Example:

```typescript
this.dispatchAsync('DataLoader', 'LoadJsonData', { url: '/data.json' })
  .then((result) => console.log('Data loaded:', result))
  .catch((error) => console.error('Error loading data:', error));
```

* * *

### 5\. **`TimerService`**

The `TimerService` is responsible for:

*   Managing timers for time-based async tasks.
*   Ticking registered `ITickable` objects like `PortPromise`.

#### Example:

```typescript
this.timerService.registerTickable(portPromise);
this.timerService._tick(); // Trigger ticking to process events
```

* * *

**Async Workflow**
------------------

1.  **Define an Async Command**:

    *   Create a handler class with `@commandCategory` and `@command` decorators.

    ```typescript
    @commandCategory('DataLoader')
    class LoadDataHandler {
      @command('LoadJsonData')
      loadJsonData(payload: any): HsPromise<any> {
        // Async logic here
      }
    }
    ```

2.  **Dispatch the Command**:

    *   Use `dispatchAsync` to create and send the command.

    ```typescript
    this.dispatchAsync('DataLoader', 'LoadJsonData', { url: '/data.json' });
    ```

3.  **Handle Background Execution**:

    *   The `AsyncManager` finds the appropriate handler and executes the command.
4.  **Integrate with Promises**:

    *   For platform-specific async work (e.g., fetching data), use `PortPromise`.

    ```typescript
    const portPromise = createPortPromise(port);
    portPromise.then((result) => console.log(result));
    ```


* * *

**Using Fetch API with Hosanna**
--------------------------------

Hosanna implements `fetch` for Roku with `roUrlTransfer`. Its browser emulator
uses browser fetch to emulate the same application API.

### Example: Fetch Data

```typescript
const fetch = new HsFetch();
fetch.fetch('/data.json', { method: 'GET' })
  .then((response) => response.json())
  .then((data) => console.log('Fetched data:', data))
  .catch((error) => console.error('Fetch error:', error));
```

* * *

**Port-Based Async Integration**
--------------------------------

### `PortPromise` Workflow on Roku:

1.  Create an `roMessagePort`.
2.  Associate the port with a background task (e.g., `roUrlTransfer`).
3.  Use `PortPromise` to handle events received on the port.

#### Example:

```typescript
const port = CreateObject('roMessagePort');
const portPromise = createPortPromise(port);
transfer.SetMessagePort(port);

transfer.AsyncGetToString();
portPromise.then((event) => {
  console.log('Response:', event.GetString());
});
```

* * *

**Advantages of Hosanna’s Async Framework**
-------------------------------------------

1.  **Roku device and emulator compatibility**:

    *   The same application API runs on native Roku and in its browser emulator.
2.  **Efficient Async Handling**:

    *   Uses specialized promises (`PortPromise`) to optimize async tasks on Roku.
3.  **Extensible Command System**:

    *   Easily add new command categories and operations with decorators.
4.  **Integrated Timer Service**:

    *   Manages time-based tasks and ticks port-based promises automatically.

* * *

**Conclusion**
--------------

`AsyncManager`, `HsPromise`, and `PortPromise` coordinate asynchronous Roku work.
The browser implementation emulates that API for development and tests.
