/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { prepareUITestEnv } from '../../lib/test-utils';
import { decorateSafeAreaScreenViews, SafeAreaPresentation } from './SafeAreaScreen';

describe('decorateSafeAreaScreenViews', () => {
  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        instancePool: {
          get: (_key: string, Constructor: new () => unknown) => new Constructor(),
          release: vi.fn(),
        },
      },
      __hs_ioc: { resolve: vi.fn().mockReturnValue(undefined) },
    });
  });

  it('keeps full-bleed screen trees unchanged', () => {
    const views = [{ state: { width: 100, height: 100 } }] as any;
    expect(decorateSafeAreaScreenViews(views, {
      presentation: SafeAreaPresentation.FullBleed,
    })).toBe(views);
  });

  it('puts contained content in a SafeArea over a deterministic unsafe-region fill', () => {
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'hosannaDevice') {
        return { resolutionInfo: { width: 390, height: 844 } } as any;
      }
      if (key === 'instancePool') {
        return {
          get: (_poolKey: string, Constructor: new () => unknown) => new Constructor(),
          release: vi.fn(),
        } as any;
      }
      return undefined as any;
    });
    const views = [{ state: { id: 'content', width: 100, height: 100 } }] as any;

    const result = decorateSafeAreaScreenViews(views, {
      unsafeAreaColor: '#123456',
    })!;
    const root = result[0] as any;

    expect(root.state.id).toBe('safeAreaScreenRoot');
    expect(root.state.width).toBe(390);
    expect(root.state.height).toBe(844);
    expect(root._children[0].state).toMatchObject({
      id: 'safeAreaUnsafeRegionFill',
      color: '#123456',
      width: 390,
      height: 844,
    });
    expect(root._children[1].state.id).toBe('safeAreaContent');
    expect(root._children[1]._children).toBe(views);
    vi.restoreAllMocks();
  });
});
