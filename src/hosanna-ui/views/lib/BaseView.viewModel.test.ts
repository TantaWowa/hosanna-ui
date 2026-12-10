/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { BaseView } from './BaseView';
import { ViewState } from './view-api';
import { ViewManager } from '../../lib/ViewManager';
import { InstancePool } from '../../lib/InstancePool';
import { prepareUITestEnv } from '../../lib/test-utils';
import { observable, observableField } from '../../lib/decorators';
import { HsObservable, HsScreenViewModel, HsViewModel, HsViewModelContract } from '../../hosanna-api';

class Player extends HsObservable {
  @observableField position = 0;
}

class ScreenModel extends HsViewModel {
  override contractName = 'Screen';
  @observableField status = 'idle';
  @observable(['position']) player?: Player;
  events: string[] = [];
  playerUpdates = 0;

  protected override onObservableFieldUpdated(): void {
    this.playerUpdates += 1;
  }
  override start(context?: unknown): void {
    this.events.push(`start:${String((context as any)?.width)}`);
    this.status = 'loading';
  }
  override suspend(): void {
    this.events.push('suspend');
  }
  override resume(context?: unknown): void {
    this.events.push(`resume:${String((context as any)?.width)}`);
  }
  override dispose(): void {
    this.events.push('dispose');
    super.dispose();
  }
  protected override describeContract(contract: HsViewModelContract): void {
    contract.state('status', () => this.status);
    contract.action('SetStatus', (input) => { this.status = String(input['value']); });
  }
}

class ScreenView extends BaseView<ViewState> {
  override viewModel = this.createViewModel();
  changes: string[] = [];
  focusTargets: string[] = [];

  protected override createViewModel(): ScreenModel {
    return new ScreenModel();
  }

  protected override getViewModelContext(): unknown {
    return { width: 1920 };
  }

  protected override onViewModelChanged(field: string): boolean {
    this.changes.push(field);
    return true;
  }

  protected override applyViewModelFocus(target: string): void {
    this.focusTargets.push(target);
  }
}

class PlainView extends BaseView<ViewState> {
}

