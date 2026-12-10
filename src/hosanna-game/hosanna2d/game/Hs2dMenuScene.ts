import type { GameInput } from '../../core/GameInput';
import type { GameScreen } from '../../core/types';
import { Hs2dSceneMenu, type Hs2dSceneMenuOptions } from '../../ui/Hs2dSceneMenu';
import { Hs2dScene } from './Hs2dScene';

export interface Hs2dMenuSceneOptions {
  /** Menu declaration; selection routes to onMenuSelect. */
  menu: Omit<Hs2dSceneMenuOptions, 'onSelect'>;
  /** Screen clear before the menu draws; omit to render over existing content. */
  clearColor?: number;
}

/**
 * A scene that IS a menu: subclasses declare items/title via options and
 * implement onMenuSelect; this base owns the Hs2dSceneMenu (cached button
 * surfaces, focus routing) and the update/render loop. Override handleInput
 * for scene-specific shortcuts (back to exit, play to start) — it runs before
 * menu navigation.
 */
export abstract class Hs2dMenuScene extends Hs2dScene {
  protected readonly menu: Hs2dSceneMenu;
  private readonly clearColor?: number;

  constructor(options: Hs2dMenuSceneOptions) {
    super();
    this.clearColor = options.clearColor;
    this.menu = new Hs2dSceneMenu({
      ...options.menu,
      onSelect: id => this.onMenuSelect(id),
    });
  }

  /** Fires with the focused item id on OK. */
  protected abstract onMenuSelect(id: string): void;

  /** Scene-specific shortcuts; return true to consume the input. */
  protected handleInput(_input: GameInput): boolean {
    return false;
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release && !input.axis) continue;
      if (this.handleInput(input)) return;
      if (this.menu.handleInput(input)) return;
    }
  }

  override render(screen: GameScreen): void {
    if (this.clearColor !== undefined) {
      screen.Clear(this.clearColor);
    }
    this.menu.draw(screen);
  }
}
