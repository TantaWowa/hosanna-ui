# View models in Hosanna UI

A screen's behaviour lives in a view model: a plain object with no view. The
view renders the model's state and sends it actions. Because the model has no
view, a test or a command-line host can drive it the same way a person does.

This document describes what is built. It replaces the earlier reducer-style
proposal that lived here.

## Status

| Part | Where |
| --- | --- |
| `HsViewModel`, `HsScreenViewModel`, `BaseView.viewModel`, lifecycle, contract | #1569 |
| Keys sent to the model (`onKey`), focus reports (`focused`) | #1571, stacked on #1569 |
| ViewModel Cascade rig | #1572, stacked on #1571 |

Compiler: use hosanna-compiler 1.53.0 or later. From 1.53.0, an initialised
`@observableField` or `@observable([...])` field on a class descended from
`HsObservable` goes through observable state in the constructor, and an
accessor override can forward through `super`. Before 1.53.0 a first write of
`undefined` to such a field was dropped on Roku.

## The model

```ts
export class SearchViewModel extends HsScreenViewModel {
  override contractName = 'Search';

  @observableField query = '';
  @observableField results: SearchResult[] = [];

  override get hasError(): boolean { return this.failed; }

  override start(): void { this.load(); }
  override suspend(): void { this.cancelLoad(); }

  changeQuery(query: string): void { /* ... */ }

  protected override describeContract(contract: HsViewModelContract): void {
    contract.state('query', () => this.query);
    contract.state('results', () => this.results.length);
    contract.action('ChangeQuery', (input) => { this.changeQuery(String(input['value'])); }, { value: 'string' });
  }
}
```

- **State** is `@observableField` fields. Assigning one notifies the bound view.
- **Lifecycle** is `start`, `suspend`, `resume`, `refresh`, `cancel` and
  `dispose` on `HsViewModel`. Override what the screen needs. Do not add other
  names for these events.
- **`HsScreenViewModel`** adds the loading state every screen shares:
  `requesting` (settable), `hasError` and `canRetry` (override the getters).
- **The contract** is what a test or host may read and send. Every model's
  contract already has the six lifecycle actions, the `focus` state, and the
  `Focused` (`{ id }`) and `Key` (`{ key }`) actions that reach `focused` and
  `onKey`. On `HsScreenViewModel` the three standard state values are in it
  too. `describeContract` adds the model's own entries. An action's third
  argument names its inputs and their types.
- **Driving it with no view:** `model.inspect()` returns the contract's name,
  state and action names; `model.perform('ChangeQuery', { value: 'ho' })` sends
  an action.

## The view

A view that owns its model declares it once. The field takes the model's type
from `createViewModel`, so no cast is needed:

```ts
@view('SearchScreen')
export class SearchScreenView extends BaseView<SearchScreenState> {
  override viewModel = this.createViewModel();

  protected override createViewModel(): SearchViewModel {
    return new SearchViewModel();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const vm = this.viewModel;
    return [Label({ id: 'query', text: vm.query })];
  }
}
```

A view whose parent passes the model in (`SearchScreen({ viewModel: model })`) has no
initialiser, so it only gives the field its type:

```ts
declare viewModel: SearchViewModel;
```

This form is used by `ViewModelRigModelScreen`. It passes the rig journeys in
Roku browser emulation and compiles in the Roku build; it has not been run on
a Roku device.

Do not write a forwarding getter or cast `this.viewModel`.

What the framework does for a view with a `viewModel`:

- observes the model and re-renders when it changes. Override
  `onViewModelChanged(field)` and return `false` to apply a change without a
  render;
- sends `start` the first time the view appears, `resume` on later
  appearances and `suspend` when it disappears. Removing or unmounting the view
  disposes its own model once and prepares a fresh model for its next use.
  Direct pool reuse also replaces its own model before it starts again.
  `getViewModelContext()` supplies what only a mounted view knows, such as
  layout, to `start` and `resume`;
- never disposes a model its parent passed in.

A view never calls a lifecycle method itself and holds no behaviour.

`viewModel` is now a reserved field name on every view. A view that used `viewModel` for
something else must rename it.

## Focus

The model never holds a view or a node. Focus is two one-way channels.

- **Request.** The model sets `viewModel.focus = 'viewId'`. The view moves real focus
  there. `viewModel.focus` means "last requested target", not "current focus".
- **Report** (#1571). When focus moves for any reason other than a model
  request, the view calls `viewModel.focused(id)`. Real focus is not mirrored back
  into `viewModel.focus`.

From #1571 a repeated request for the same target is applied again.

A model may ask for a target in the same change that makes it appear, such as
a retry button or an end slate. The view applies the request once the target
has rendered. If the viewer moves focus first, focus leaves for another view, or the model
sets `focus` back to `''`, the waiting request is dropped.

## Keys (#1571)

`HsViewModel.onKey(key, isPress)` returns `true` to handle a key. Focused
controls see the key first, then the model of the view it bubbles to, then
that view's own `onInputEvent`. A view that overrides `onInputEvent` must call
`super`.

## Testing

- **Unit tests.** Construct the model, call its methods or `perform`, assert
  on its fields or `inspect()`. No view is needed.
- **Rig journeys.** `test/rigs/integration/viewmodel/view-model-binding.test.ts`
  drives the ViewModel Performance rig: a bound view follows its model, and a
  parent-supplied model keeps its state while its view is replaced.
- **Shared behaviour tests.** A host app can expose a model to a headless
  host that speaks `ls` and `do`.

## Known gaps

- Start is sent when the view first appears. Other clients of the shared
  vocabulary send it when the view attaches; the meaning is not yet settled.
- Not yet run on a Roku device as part of #1569.
