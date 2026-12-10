import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import type { Hs2dGame } from '../hosanna2d/game/Hs2dGame';
import type { Hs2dPlayerAssignment } from './Hs2dControllerPresentation';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import { Hs2dControlPlayerPickerScene } from './Hs2dControlPlayerPickerScene';

describe('Hs2dControlPlayerPickerScene', () => {
  it('uses a custom Attack control to claim and release a character', () => {
    const setPlayerAssignments = vi.fn<(assignments: readonly Hs2dPlayerAssignment[]) => void>();
    const controlManager = {
      start: vi.fn(),
      beginPlayerSelection: vi.fn(),
      endPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => [{ playerIndex: 0, deviceId: 'phone-1' }]),
      getPlayerAssignments: vi.fn(() => []),
      setPlayerAssignments,
    } as unknown as Hs2dControlInputManager;
    const scene = new Hs2dControlPlayerPickerScene({
      controlManager,
      characters: [
        { id: 'warrior', name: 'Warrior' },
        { id: 'wizard', name: 'Wizard' },
      ],
    });
    const attack = new GameInput({
      buttonCode: -1,
      button: 'unknown',
      control: 'attack',
      press: true,
      playerIndex: 0,
    });
    const play = new GameInput({ buttonCode: 13, button: 'play', press: true, playerIndex: 0 });
    const game = { popScene: vi.fn() } as unknown as Hs2dGame;

    scene.onEnter(game);
    scene.update(16, [attack]);
    scene.update(16, [play]);
    scene.onExit(game);

    expect(setPlayerAssignments).toHaveBeenCalledWith([
      {
        playerIndex: 0,
        characterId: 'warrior',
        controller: { kind: 'paired', id: 'phone-1', label: 'C1', controllerSlot: 0 },
      },
    ]);

  });

  it('lets the primary player navigate to and confirm a fifth character', () => {
    const onDone = vi.fn();
    const setPlayerAssignments = vi.fn<(assignments: readonly Hs2dPlayerAssignment[]) => void>();
    const controlManager = {
      start: vi.fn(),
      beginPlayerSelection: vi.fn(),
      endPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => [{ playerIndex: 0, deviceId: 'keyboard-0' }]),
      getPlayerAssignments: vi.fn(() => []),
      setPlayerAssignments,
    } as unknown as Hs2dControlInputManager;
    const scene = new Hs2dControlPlayerPickerScene({
      controlManager,
      characters: ['elf', 'wizard', 'knight', 'dragon', 'barbarian'].map((id) => ({ id, name: id })),
      onDone,
    });
    const right = new GameInput({ buttonCode: 0, button: 'right', control: 'move', press: true, playerIndex: 0 });
    const attack = new GameInput({ buttonCode: 0, button: 'unknown', control: 'attack', press: true, playerIndex: 0 });
    const play = new GameInput({ buttonCode: 13, button: 'play', press: true, playerIndex: 0 });
    const game = { popScene: vi.fn() } as unknown as Hs2dGame;

    scene.onEnter(game);
    for (let i = 0; i < 4; i++) scene.update(16, [right]);
    scene.update(16, [attack]);
    scene.update(16, [play]);
    scene.onExit(game);

    expect(setPlayerAssignments).toHaveBeenCalledWith([
      {
        playerIndex: 0,
        characterId: 'barbarian',
        controller: { kind: 'paired', id: 'keyboard-0', label: 'C1', controllerSlot: 0 },
      },
    ]);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('pages the visible cards when a controller navigates beyond the first five characters', () => {
    const controlManager = {
      start: vi.fn(),
      beginPlayerSelection: vi.fn(),
      endPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => []),
      getPlayerAssignments: vi.fn(() => []),
      setPlayerAssignments: vi.fn(),
    } as unknown as Hs2dControlInputManager;
    const characters = Array.from({ length: 8 }, (_, index) => ({
      id: 'hero-' + String(index + 1),
      name: 'Hero ' + String(index + 1),
    }));
    const scene = new Hs2dControlPlayerPickerScene({ controlManager, characters });
    const right = new GameInput({ buttonCode: 0, button: 'right', press: true });
    const target = {
      Clear: vi.fn(),
      DrawObject: vi.fn(() => true),
      DrawScaledObject: vi.fn(() => true),
      DrawRotatedObject: vi.fn(() => true),
      DrawText: vi.fn(() => true),
      DrawRect: vi.fn(() => true),
      GetWidth: vi.fn(() => 1280),
    } satisfies GameScreen;

    for (let i = 0; i < 5; i++) scene.update(16, [right]);
    scene.render(target);

    expect(target.DrawText).not.toHaveBeenCalledWith('Hero 1', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
    expect(target.DrawText).toHaveBeenCalledWith('Hero 6', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
    expect(target.DrawText).toHaveBeenCalledWith('Hero 8', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
    expect(target.DrawText).toHaveBeenCalledWith('Heroes 6-8 of 8  |  Page 2/2', expect.any(Number), expect.any(Number), expect.any(Number), expect.anything());
  });

  it('continues into the pending level only when Play closes the picker', () => {
    const onDone = vi.fn();
    const popScene = vi.fn();
    const controlManager = {
      start: vi.fn(),
      beginPlayerSelection: vi.fn(),
      endPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => []),
      getPlayerAssignments: vi.fn(() => []),
      setPlayerAssignments: vi.fn(),
    } as unknown as Hs2dControlInputManager;
    const scene = new Hs2dControlPlayerPickerScene({
      controlManager,
      characters: [{ id: 'elf', name: 'Elf' }],
      onDone,
    });
    const game = { popScene } as unknown as Hs2dGame;
    const play = new GameInput({ buttonCode: 13, button: 'play', press: true });

    scene.onEnter(game);
    scene.update(16, [play]);
    expect(popScene).toHaveBeenCalledOnce();
    expect(onDone).not.toHaveBeenCalled();

    scene.onExit(game);
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('restores an existing hero assignment and keeps it when Play closes the picker', () => {
    const setPlayerAssignments = vi.fn<(assignments: readonly Hs2dPlayerAssignment[]) => void>();
    const existing: Hs2dPlayerAssignment[] = [
      { playerIndex: 0, characterId: 'hero-6', controller: { kind: 'remote', id: 'remote', label: 'R' } },
    ];
    const controlManager = {
      start: vi.fn(), beginPlayerSelection: vi.fn(), endPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => []), getPlayerAssignments: vi.fn(() => existing), setPlayerAssignments,
    } as unknown as Hs2dControlInputManager;
    const scene = new Hs2dControlPlayerPickerScene({
      controlManager,
      characters: Array.from({ length: 8 }, (_, index) => ({ id: 'hero-' + String(index + 1), name: 'Hero ' + String(index + 1) })),
    });
    const game = { popScene: vi.fn() } as unknown as Hs2dGame;

    scene.onEnter(game);
    scene.update(16, [new GameInput({ buttonCode: 13, button: 'play', press: true })]);
    scene.onExit(game);

    expect(setPlayerAssignments).toHaveBeenCalledWith(existing);
  });

  it('does not overwrite the saved hero when Back cancels selection', () => {
    const setPlayerAssignments = vi.fn();
    const controlManager = {
      start: vi.fn(), beginPlayerSelection: vi.fn(), endPlayerSelection: vi.fn(),
      getPlayers: vi.fn(() => []),
      getPlayerAssignments: vi.fn(() => [
        { playerIndex: 0, characterId: 'wizard', controller: { kind: 'remote', id: 'remote', label: 'R' } },
      ]),
      setPlayerAssignments,
    } as unknown as Hs2dControlInputManager;
    const scene = new Hs2dControlPlayerPickerScene({
      controlManager,
      characters: [{ id: 'elf', name: 'Elf' }, { id: 'wizard', name: 'Wizard' }],
    });
    const game = { popScene: vi.fn() } as unknown as Hs2dGame;

    scene.onEnter(game);
    scene.update(16, [new GameInput({ buttonCode: 0, button: 'back', press: true })]);
    scene.onExit(game);

    expect(setPlayerAssignments).not.toHaveBeenCalled();
  });
});