describe('BaseView viewModel', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        focusManager: { focusedView: undefined },
      },
      __hs_ioc: {
        resolve: vi.fn().mockReturnValue(undefined),
      },
    });
  });

  it('starts the model on first appear, suspends on disappear and resumes on the next appear', () => {
    const view = new ScreenView();
    const model = view.viewModel;

    view.onAppear();
    view.onDisappear();
    view.onAppear();

    expect(model.events).toEqual(['start:1920', 'suspend', 'resume:1920']);
  });

  it('observes the model from the first lifecycle event and marks the view for re-render', () => {
    const view = new ScreenView();

    view.onAppear();
    view.viewModel.status = 'loaded';

    expect(view.changes).toEqual(['status', 'status']);
    expect((view as any).isDirty).toBe(true);
  });

  it('applies the focus target the model sets', () => {
    const view = new ScreenView();
    view.bindViewModel();

    view.viewModel.focus = 'content';

    expect(view.focusTargets).toEqual(['content']);
  });

  it('disposes its own model on unmount and holds a fresh one for the next mount', () => {
    const view = new ScreenView();
    const first = view.viewModel;
    view.onAppear();

    view.onUnmount();

    expect(first.events).toEqual(['start:1920', 'dispose']);
    expect(first.isDisposed).toBe(true);
    expect(view.viewModel).not.toBe(first);
    view.onAppear();
    expect(view.viewModel.events).toEqual(['start:1920']);
  });

  it('disposes an owned model on aggregate removal and ignores its later changes', () => {
    const view = new ScreenView();
    const model = view.viewModel;
    const player = new Player();
    model.player = player;
    view.onAppear();
    view.changes = [];

    view.onDidRemoveFromAggregateView({} as any);
    model.status = 'late completion';
    player.position = 5;

    expect(model.events).toEqual(['start:1920', 'dispose']);
    expect(model.isDisposed).toBe(true);
    expect(model.playerUpdates).toBe(0);
    expect(view.changes).toEqual([]);
    expect(view.viewModel).not.toBe(model);
    expect(view.viewModel.events).toEqual([]);
  });

  it('disposes once when removal is followed by repeated removal and unmount', () => {
    const view = new ScreenView();
    const model = view.viewModel;
    view.onAppear();
    view.onDisappear();

    view.onDidRemoveFromAggregateView({} as any);
    const replacement = view.viewModel;
    view.onDidRemoveFromAggregateView({} as any);
    view.onUnmount();

    expect(model.events).toEqual(['start:1920', 'suspend', 'dispose']);
    expect(view.viewModel).toBe(replacement);
    expect(replacement.events).toEqual([]);
    expect(replacement.isDisposed).toBe(false);
    view.onAppear();
    expect(replacement.events).toEqual(['start:1920']);
  });

  it('disposes a removed model that has never appeared without starting its replacement', () => {
    const view = new ScreenView();
    const model = view.viewModel;

    view.onDidRemoveFromAggregateView({} as any);
    view.onUnmount();

    expect(model.events).toEqual(['dispose']);
    expect(model.isDisposed).toBe(true);
    expect(view.viewModel.events).toEqual([]);
    expect(view.viewModel.isDisposed).toBe(false);
  });

  it('suspends a hidden model only once and resumes the same model when shown again', () => {
    const view = new ScreenView();
    const model = view.viewModel;
    view.onAppear();

    view.onDisappearFromAggregateView({} as any);
    view.onDisappear();
    view.onDidReappearInAggregateView({} as any);

    expect(view.viewModel).toBe(model);
    expect(model.events).toEqual(['start:1920', 'suspend', 'resume:1920']);
    expect(model.isDisposed).toBe(false);
  });

  it('disposes an owned model without a replacement factory instead of restarting it', () => {
    const view = new PlainView();
    const model = new ScreenModel();
    view.viewModel = model;
    view.onAppear();

    view.onDidRemoveFromAggregateView({} as any);
    view.onUnmount();
    view.onAppear();

    expect(model.events).toEqual(['start:undefined', 'dispose']);
    expect(model.isDisposed).toBe(true);
    expect(view.viewModel).toBeUndefined();
  });

  it('uses a model passed by a parent and never disposes it', () => {
    const view = new ScreenView();
    const own = view.viewModel;
    const passed = new ScreenModel();
    const player = new Player();
    passed.player = player;

    view.setState({ viewModel: passed });
    view.onAppear();
    view.onUnmount();
    player.position = 5;

    expect(view.viewModel).toBe(passed);
    expect(own.isDisposed).toBe(true);
    expect(passed.events).toEqual(['start:1920', 'suspend']);
    expect(passed.isDisposed).toBe(false);
    expect(passed.playerUpdates).toBe(1);
  });

  it('stops observing a parent\'s model after unmount', () => {
    const view = new ScreenView();
    const passed = new ScreenModel();
    view.setState({ viewModel: passed });
    view.onAppear();
    view.changes = [];

    view.onUnmount();
    passed.status = 'later';

    expect(view.changes).toEqual([]);
  });

  it('detaches a parent model on removal without disposing or suspending it twice', () => {
    const view = new ScreenView();
    const passed = new ScreenModel();
    const player = new Player();
    passed.player = player;
    view.setState({ viewModel: passed });
    view.onAppear();
    view.onDisappear();
    view.changes = [];

    view.onDidRemoveFromAggregateView({} as any);
    view.onUnmount();
    passed.status = 'late completion';
    player.position = 5;

    expect(view.viewModel).toBe(passed);
    expect(passed.events).toEqual(['start:1920', 'suspend']);
    expect(passed.isDisposed).toBe(false);
    expect(passed.playerUpdates).toBe(1);
    expect(view.changes).toEqual([]);
    view.onAppear();
    expect(passed.events).toEqual(['start:1920', 'suspend', 'resume:1920']);
  });

  it('returns to a model of its own when the view is reused from the pool', () => {
    const view = new ScreenView();
    const passed = new ScreenModel();
    view.setState({ viewModel: passed });
    (view as any).instancePool = { getClassDefaults: () => undefined };

    view.onWillReuse();

    expect(view.viewModel).not.toBe(passed);
    expect(view.viewModel.isDisposed).toBe(false);
    view.onAppear();
    expect(view.viewModel.events).toEqual(['start:1920']);
  });

  it('replaces its owned model when reused directly without an unmount', () => {
    const view = new ScreenView();
    const model = view.viewModel;
    view.onAppear();
    (view as any).instancePool = { getClassDefaults: () => undefined };

    view.onWillReuse();
    view.onAppear();
    model.status = 'late completion';

    expect(model.events).toEqual(['start:1920', 'dispose']);
    expect(model.isDisposed).toBe(true);
    expect(view.viewModel).not.toBe(model);
    expect(view.viewModel.events).toEqual(['start:1920']);
    expect(view.viewModel.status).toBe('loading');
    expect(view.changes).toEqual(['status', 'status']);
  });

  it('keeps the configured model on first pool acquisition and replaces it on later reuse', () => {
    const pool = new InstancePool();
    const constructedModels: ScreenModel[] = [];
    class ConfiguredScreenView extends ScreenView {
      constructor() {
        super();
        this.instancePool = pool;
        this.viewModel.status = 'configured';
        constructedModels.push(this.viewModel);
      }
    }

    const view = pool.get('ConfiguredScreenView', ConfiguredScreenView);
    const model = constructedModels[0];

    expect(view.viewModel).toBe(model);
    expect(model.status).toBe('configured');
    expect(model.events).toEqual([]);
    expect(model.isDisposed).toBe(false);
    view.onAppear();
    pool.release(view);
    const reused = pool.get('ConfiguredScreenView', ConfiguredScreenView);
    expect(reused).toBe(view);
    expect(model.events).toEqual(['start:1920', 'dispose']);
    expect(reused.viewModel).not.toBe(model);
    expect(reused.viewModel.isDisposed).toBe(false);
    reused.onAppear();
    expect(reused.viewModel.events).toEqual(['start:1920']);
  });

  it('keeps an owned model without a factory on first pool acquisition', () => {
    const pool = new InstancePool();
    const model = new ScreenModel();
    class AssignedModelView extends PlainView {
      constructor() {
        super();
        this.instancePool = pool;
        this.viewModel = model;
      }
    }

    const view = pool.get('AssignedModelView', AssignedModelView);

    expect(view.viewModel).toBe(model);
    expect(model.events).toEqual([]);
    expect(model.isDisposed).toBe(false);
    view.onAppear();
    expect(model.events).toEqual(['start:undefined']);
    view.onUnmount();
    expect(model.events).toEqual(['start:undefined', 'dispose']);
  });

  it('uses the replacement prepared at removal when reused from the pool', () => {
    const view = new ScreenView();
    const model = view.viewModel;
    view.onAppear();
    view.onDidRemoveFromAggregateView({} as any);
    const replacement = view.viewModel;
    (view as any).instancePool = { getClassDefaults: () => undefined };

    view.onUnmount();
    view.onWillReuse();
    view.onAppear();

    expect(model.events).toEqual(['start:1920', 'dispose']);
    expect(view.viewModel).toBe(replacement);
    expect(replacement.events).toEqual(['start:1920']);
    expect(replacement.isDisposed).toBe(false);
  });

  it('suspends and detaches a parent model when reused directly without an unmount', () => {
    const view = new ScreenView();
    const passed = new ScreenModel();
    view.setState({ viewModel: passed });
    view.onAppear();
    view.changes = [];
    (view as any).instancePool = { getClassDefaults: () => undefined };

    view.onWillReuse();
    passed.status = 'late completion';

    expect(passed.events).toEqual(['start:1920', 'suspend']);
    expect(passed.isDisposed).toBe(false);
    expect(view.changes).toEqual([]);
    expect(view.viewModel).not.toBe(passed);
    view.onAppear();
    expect(view.viewModel.events).toEqual(['start:1920']);
  });

  it('can be driven through the contract with no view at all', () => {
    const model = new ScreenModel();

    expect(model.inspect()).toEqual({
      name: 'Screen',
      state: { focus: '', status: 'idle' },
      actions: ['Start', 'Suspend', 'Resume', 'Refresh', 'Cancel', 'Dispose', 'Focused', 'Key', 'SetStatus'],
    });
    expect(model.perform('Start', { context: { width: 1280 } })).toBe(true);
    expect(model.perform('SetStatus', { value: 'ready' })).toBe(true);
    expect(model.perform('Unknown')).toBe(false);
    expect(model.events).toEqual(['start:1280']);
    expect(model.inspect().state).toEqual({ focus: '', status: 'ready' });
  });

  it('takes focus reports and keys through the contract, and shows the requested focus', () => {
    class FocusModel extends HsViewModel {
      override contractName = 'Focus';
      seen: string[] = [];
      override focused(target: string): void { this.seen.push(`focused:${target}`); }
      override onKey(key: string, isPress: boolean): boolean { this.seen.push(`key:${key}:${isPress}`); return key === 'back'; }
    }
    const model = new FocusModel();

    expect(model.perform('Focused', { id: 'results' })).toBe(true);
    expect(model.perform('Key', { key: 'back' })).toBe(true);
    expect(model.seen).toEqual(['focused:results', 'key:back:true']);
    expect(model.inspect().state).toEqual({ focus: '' });
    model.focus = 'query';
    expect(model.inspect().state).toEqual({ focus: 'query' });
    expect(model.getContract().getActionInputs('Focused')).toEqual({ id: 'string' });
    expect(model.getContract().getActionInputs('Key')).toEqual({ key: 'string' });
  });

  it('does nothing for a view without a model', () => {
    const view = new PlainView();

    expect(() => {
      view.onAppear();
      view.onDisappear();
      view.onUnmount();
    }).not.toThrow();
    expect(view.viewModel).toBeUndefined();
  });

  it('gives a screen model the standard state without declaring it', () => {
    class LoadingModel extends HsScreenViewModel {
      override contractName = 'Loading';
      failed = false;
      override get hasError(): boolean { return this.failed; }
    }
    const model = new LoadingModel();
    const changes: string[] = [];
    model.addObserver('requesting', { _hid: 'observer' } as any, () => { changes.push('requesting'); });

    expect(model.focus).toBe('');
    expect(model.inspect().state).toEqual({ focus: '', requesting: false, hasError: false, canRetry: false });
    model.requesting = true;
    model.failed = true;
    expect(model.inspect().state).toEqual({ focus: '', requesting: true, hasError: true, canRetry: true });
    expect(changes).toEqual(['requesting']);
  });

  describe('keys', () => {
    function keyEvent(key: string, isKeyPress: boolean): any {
      return { key, isKeyPress, isKeyRelease: !isKeyPress, preventDefault: false };
    }

    it('offers a key to the model before the view and stops when the model handles it', () => {
      const view = new KeyView();
      const handled: string[] = [];
      (view as any).eventHandlers['onInputEvent'] = (event: any) => { handled.push(event.key); };

      const back = keyEvent('back', true);
      view.onInputEvent(back);
      const play = keyEvent('play', true);
      view.onInputEvent(play);

      expect(view.viewModel.keys).toEqual(['back:press', 'play:press']);
      expect(back.preventDefault).toBe(true);
      expect(play.preventDefault).toBe(false);
      expect(handled).toEqual(['play']);
    });

    it('sends releases and skips events that are neither press nor release', () => {
      const view = new KeyView();

      view.onInputEvent(keyEvent('ok', false));
      view.onInputEvent({ key: 'ok', isKeyPress: false, isKeyRelease: false } as any);

      expect(view.viewModel.keys).toEqual(['ok:release']);
    });
  });

  describe('focus', () => {
    function focusEvent(id: string): any {
      return { type: 'focusedChildChange', view: { id }, focusTarget: { id }, isOwner: false };
    }

    it('applies a repeated request for the same target', () => {
      const view = new ScreenView();
      view.bindViewModel();

      view.viewModel.focus = 'content';
      view.viewModel.focus = 'content';

      expect(view.focusTargets).toEqual(['content', 'content']);
    });

    it('reports where focus really is, once', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.moveRealFocus('menu');
      // The owner is notified a second time, and a late event can name an older target.
      view.notifyOnFocusedChildChange(focusEvent('menu'));
      view.notifyOnFocusedChildChange(focusEvent('stale'));
      view.moveRealFocus('grid');

      expect(view.viewModel.reports).toEqual(['menu', 'grid']);
    });

    it('does not report focus the model asked for', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.viewModel.focus = 'row';

      expect(view.realFocusId).toBe('row-cell');
      expect(view.viewModel.reports).toEqual([]);
      expect(view.viewModel.focus).toBe('row');
    });

    it('lets the model redirect a reported focus without looping', () => {
      const view = new FocusView();
      view.bindViewModel();
      view.viewModel.redirects = { locked: 'open' };

      view.moveRealFocus('locked');
      view.notifyOnFocusedChildChange(focusEvent('locked'));

      expect(view.viewModel.reports).toEqual(['locked']);
      expect(view.applied).toEqual(['open']);
      expect(view.realFocusId).toBe('open-cell');
    });

    it('applies a request again once its target has rendered', () => {
      const view = new FocusView();
      view.bindViewModel();

      // The model reveals a control and asks for focus on it before the view has rendered it.
      view.viewModel.focus = 'retry';
      view.readyTargets = ['retry'];
      (view as any).applyPendingViewModelFocus();
      (view as any).applyPendingViewModelFocus();

      expect(view.applied).toEqual(['retry', 'retry']);
      expect(view.viewModel.reports).toEqual([]);
    });

    it('does not repeat a request whose target was already rendered', () => {
      const view = new FocusView();
      view.bindViewModel();
      view.readyTargets = ['row'];

      view.viewModel.focus = 'row';
      (view as any).applyPendingViewModelFocus();

      expect(view.applied).toEqual(['row']);
    });

    it('drops a waiting request when the user moves focus first', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.viewModel.focus = 'retry';
      view.moveRealFocus('menu');
      view.readyTargets = ['retry'];
      (view as any).applyPendingViewModelFocus();

      expect(view.applied).toEqual(['retry']);
      expect(view.viewModel.reports).toEqual(['menu']);
    });

    it('drops a waiting request when the model clears its target', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.viewModel.focus = 'retry';
      view.viewModel.focus = '';
      view.readyTargets = ['retry'];
      (view as any).applyPendingViewModelFocus();

      expect(view.applied).toEqual(['retry']);
    });

    it('drops a waiting request when focus has left for a view outside this one', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.viewModel.focus = 'retry';
      // A sibling took focus. This view is not told, because the change is not beneath it.
      (view as any).focusManager.focusedView = { id: 'sibling', _hid: 'sibling-hid' };
      view.readyTargets = ['retry'];
      (view as any).applyPendingViewModelFocus();
      (view as any).focusManager.focusedView = undefined;
      (view as any).applyPendingViewModelFocus();

      expect(view.applied).toEqual(['retry']);
    });

    it('applies a waiting request while focus is still inside this view', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.viewModel.focus = 'retry';
      (view as any).focusManager.focusedView = { id: 'retry-cell', _hid: 'cell-hid', parent: view };
      view.readyTargets = ['retry'];
      (view as any).applyPendingViewModelFocus();

      expect(view.applied).toEqual(['retry', 'retry']);
    });

    it('reports again after the user leaves a requested target', () => {
      const view = new FocusView();
      view.bindViewModel();

      view.viewModel.focus = 'row';
      view.moveRealFocus('menu');
      view.viewModel.focus = 'row';

      expect(view.viewModel.reports).toEqual(['menu']);
      expect(view.applied).toEqual(['row', 'row']);
    });
  });
});

