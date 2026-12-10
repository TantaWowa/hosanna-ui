/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionViewSupplementaryView } from './CollectionViewSupplementaryView';
import { ICollectionViewSupplementaryPresentationState } from './CollectionViewAPI';
import { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';
import { applyFragmentComputed } from '@hs-src/hosanna-ui/lib/FragmentComputed';
import { applyFragmentConstraints } from '@hs-src/hosanna-ui/lib/FragmentConstraints';

vi.mock('@hs-src/hosanna-ui/lib/FragmentUtils', () => ({
  applyDataMap: vi.fn(),
}));
vi.mock('@hs-src/hosanna-ui/lib/FragmentComputed', () => ({
  applyFragmentComputed: vi.fn().mockReturnValue({}),
}));
vi.mock('@hs-src/hosanna-ui/lib/FragmentConstraints', () => ({
  applyFragmentConstraints: vi.fn(),
}));

class MeasuredSupplementaryView extends CollectionViewSupplementaryView {
  states: ICollectionViewSupplementaryPresentationState[] = [];

  protected override measureHeight(): number {
    return 72;
  }

  protected override onPresentationChanged(state: ICollectionViewSupplementaryPresentationState): void {
    this.states.push(state);
  }
}

class PreparedSupplementaryView extends MeasuredSupplementaryView {
  protected override prepareFragmentData(
    rowData: Record<string, unknown>,
    state: ICollectionViewSupplementaryPresentationState | undefined,
  ): Record<string, unknown> {
    return { ...rowData, focused: this.isFocused, presentationIndex: state?.presentationIndex ?? -1 };
  }

  override getAudioGuideItem() {
    return { text: 'Featured shows' };
  }
}

class FocusPercentSupplementaryView extends CollectionViewSupplementaryView {
  override supportsRowFocusPercent = true;
  samples: number[] = [];

  protected override onRowFocusPercentChanged(value: number): void {
    this.samples.push(value);
  }
}

function presentationState(overrides: Partial<ICollectionViewSupplementaryPresentationState> = {}): ICollectionViewSupplementaryPresentationState {
  return {
    rowIndex: 1,
    itemCount: 4,
    focusedIndex: 0,
    targetIndex: 0,
    presentationIndex: 0,
    firstVisibleIndex: 0,
    lastVisibleIndex: 2,
    virtualPosition: 0,
    progress: 1,
    isAnimating: false,
    ...overrides,
  };
}

describe('CollectionViewSupplementaryView', () => {
  let fragment: IViewFragment;
  let provider: any;
  let row: any;

  beforeEach(() => {
    fragment = {
      id: 'footer-fragment',
      styleKey: 'footer.pageIndicator',
      view: {
        visible: true,
        translation: [0, 0],
      } as any,
      viewStatus: 'normal' as any,
      dataMap: { view: {}, data: {}, fn: {} },
      viewsById: {},
      $supportsDataMap: false,
    };
    provider = {
      getViewFragmentByStyleKey: vi.fn().mockReturnValue(fragment),
      appendChild: vi.fn(),
      markFragmentForRemoval: vi.fn(),
      releaseFragment: vi.fn(),
    };
    row = {
      container: {},
      content: { data: { title: 'Featured' }, items: new Array(4).fill({}) },
      cellSize: [320, 180],
      viewportWidth: 1000,
    };
  });

  it('owns its fragment and reports subclass measurement', () => {
    const view = new MeasuredSupplementaryView();

    view.configure(row, 'footer', { footerComponent: 'footer.pageIndicator' }, 'footer.pageIndicator', provider);

    expect(view.fragment).toBe(fragment);
    expect(view.getMeasuredHeight()).toBe(72);
    expect(provider.appendChild).toHaveBeenCalledWith(row.container, fragment.view);
    expect(fragment.view.visible).toBe(false);
  });

  it('delivers subscribed row percentages without content, measurement, or layout work', () => {
    const onRowFocus = vi.fn((received: IViewFragment, value: number) => {
      expect(received.rowFocusPercent).toBe(value);
    });
    fragment.callbacks = { onRowFocusPercentChanged: [onRowFocus] };
    const view = new MeasuredSupplementaryView();
    view.configure(row, 'header', {}, 'header.progress', provider);
    vi.mocked(applyDataMap).mockClear();
    vi.mocked(applyFragmentComputed).mockClear();
    vi.mocked(applyFragmentConstraints).mockClear();

    view.setRowFocusPercent(0);
    view.setRowFocusPercent(0.5);
    view.setRowFocusPercent(0.5);
    view.setRowFocusPercent(1);

    expect(view.supportsRowFocusPercent).toBe(true);
    expect(onRowFocus.mock.calls.map((call) => call[1])).toEqual([0, 0.5, 1]);
    expect(view.getMeasuredHeight()).toBe(72);
    expect(view.states).toEqual([]);
    expect(applyDataMap).not.toHaveBeenCalled();
    expect(applyFragmentComputed).not.toHaveBeenCalled();
    expect(applyFragmentConstraints).not.toHaveBeenCalled();
    expect(fragment.focusPercent).toBeUndefined();
  });

  it('leaves unsupported headers and their fragments untouched', () => {
    const view = new CollectionViewSupplementaryView();
    view.configure(row, 'header', {}, 'header.plain', provider);
    const before = { ...fragment };

    view.setRowFocusPercent(1, true);

    expect(view.supportsRowFocusPercent).toBe(false);
    expect(view.rowFocusPercent).toBeUndefined();
    expect(fragment).toEqual(before);
    expect(fragment).not.toHaveProperty('rowFocusPercent');
  });

  it('preserves a custom controller opt-in across release and reuse', () => {
    const view = new FocusPercentSupplementaryView();
    view.configure(row, 'header', {}, '', provider);
    view.setRowFocusPercent(1);
    view.onWillRelease();
    view.onWillReuse();
    view.configure(row, 'header', {}, '', provider);

    expect(view.supportsRowFocusPercent).toBe(true);
    expect(view.rowFocusPercent).toBeUndefined();
    view.setRowFocusPercent(0);
    view.setRowFocusPercent(0, true);
    expect(view.samples).toEqual([1, 0, 0]);
  });

  it('clears fragment-derived support when the same controller binds an unsupported header', () => {
    const onRowFocus = vi.fn();
    fragment.callbacks = { onRowFocusPercentChanged: [onRowFocus] };
    const view = new CollectionViewSupplementaryView();
    view.configure(row, 'header', {}, 'header.progress', provider);
    view.setRowFocusPercent(1);
    view.onWillRelease();
    view.onWillReuse();
    fragment.callbacks = {};
    view.configure(row, 'header', {}, 'header.plain', provider);

    expect(view.supportsRowFocusPercent).toBe(false);
    expect(view.rowFocusPercent).toBeUndefined();
    expect(fragment.rowFocusPercent).toBeUndefined();
    view.setRowFocusPercent(0.5, true);
    expect(onRowFocus).toHaveBeenCalledTimes(1);
  });

  it('publishes the fragment sample before the custom controller hook', () => {
    const view = new FocusPercentSupplementaryView();
    fragment.callbacks = {
      onRowFocusPercentChanged: [vi.fn(() => {
        expect(view.rowFocusPercent).toBe(0.25);
        expect(fragment.rowFocusPercent).toBe(0.25);
      })],
    };
    view.configure(row, 'header', {}, 'header.progress', provider);

    view.setRowFocusPercent(0.25);

    expect(view.samples).toEqual([0.25]);
  });

  it('keeps discrete updates free of scroll-only callback traffic', () => {
    const view = new MeasuredSupplementaryView();
    view.configure(row, 'footer', {}, '', provider);

    view.updatePresentation(presentationState());
    view.updatePresentation(presentationState({ virtualPosition: 40, firstVisibleIndex: 1 }));
    view.updatePresentation(presentationState({ focusedIndex: 1, presentationIndex: 1 }));

    expect(view.states).toHaveLength(2);
  });

  it('refreshes measurement when settings change without replacing the component', () => {
    const view = new CollectionViewSupplementaryView();
    view.configure(row, 'footer', { height: 40 }, '', provider);

    view.updateContent({ height: 64 });

    expect(view.getMeasuredHeight()).toBe(64);
  });

  it('refreshes presentation update mode when settings change', () => {
    const view = new MeasuredSupplementaryView();
    view.configure(row, 'footer', {}, '', provider);
    view.updatePresentation(presentationState());
    view.updatePresentation(presentationState({ virtualPosition: 20 }));

    view.updateContent({ presentationUpdateMode: 'continuous' });
    view.updatePresentation(presentationState({ virtualPosition: 40 }));

    expect(view.states).toHaveLength(2);
  });

  it('delivers scroll-only changes when continuous updates are explicitly enabled', () => {
    const view = new MeasuredSupplementaryView();
    view.configure(row, 'footer', { presentationUpdateMode: 'continuous' }, '', provider);

    view.updatePresentation(presentationState());
    view.updatePresentation(presentationState({ virtualPosition: 40, firstVisibleIndex: 1 }));

    expect(view.states).toHaveLength(2);
  });

  it('releases the owned fragment with the controller lifecycle', () => {
    const view = new CollectionViewSupplementaryView();
    view.configure(row, 'footer', {}, 'footer.pageIndicator', provider);

    view.onWillRelease();

    expect(provider.markFragmentForRemoval).toHaveBeenCalledWith(fragment);
    expect(provider.releaseFragment).toHaveBeenCalledWith(fragment);
    expect(view.fragment).toBeUndefined();
    expect((view as any).row).toBeUndefined();
    expect((view as any).settings).toBeUndefined();
  });

  it('is passive by default and selectable only through explicit opt-in', () => {
    const passive = new MeasuredSupplementaryView();
    passive.configure(row, 'header', {}, '', provider);
    expect(passive.canReceiveFocus()).toBe(false);

    const selectable = new MeasuredSupplementaryView();
    selectable.configure(row, 'header', { isFocusable: true }, '', provider);
    expect(selectable.canReceiveFocus()).toBe(true);
  });

  it('derives interaction bounds from the rendered position, height, and row viewport', () => {
    const view = new MeasuredSupplementaryView();
    view.configure(row, 'header', { isFocusable: true }, '', provider);
    view.renderAt(24, 80);

    expect(view.getInteractionBounds()).toEqual({ x: 24, y: 80, width: 976, height: 72 });
  });

  it('applies exactly one prepared map for configure, presentation, focus, and content transitions', () => {
    fragment.$supportsDataMap = true;
    const view = new PreparedSupplementaryView();
    view.configure(row, 'header', { isFocusable: true }, 'header.show', provider);
    expect(vi.mocked(applyDataMap)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(applyDataMap)).toHaveBeenLastCalledWith(fragment, {
      title: 'Featured', focused: false, presentationIndex: -1,
    });

    view.updatePresentation(presentationState({ presentationIndex: 2 }));
    expect(vi.mocked(applyDataMap)).toHaveBeenCalledTimes(2);
    view.setFocused(true);
    expect(vi.mocked(applyDataMap)).toHaveBeenCalledTimes(3);
    expect(vi.mocked(applyDataMap)).toHaveBeenLastCalledWith(fragment, {
      title: 'Featured', focused: true, presentationIndex: 2,
    });
    view.updateContent();
    expect(vi.mocked(applyDataMap)).toHaveBeenCalledTimes(4);
    expect(view.getAudioGuideItem()).toEqual({ text: 'Featured shows' });
  });
});
