import { describe, expect, it, vi } from 'vitest';
import { GameJsonAppConfig } from './GameJsonAppConfig';
import { GameUiStyleResolver } from './StyleResolver';

describe('GameUiStyleResolver', () => {
  it('resolves default styles', () => {
    const appConfig = { get: vi.fn().mockReturnValue({ width: 100, color: '#fff' }) };
    const resolver = new GameUiStyleResolver(appConfig as never);

    expect(resolver.resolve({ defaultStyleKey: 'game.ui.Button.default' })).toMatchObject({
      width: 100,
      color: '#fff',
    });
  });

  it('merges explicit style key over default style key', () => {
    const appConfig = {
      get: vi.fn((key: string) => key === 'default' ? { width: 100, color: '#fff' } : { color: '#000' }),
    };
    const resolver = new GameUiStyleResolver(appConfig as never);

    expect(resolver.resolve({ defaultStyleKey: 'default', styleKey: 'override' })).toMatchObject({
      width: 100,
      color: '#000',
    });
  });

  it('uses explicit props over app config styles', () => {
    const appConfig = { get: vi.fn().mockReturnValue({ width: 100, color: '#fff' }) };
    const resolver = new GameUiStyleResolver(appConfig as never);

    expect(resolver.resolve({ defaultStyleKey: 'default', width: 220 })).toMatchObject({
      width: 220,
      color: '#fff',
    });
  });

  it('ignores missing style keys', () => {
    const appConfig = { get: vi.fn().mockReturnValue(undefined) };
    const resolver = new GameUiStyleResolver(appConfig as never);

    expect(resolver.resolve({ styleKey: 'missing', width: 12 })).toMatchObject({ width: 12 });
  });

  it('resolves extended styles from dotted JSON config paths', () => {
    const appConfig = new GameJsonAppConfig({
      game: {
        ui: {
          Button: {
            default: {
              focusedBackgroundColor: '#FACC15',
              focusedBorderColor: '#FFFFFF',
              color: '#FFFFFF',
            },
          },
        },
        menu: {
          Button: {
            default: {
              $extends: 'game.ui.Button.default',
              backgroundColor: '#172033',
              focusedBackgroundColor: '#FACC15',
            },
          },
        },
      },
    });
    const resolver = new GameUiStyleResolver(appConfig);

    expect(resolver.resolve({ styleKey: 'game.menu.Button.default', width: 500 })).toMatchObject({
      backgroundColor: '#172033',
      focusedBackgroundColor: '#FACC15',
      focusedBorderColor: '#FFFFFF',
      color: '#FFFFFF',
      width: 500,
    });
  });
});
