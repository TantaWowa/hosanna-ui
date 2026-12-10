/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { CustomViewRowLayout } from './CustomViewRowLayout';
import { CustomViewRow } from './CustomViewRow';
import { RenderEvent } from './CollectionViewAPI';

describe('CustomViewRowLayout', () => {
  let layout: CustomViewRowLayout;
  let row: CustomViewRow;

  beforeEach(() => {
    new IoCContainer([
      { key: 'instancePool', value: { get: vi.fn(), release: vi.fn() } },
      { key: 'nodePool', value: { get: vi.fn(), release: vi.fn() } },
      { key: 'fontManager', value: { getFontWithKey: vi.fn() } },
      { key: 'viewFragmentProvider', value: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() } },
    ]);
    layout = new CustomViewRowLayout();
    row = {
      isOnScreen: false,
      xOffset: 0,
      screenYPosition: 0,
      headerHeight: 0,
      cellSize: [800, 120],
      customView: {
        translation: [0, 0],
        renderer: { visible: false },
      },
    } as unknown as CustomViewRow;
    layout.assignRow(row);
  });

  it('reports a single virtual item regardless of row content', () => {
    expect(layout.numberOfItems).toBe(1);
    expect(layout.getVirtualRowIndex(0)).toBe(0);
    expect(layout.getVirtualRowsCount()).toBe(1);
  });

  it('render updates custom view renderer translation from event position', () => {
    layout.render({ position: 275 } as RenderEvent);

    expect((row.customView!.renderer as any).translation).toEqual([0, 275]);
  });

  it('render defaults to a zero position when the event has no position', () => {
    layout.render({} as RenderEvent);

    expect((row.customView!.renderer as any).translation).toEqual([0, 0]);
  });

  it('render is a no-op when the custom view is undefined', () => {
    (row as any).customView = undefined;

    expect(() => layout.render({ position: 275 } as RenderEvent)).not.toThrow();
  });

  it('render is a no-op when the custom view renderer is undefined', () => {
    (row.customView as any).renderer = undefined;

    expect(() => layout.render({ position: 275 } as RenderEvent)).not.toThrow();
    expect((row.customView as any).translation).toEqual([0, 0]);
  });

  it('onEnterScreen marks row on-screen and shows custom view renderer', () => {
    const configureFooter = vi.spyOn(layout, 'configureFooter');

    layout.onEnterScreen();

    expect(row.isOnScreen).toBe(true);
    expect(row.customView!.renderer!.visible).toBe(true);
    expect(configureFooter).toHaveBeenCalledWith(false);
  });

  it('onEnterScreen positions the custom view before making it visible', () => {
    const rendererWrites: Array<{ property: string; value: unknown }> = [];
    let translation: [number, number] = [0, 0];
    let visible = false;
    const renderer = {
      get translation() {
        return translation;
      },
      set translation(value: [number, number]) {
        translation = value;
        rendererWrites.push({ property: 'translation', value });
      },
      get visible() {
        return visible;
      },
      set visible(value: boolean) {
        visible = value;
        rendererWrites.push({ property: 'visible', value });
      },
    };
    row.lastRenderedY = 24;
    (row.customView as any).renderer = renderer;

    layout.onEnterScreen();

    expect(rendererWrites).toEqual([
      { property: 'translation', value: [0, 24] },
      { property: 'visible', value: true },
    ]);
  });

  it('onExitScreen marks row off-screen and hides custom view renderer', () => {
    row.isOnScreen = true;
    row.customView!.renderer!.visible = true;

    layout.onExitScreen();

    expect(row.isOnScreen).toBe(false);
    expect(row.customView!.renderer!.visible).toBe(false);
  });
});