class KeyModel extends HsViewModel {
  keys: string[] = [];

  override onKey(key: string, isPress: boolean): boolean {
    this.keys.push(`${key}:${isPress ? 'press' : 'release'}`);
    return key === 'back';
  }
}

class KeyView extends BaseView<ViewState> {
  override viewModel = this.createViewModel();

  protected override createViewModel(): KeyModel {
    return new KeyModel();
  }
}

class FocusModel extends HsViewModel {
  reports: string[] = [];
  redirects: Record<string, string> = {};

  override focused(target: string): void {
    this.reports.push(target);
    const redirect = this.redirects[target];
    if (redirect) {
      this.focus = redirect;
    }
  }
}

/** Stands in for the focus manager: a requested target focuses its first cell and notifies, as a group does. */
class FocusView extends BaseView<ViewState> {
  override viewModel = this.createViewModel();
  applied: string[] = [];
  realFocusId = '';
  /** Targets this view has rendered. The existing cases leave it empty: nothing is rendered in them. */
  readyTargets: string[] = [];

  constructor() {
    super();
    (this as any).focusManager = { focusedView: undefined };
    (this as any).getViewById = (id: string) => (
      this.readyTargets.includes(id) ? { id, canReceiveFocus: true, visible: true } : undefined
    );
  }

  protected override createViewModel(): FocusModel {
    return new FocusModel();
  }

  moveRealFocus(id: string): void {
    this.realFocusId = id;
    // Focus beneath this view: the focused view's parent chain reaches it.
    (this as any).focusManager.focusedView = { id, _hid: `${id}-hid`, parent: this };
    this.notifyOnFocusedChildChange({ type: 'focusedChildChange', view: { id }, focusTarget: { id }, isOwner: false } as any);
  }

  protected override applyViewModelFocus(target: string): void {
    this.applied.push(target);
    this.moveRealFocus(`${target}-cell`);
  }
}
