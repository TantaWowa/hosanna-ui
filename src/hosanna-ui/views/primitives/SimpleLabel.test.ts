/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, expect, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../../async/AsyncApi.ts', () => ({ AsyncCommand: { inject: vi.fn() } }));

import { prepareUITestEnv } from '../../lib/test-utils';
import { SimpleLabelView } from './SimpleLabel';
import { ViewManager } from '../../lib/ViewManager';
import { AppConfig } from '../lib/AppConfig';

describe('SimpleLabelView font reuse', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
        fontManager: { getFontWithKey: vi.fn(), getSimpleLabelFontInfoWithKey: vi.fn() },
        measurementUtils: { getSimpleTextSize: vi.fn(() => ({ width: 0, height: 0 })) },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => key === 'appConfig' ? new AppConfig() : undefined),
      },
    });
  });

  it('resolves the same theme alias again when a pooled SimpleLabel is reused', () => {
    const label = new SimpleLabelView();
    const oldFont = { uri: 'cachefs:/old/body.ttf', size: 28 };
    const nextFont = { uri: 'cachefs:/next/body.ttf', size: 32 };
    const resolveFont = vi.spyOn(label as any, 'getFontWithKey')
      .mockReturnValueOnce(oldFont).mockReturnValueOnce(nextFont);
    const renderer = { mount: vi.fn(), div: {}, update: vi.fn() } as any;
    label.renderer = renderer;
    label.render({ fontKey: 'theme.fonts.body' });
    expect(renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({
      fontUri: oldFont.uri, fontSize: oldFont.size,
    }));

    label.onWillReuse();
    label.render({ fontKey: 'theme.fonts.body' });

    expect(resolveFont).toHaveBeenCalledTimes(2);
    expect(renderer.update).toHaveBeenLastCalledWith(expect.objectContaining({
      fontUri: nextFont.uri, fontSize: nextFont.size,
    }));
  });
});
