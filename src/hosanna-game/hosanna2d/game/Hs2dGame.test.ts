import { describe, expect, it } from 'vitest';
import { GameInput } from '../../core/GameInput';
import type { GameScreen } from '../../core/types';
import { Hs2dGame } from './Hs2dGame';
import { Hs2dOverlayScene } from './Hs2dOverlayScene';
import { Hs2dScene } from './Hs2dScene';

class TraceScene extends Hs2dScene {
  readonly events: string[] = [];

  constructor(readonly name: string) {
    super();
  }

  override onEnter(): void {
    this.events.push(`${this.name}:enter`);
  }

  override onExit(): void {
    this.events.push(`${this.name}:exit`);
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.events.push(`${this.name}:update:${deltaMs}:${inputs.length}`);
  }

  override render(_screen: GameScreen): void {
    this.events.push(`${this.name}:render`);
  }

  override dispose(): void {
    this.events.push(`${this.name}:dispose`);
  }
}

class TraceOverlayScene extends Hs2dOverlayScene {
  readonly events: string[] = [];

  constructor(readonly name: string, options?: { pauseBelow?: boolean }) {
    super(options);
  }

  override onEnter(): void {
    this.events.push(`${this.name}:enter`);
  }

  override onExit(): void {
    this.events.push(`${this.name}:exit`);
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.events.push(`${this.name}:update:${deltaMs}:${inputs.length}`);
  }

  override render(_screen: GameScreen): void {
    this.events.push(`${this.name}:render`);
  }

  override dispose(): void {
    this.events.push(`${this.name}:dispose`);
  }
}

describe('Hs2dGame', () => {
  it('replaces the active scene and disposes the previous scene', () => {
    const game = new Hs2dGame();
    const first = new TraceScene('first');
    const second = new TraceScene('second');

    game.replaceScene(first);
    game.replaceScene(second);

    expect(first.events).toEqual(['first:enter', 'first:exit', 'first:dispose']);
    expect(second.events).toEqual(['second:enter']);
  });

  it('renders an overlay above the base scene', () => {
    const game = new Hs2dGame();
    const base = new TraceScene('base');
    const overlay = new TraceOverlayScene('overlay');

    game.replaceScene(base);
    game.pushScene(overlay);
    game.render({} as GameScreen);

    expect(base.events).toContain('base:render');
    expect(overlay.events).toContain('overlay:render');
    expect([...base.events, ...overlay.events].filter((event) => event.endsWith(':render'))).toEqual([
      'base:render',
      'overlay:render',
    ]);
  });

  it('pauses update below an overlay by default while still rendering below', () => {
    const game = new Hs2dGame();
    const base = new TraceScene('base');
    const overlay = new TraceOverlayScene('overlay');

    game.replaceScene(base);
    game.pushScene(overlay);
    game.update(16, [new GameInput({ buttonCode: 6, press: true })]);
    game.render({} as GameScreen);

    expect(base.events).not.toContain('base:update:16:1');
    expect(base.events).toContain('base:render');
    expect(overlay.events).toContain('overlay:update:16:1');
    expect(overlay.events).toContain('overlay:render');
  });

  it('does not deliver the pushing frame inputs to a scene pushed mid-update', () => {
    const game = new Hs2dGame();
    const overlay = new TraceOverlayScene('overlay');

    class PushingScene extends Hs2dScene {
      override update(_deltaMs: number, _inputs: GameInput[]): void {
        if (game.getCurrentScene() === this) {
          game.pushScene(overlay);
        }
      }
    }

    game.replaceScene(new PushingScene());
    game.update(16, [new GameInput({ buttonCode: 13, button: 'play', press: true })]);

    // the overlay must not see the press that opened it
    expect(overlay.events).toEqual(['overlay:enter']);
    expect(game.getCurrentScene()).toBe(overlay);

    game.update(16, []);
    expect(overlay.events).toContain('overlay:update:16:0');
  });

  it('ends the frame early when the top scene pops itself mid-update', () => {
    const game = new Hs2dGame();
    const base = new TraceScene('base');

    class SelfPoppingOverlay extends Hs2dOverlayScene {
      override update(_deltaMs: number, _inputs: GameInput[]): void {
        game.popScene();
      }
    }

    game.replaceScene(base);
    game.pushScene(new SelfPoppingOverlay());
    game.update(16, []);

    expect(game.getCurrentScene()).toBe(base);
    // the base scene resumes on the NEXT frame, not the popping frame
    expect(base.events.filter((event) => event.startsWith('base:update'))).toEqual([]);

    game.update(20, []);
    expect(base.events).toContain('base:update:20:0');
  });

  it('popping an overlay resumes the base scene', () => {
    const game = new Hs2dGame();
    const base = new TraceScene('base');
    const overlay = new TraceOverlayScene('overlay');

    game.replaceScene(base);
    game.pushScene(overlay);
    game.popScene();
    game.update(20, []);

    expect(overlay.events).toEqual(['overlay:enter', 'overlay:exit', 'overlay:dispose']);
    expect(base.events).toContain('base:update:20:0');
  });
});
