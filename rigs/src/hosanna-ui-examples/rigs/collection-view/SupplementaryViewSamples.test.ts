/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SupplementaryViewSampleFooter,
  SupplementaryViewSampleHeader,
} from './SupplementaryViewSamples';
import { applyDataMap } from '@hs-src/hosanna-ui/lib/FragmentUtils';

vi.mock('@hs-src/hosanna-ui/lib/FragmentUtils', () => ({
  applyDataMap: vi.fn(),
}));
vi.mock('@hs-src/hosanna-ui/lib/FragmentComputed', () => ({
  applyFragmentComputed: vi.fn().mockReturnValue({}),
}));
vi.mock('@hs-src/hosanna-ui/lib/FragmentConstraints', () => ({
  applyFragmentConstraints: vi.fn(),
}));

function makeProvider(fragment: any): any {
  return {
    getViewFragmentByStyleKey: vi.fn().mockReturnValue(fragment),
    appendChild: vi.fn(),
    markFragmentForRemoval: vi.fn(),
    releaseFragment: vi.fn(),
  };
}

describe('supplementary view samples', () => {
  let headerFragment: any;
  let footerFragment: any;

  beforeEach(() => {
    headerFragment = {
      id: 'sample-header',
      styleKey: 'headerComponents.supplementaryViewSample',
      view: { visible: true, translation: [0, 0] },
      viewStatus: 'normal',
      dataMap: { view: {}, data: {}, fn: {} },
      viewsById: {},
      $supportsDataMap: true,
    };
    footerFragment = {
      id: 'sample-footer',
      styleKey: 'footerComponents.supplementaryViewSample',
      view: { visible: true, translation: [0, 0] },
      viewStatus: 'normal',
      dataMap: { view: {}, data: {}, fn: {} },
      viewsById: {
        statusLabel: { text: '' },
        progressFill: { width: 0 },
      },
      $supportsDataMap: false,
    };
  });

  it('measures headers from row content and collapses empty titles', () => {
    const header = new SupplementaryViewSampleHeader();
    const row = {
      container: {},
      content: {
        data: {
          title: 'Featured',
          subtitle: 'Measured by the controller',
          accentColor: '#66E3FF',
        },
      },
      cellSize: [384, 216],
      viewportWidth: 1780,
    } as any;

    header.configure(
      row,
      'header',
      {},
      'headerComponents.supplementaryViewSample',
      makeProvider(headerFragment),
    );
    expect(header.getMeasuredHeight()).toBe(92);
    expect(header.getShouldDisplay()).toBe(true);

    row.content.data.title = '';
    header.updateContent();
    expect(header.getMeasuredHeight()).toBe(0);
    expect(header.getShouldDisplay()).toBe(false);

    row.content.data = { title: 42, subtitle: { text: 'not renderable' } };
    header.updateContent();
    expect(header.getMeasuredHeight()).toBe(0);
    expect(header.getShouldDisplay()).toBe(false);
    expect(applyDataMap).toHaveBeenLastCalledWith(
      headerFragment,
      expect.objectContaining({ title: '', subtitle: '', headerHeight: 0 }),
    );

    row.content.data = { title: '  Featured  ', subtitle: '   ' };
    header.updateContent();
    expect(header.getMeasuredHeight()).toBe(60);
    expect(header.getShouldDisplay()).toBe(true);
    expect(applyDataMap).toHaveBeenLastCalledWith(
      headerFragment,
      expect.objectContaining({ title: 'Featured', subtitle: '', headerHeight: 60 }),
    );
  });

  it('writes one total focus map, exposes audio guidance, and clears reused content', () => {
    const header = new SupplementaryViewSampleHeader();
    const row = {
      container: {},
      content: {
        data: {
          title: 'Featured',
          subtitle: 'Selectable header',
          accentColor: '#A78BFA',
          accessibilityText: 'Open Featured',
        },
      },
      cellSize: [384, 216],
      viewportWidth: 1780,
    } as any;

    header.configure(
      row,
      'header',
      { isFocusable: true },
      'headerComponents.supplementaryViewSample',
      makeProvider(headerFragment),
    );
    expect(header.canReceiveFocus()).toBe(true);
    expect(header.getAudioGuideItem()).toEqual({ text: 'Open Featured', flushPrevious: true });
    expect(applyDataMap).toHaveBeenLastCalledWith(headerFragment, {
      title: 'Featured',
      subtitle: 'Selectable header',
      accentColor: '#A78BFA',
      accessibilityText: 'Open Featured',
      focused: false,
      unfocused: true,
      titleColor: '#FFFFFF',
      headerHeight: 92,
    });

    header.setFocused(true);
    expect(applyDataMap).toHaveBeenLastCalledWith(headerFragment, expect.objectContaining({ focused: true }));

    header.setFocused(false);
    row.content.data = {};
    header.updateContent({ isFocusable: false });
    expect(header.canReceiveFocus()).toBe(false);
    expect(header.getAudioGuideItem()).toBeUndefined();
    expect(applyDataMap).toHaveBeenLastCalledWith(headerFragment, {
      title: '',
      subtitle: '',
      accentColor: '#66E3FF',
      accessibilityText: '',
      focused: false,
      unfocused: true,
      titleColor: '#FFFFFF',
      headerHeight: 0,
    });

    header.onWillRelease();
    expect(header.fragment).toBeUndefined();
    header.onWillReuse();
    expect(header.getMeasuredHeight()).toBe(0);
  });

  it('updates a passive footer from continuous presentation state', () => {
    const footer = new SupplementaryViewSampleFooter();
    const row = {
      container: {},
      content: { data: {}, items: new Array(10).fill({}) },
      cellSize: [384, 216],
    } as any;

    footer.configure(
      row,
      'footer',
      {
        height: 44,
        presentationUpdateMode: 'continuous',
      },
      'footerComponents.supplementaryViewSample',
      makeProvider(footerFragment),
    );
    footer.updatePresentation({
      rowIndex: 0,
      itemCount: 10,
      focusedIndex: 3,
      targetIndex: 3,
      presentationIndex: 3,
      firstVisibleIndex: 2,
      lastVisibleIndex: 6,
      virtualPosition: 820,
      progress: 1,
      isAnimating: false,
    });

    expect(footer.getMeasuredHeight()).toBe(44);
    expect(footerFragment.viewsById.statusLabel.text).toBe('Item 4 of 10 · visible 3–7');
    expect(footerFragment.viewsById.progressFill.width).toBe(500);

    footer.updatePresentation({
      rowIndex: 0,
      itemCount: 10,
      focusedIndex: 3,
      targetIndex: 3,
      presentationIndex: 3,
      firstVisibleIndex: 3,
      lastVisibleIndex: 7,
      virtualPosition: 900,
      progress: 1,
      isAnimating: false,
    });
    expect(footerFragment.viewsById.statusLabel.text).toBe('Item 4 of 10 · visible 4–8');
  });
});
