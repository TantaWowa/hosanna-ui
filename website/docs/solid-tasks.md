---
id: solid-tasks
title: Background Tasks
description: Register a movie command, bind it to a Task pool and handle replacement, empty results, errors, retry and cancellation from TSX.
---

# Background Tasks

A **Task** is a Roku worker that can load data while the UI continues to
respond to the remote. Your app registers a **command** for the worker to
handle. A Solid component sends the command and reads the result. The
worker runs in BrightScript on [both runtimes](./roku-runtimes.md#choose-a-runtime).

Use `useCommand` for a single request. If the result depends on a changing
selection, `createTaskResource` runs the command again when the selection
changes. It stops a late reply from replacing the new result.

The example loads a category of movies. It uses local data and a short
delay so you can try switching categories, retrying and cancelling without
setting up a server.

![Choosing a new category detaches the old resource listener, cancels its request and only applies the latest result.](/img/diagrams/solid-task-replacement.svg "diagram:solid-task-replacement")

## Register the command

Start with [the first screen tutorial](./solid-first-screen.md), which
adds a **Movies** screen to the starter. You’ll configure a worker,
define its result type and register a handler before connecting the screen.

A **pool** is a named group of workers. In `build-config/base.json`,
add `cinema` to `tasks`. Keep the default pool and your other settings.
Using one worker for `cinema` makes the retry example return to the same
handler.

```json
{
  "tasks": { "default": 1, "cinema": 1 }
}
```

Create `src/app/Movie.d.ts`. Both the handler and the TSX use this
type-only declaration. The generated runtime module erases TSX types,
so importing a model from that module can pass the app typecheck and
still fail the Roku build.

```tsx
export interface Movie {
  id: string;
  title: string;
  poster: string;
  inGrid: boolean;
  category: string;
  worker: string;
}
```

Create `src/app/MovieCommands.ts`. This example uses a delay so you can
change categories during the request. In a real handler, start your I/O
here and connect its cancellation mechanism to the token. Complete the
event with the original request ID.

```ts
import { AbstractAsyncHandler, command, commandCategory } from '@hs-src/hosanna-ui/async/AbstractAsyncHandler';
import { AsyncCommandState, type IAsyncCommand, type IAsyncEvent } from '@hs-src/hosanna-ui/async/AsyncApi';
import type { Movie } from '@hs-src/app/Movie';

@commandCategory('Catalog')
export class MovieCommands extends AbstractAsyncHandler {
  private tried = false;

  @command('LoadMovies')
  loadMovies(request: IAsyncCommand<string>) {
    const id = request.id;
    const category = request.args ?? 'Coast';
    const worker = this.manager.taskId;
    const fail = category === 'Premieres' && !this.tried;
    if (category === 'Premieres') this.tried = true;
    const timer = setTimeout(() => {
      if (fail) {
        this.complete({ id, state: AsyncCommandState.Failed, data: 'Premieres unavailable' });
        return;
      }
      const data: Movie[] = [];
      if (category !== 'Archive') {
        const titles = ['Northern sky', 'Redwoods', 'Low tide', 'Night train'];
        const art = ['aurora', 'forest', 'ocean', 'city'];
        for (let film = 1; film <= 48; film++) {
          const key = (film - 1) % 4;
          let title = titles[key] + ' ' + film;
          if (film === 47 && category === 'Revised') title = 'High tide 47';
          data.push({
            id: 'film-' + film, title, category, worker, inGrid: true,
            poster: 'pkg:/assets/images/starter/' + art[key] + '.jpg',
          });
        }
      }
      const event: IAsyncEvent<Movie[]> = { id, state: AsyncCommandState.Completed, data };
      this.complete(event);
    }, category === 'Storm' ? 5600 : 700);
    const token = request.cancellationToken;
    if (token) token.onCancel = () => clearTimeout(timer);
  }
}
```

## Read a resource in TSX

A resource tracks the current value, loading state and error. This one
uses the selected category as its input and sends `LoadMovies` to the
`cinema` pool.

Replace `solid/Movies.tsx` with this screen. The starter’s `npm run setup`
generates `Catalog.LoadMovies` from the decorators and checks the TSX
against the generated enum. Keep this import in the app’s TSX. A
third-party extension can receive a callback from the app.

```tsx
import type { Movie } from '../src/app/Movie';
import { createSignal } from '@roku-sdk/solid';
import { Catalog } from '@hs-generated-async/AsyncManagerCommands';
import { createTaskResource, useCommand, useScreen } from '@tantawowa/hosanna-solid';

export function Movies() {
  const [categoryId, select] = createSignal('Coast');
  const loadMovies = useCommand<string, Movie[]>(Catalog.LoadMovies, 'cinema');
  const [movies, controls] = createTaskResource(() => categoryId(), loadMovies);
  const screen = useScreen();
  screen.onKey((key, down) => {
    if (!down) return false;
    if (key === 'right') select('Storm');
    else if (key === 'left') select('Premieres');
    else if (key === 'down') select('Archive');
    else if (key === 'ok') controls.refetch();
    else if (key === 'back') screen.dismiss({ animated: false });
    else return false;
    return true;
  });
  const status = () => {
    if (movies.loading) return 'Loading ' + categoryId();
    if (movies.state === 'errored') return 'Premieres unavailable. OK to retry.';
    const first = movies()?.[0];
    return first ? first.category + '   /   ' + first.title + '   /   ' + first.worker : 'Archive empty';
  };
  return <label translation={[120, 180]} text={status()} />;
}
```

Run `npm run setup`, then `npm run dev`. Open Movies on a fresh launch.

1. Wait for **Coast** and the worker ID. Press **Right** to start Storm,
   then **Left** before it finishes. The first Premieres request fails.
2. Press **OK** to retry. Check that **Premieres** stays on screen after
   the original Storm deadline passes. Press **Down** for **Archive empty**.
3. Press **Right** then **Back** immediately. Reopen Movies and verify
   that Coast loads on the same pool. For the device builds, repeat
   [the two build steps](./solid-first-screen.md#build-for-brightscript).

## Choose how to dispatch

Import these functions and types from `@tantawowa/hosanna-solid`.

| API | Use it for |
| --- | --- |
| `useCommand<Input, Result>(name, pool?)` | Bind a name to a typed `TaskCommand<Input, Result>`. Call the returned function with one input to get a `TaskRequest<Result>`. |
| `createTaskResource(source, command)` | Reload when the source changes. The bound command infers the result type. You can also supply `createTaskResource<string, Movie[]>(source, Catalog.LoadMovies, 'cinema')`. |
| `useTask(pool?)` | Borrow a dispatcher for one-off requests with different names. The default pool is `'default'`. |

A `TaskName` has the form `Category.Command`. Prefer generated enum members.
A removed member fails during generation. The enum encodes the name only.
Your generic parameters describe the handler’s input and result. Check that
they match. A missing pool, an unknown command string or a failed handler
surfaces at runtime via the resource’s `error` or a rejected request.

For a one-off request, import `useTask` and obtain the dispatcher during
component setup. Here `setStatus` is a string signal setter. The immediate
cancel illustrates how a pending request settles.

```tsx
const dispatch = useTask('cinema');
const job = dispatch<Movie[]>(Catalog.LoadMovies, 'Storm');
job.promise.then(
  films => setStatus('Found ' + films.length),
  () => setStatus('Cancelled or failed'),
);
job.cancel();
```

## Keep the right result

`createTaskResource` returns a `TaskResource<Result>` accessor and
`{ refetch }`. Read `movies()` or `movies.latest` for the last successful
value. Both start as `undefined`. Inspect `movies.loading`, `movies.error`
and `movies.state` separately.

| State | What to show |
| --- | --- |
| `unresolved` | Waiting for an input. A `false` or `undefined` source pauses loading. |
| `pending` | The first request is running. |
| `ready` | The request succeeded, including an empty array. |
| `refreshing` | Show the old category while the replacement loads. |
| `errored` | Offer retry with `controls.refetch()`. The last successful value can still be available. |

Keep the [collection](./solid-catalog.md) mounted during refresh. Pass
`movies() ?? empty` with one stable empty array. Passing a fresh empty
array every time loading starts can drop the selection before the response
arrives.

## What cancellation stops

A new source, refetch or disposal detaches the previous resource listener
and cancels that request. Hiding a retained page keeps it mounted. If
you want to pause as soon as the page hides, read `screen.isVisible()`
in the source and return `false` while hidden.

A `TaskRequest` has a `promise` and `cancel()`. Cancelling a pending job
rejects its promise once. A queued job never reaches the worker. For running
work, Hosanna signals the Task, and the handler can stop cooperatively
through `request.cancellationToken.onCancel`. Busy synchronous work or an
external operation can still finish. Late results cannot replace a newer
resource value. Other requests on the pool continue.

See [background commands](./ui-and-interaction-background-commands.md)
for the app-side model and [Hermes diagnostics](./roku-hermes.md#sideload-and-check-the-result)
to trace a request across the renderer boundary.
