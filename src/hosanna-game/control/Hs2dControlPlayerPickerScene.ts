import type { GameInput } from '../core/GameInput';
import { GameBitmapCache } from '../assets/GameBitmapCache';
import { createGameFont } from '../core/GameFont';
import type { GameScreen } from '../core/types';
import type { Hs2dGame } from '../hosanna2d/game/Hs2dGame';
import { Hs2dOverlayScene } from '../hosanna2d/game/Hs2dOverlayScene';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import type { Hs2dCharacterDefinition, Hs2dPlayerAssignment } from './Hs2dControllerPresentation';

const DEFAULT_CHARACTERS: readonly Hs2dCharacterDefinition[] = [
  { id: 'player-1', name: 'Player 1', color: 0x2563ebff }, { id: 'player-2', name: 'Player 2', color: 0x7c3aedff },
  { id: 'player-3', name: 'Player 3', color: 0x059669ff }, { id: 'player-4', name: 'Player 4', color: 0xdc2626ff },
];

/** Keep this constructor as one object so HSC's cross-module scene factory has the same ABI. */
export interface Hs2dControlPlayerPickerSceneOptions {
  controlManager: Hs2dControlInputManager;
  characters?: readonly Hs2dCharacterDefinition[];
  onDone?: () => void;
}

/** Selects which paired controller slots participate when the title menu starts a game. */
export class Hs2dControlPlayerPickerScene extends Hs2dOverlayScene {
  private static readonly PAGE_SIZE = 5;

  private readonly cursors = [0, 0, 0, 0];
  private readonly claims: Array<number | undefined>;
  private readonly axisDirections = [0, 0, 0, 0];
  private readonly titleFont = createGameFont(34, true);
  private readonly bodyFont = createGameFont(22);
  private readonly smallFont = createGameFont(17);
  private readonly bitmapCache = new GameBitmapCache();
  private readonly initialAssignments: Hs2dPlayerAssignment[];
  private readonly controlManager: Hs2dControlInputManager;
  private readonly characters: readonly Hs2dCharacterDefinition[];
  private readonly onDone?: () => void;

  private completeOnExit = false;
  private activeController = 0;

  constructor(options: Hs2dControlPlayerPickerSceneOptions) {
    super({ pauseBelow: true });
    this.controlManager = options.controlManager;
    this.characters = options.characters ?? DEFAULT_CHARACTERS;
    this.onDone = options.onDone;
    this.claims = [];
    for (let index = 0; index < this.characters.length; index++) this.claims.push(undefined);
    this.initialAssignments = this.controlManager.getPlayerAssignments();
    this.restoreAssignments(this.initialAssignments);
  }

  override onEnter(game: Hs2dGame): void {
    super.onEnter(game);
    this.controlManager.start();
    this.controlManager.beginPlayerSelection();
  }

  override onExit(game: Hs2dGame): void {
    super.onExit(game);
    if (this.completeOnExit) this.commitAssignments();
    this.controlManager.endPlayerSelection();
    if (this.completeOnExit && this.onDone) this.onDone();
  }

  private commitAssignments(): void {
    const assignments: Hs2dPlayerAssignment[] = [];
    let nextPlayerIndex = 0;
    const pairedPlayers = this.controlManager.getPlayers();
    for (let controller = 0; controller < this.cursors.length; controller++) {
      const card = this.findClaim(controller);
      if (card < 0 || !this.characters[card]) continue;
      if (controller === 0) {
        assignments.push({ playerIndex: nextPlayerIndex, characterId: this.characters[card].id, controller: { kind: 'remote', id: 'remote', label: 'R' } });
        nextPlayerIndex++;
      } else {
        const slot = controller - 1;
        let deviceId = 'paired-' + String(slot);
        for (let i = 0; i < pairedPlayers.length; i++) if (pairedPlayers[i].playerIndex === slot) deviceId = pairedPlayers[i].deviceId;
        assignments.push({ playerIndex: nextPlayerIndex, characterId: this.characters[card].id, controller: { kind: 'paired', id: deviceId, label: 'C' + String(controller), controllerSlot: slot } });
        nextPlayerIndex++;
      }
    }
    this.controlManager.setPlayerAssignments(assignments);
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      const controller = input.playerIndex === undefined ? 0 : input.playerIndex + 1;
      if (controller < 0 || controller > 3) continue;
      const axisX = input.axis?.name === 'leftStick' ? (input.axis.x ?? input.x) : 0;
      const axisDirection = axisX < -0.35 ? -1 : axisX > 0.35 ? 1 : 0;
      if (input.axis?.name === 'leftStick') {
        if (this.findClaim(controller) === -1 && axisDirection !== 0 && axisDirection !== this.axisDirections[controller]) {
          this.moveCursor(controller, axisDirection);
        }
        this.axisDirections[controller] = axisDirection;
        continue;
      }
      if (input.release || input.held) continue;
      if (this.findClaim(controller) === -1 && input.isButton('left')) this.moveCursor(controller, -1);
      if (this.findClaim(controller) === -1 && input.isButton('right')) this.moveCursor(controller, 1);
      if (input.isButton('ok') || input.isButton('a') || input.isControl('attack')) this.toggleClaim(controller);
      if (input.isButton('play')) {
        // For the common one-player flow, moving to a hero and pressing Play
        // is enough. OK remains available for explicit multi-controller claims.
        if (!this.hasAnyClaim() && this.characters.length > 0) this.toggleClaim(controller);
        this.completeOnExit = true;
        this.game?.popScene();
      }
      else if (input.isButton('back')) { this.completeOnExit = false; this.game?.popScene(); }
    }
  }

  override render(screen: GameScreen): void {
    screen.Clear(0x07111fff);
    const x = Math.floor((screen.GetWidth?.() ?? 1280) * 0.5 - 520);
    const y = 112;
    screen.DrawText('Choose Players', x, y, 0xffffffff, this.titleFont);
    screen.DrawText('Left/Right choose. OK joins; Play uses the highlighted hero and starts.', x, y + 48, 0xcbd5e1ff, this.smallFont);
    const visibleStart = this.getVisibleStart();
    const visibleCount = Math.min(Hs2dControlPlayerPickerScene.PAGE_SIZE, this.characters.length - visibleStart);
    const cardStride = Math.floor(1040 / Math.max(1, Math.min(Hs2dControlPlayerPickerScene.PAGE_SIZE, this.characters.length)));
    for (let visibleIndex = 0; visibleIndex < visibleCount; visibleIndex++) {
      const index = visibleStart + visibleIndex;
      const character = this.characters[index];
      const left = x + visibleIndex * cardStride;
      const claim = this.claims[index];
      screen.DrawRect(left, y + 96, cardStride - 18, 232, claim === undefined ? 0x0f172aff : 0x475569ff);
      screen.DrawText('P' + String(index + 1), left + 18, y + 116, 0xffffffff, this.bodyFont);
      const portraitLeft = left + Math.floor((cardStride - 18 - 84) / 2);
      screen.DrawRect(portraitLeft, y + 148, 84, 64, claim === undefined ? (character.color ?? 0x334155ff) : 0x64748bff);
      const portrait = character.portraitUri ? this.bitmapCache.getOrCreate(character.portraitUri) : undefined;
      if (portrait) screen.DrawObject(portraitLeft + 10, y + 148, portrait);
      screen.DrawText(character.name, left + 18, y + 220, 0xe2e8f0ff, this.bodyFont);
      let statLine = '';
      const stats = character.stats ?? [];
      for (let statIndex = 0; statIndex < stats.length && statIndex < 3; statIndex++) {
        if (statLine !== '') statLine += '  ';
        statLine += stats[statIndex].label + ' ' + String(stats[statIndex].value);
      }
      screen.DrawText(statLine, left + 18, y + 246, 0xcbd5e1ff, this.smallFont);
      screen.DrawText(character.weaponLabel ?? '', left + 18, y + 266, 0x94a3b8ff, this.smallFont);
      screen.DrawText(claim === undefined ? 'Available' : this.controllerLabel(claim) + ' joined', left + 18, y + 298, claim === undefined ? 0x94a3b8ff : 0xe2e8f0ff, this.smallFont);
      for (let controller = 0; controller < this.cursors.length; controller++) {
        if (this.cursors[controller] === index && this.findClaim(controller) === -1) {
          screen.DrawRect(left + 18 + controller * 42, y + 132, 34, 22, 0xfacc15ff);
          screen.DrawText(this.controllerLabel(controller), left + 22 + controller * 42, y + 134, 0x020617ff, this.smallFont);
        }
      }
    }
    if (this.characters.length > Hs2dControlPlayerPickerScene.PAGE_SIZE) {
      const visibleEnd = visibleStart + visibleCount;
      const page = Math.floor(visibleStart / Hs2dControlPlayerPickerScene.PAGE_SIZE) + 1;
      const pageCount = Math.ceil(this.characters.length / Hs2dControlPlayerPickerScene.PAGE_SIZE);
      screen.DrawText(
        'Heroes ' + String(visibleStart + 1) + '-' + String(visibleEnd) + ' of ' + String(this.characters.length)
          + '  |  Page ' + String(page) + '/' + String(pageCount),
        x,
        y + 346,
        0xcbd5e1ff,
        this.smallFont,
      );
    }
    screen.DrawText('Remote and phones each choose a hero. Play starts; Back cancels.', x, y + 370, 0x94a3b8ff, this.smallFont);
  }

  private findClaim(controller: number): number {
    for (let i = 0; i < this.claims.length; i++) if (this.claims[i] === controller) return i;
    return -1;
  }

  private hasAnyClaim(): boolean {
    for (let i = 0; i < this.claims.length; i++) if (this.claims[i] !== undefined) return true;
    return false;
  }

  private restoreAssignments(assignments: readonly Hs2dPlayerAssignment[]): void {
    for (let i = 0; i < assignments.length; i++) {
      const assignment = assignments[i];
      const controller = assignment.controller.kind === 'remote' ? 0 : assignment.controller.controllerSlot + 1;
      if (controller < 0 || controller >= this.cursors.length) continue;
      let card = -1;
      for (let characterIndex = 0; characterIndex < this.characters.length; characterIndex++) {
        if (this.characters[characterIndex].id === assignment.characterId) { card = characterIndex; break; }
      }
      if (card < 0 || this.claims[card] !== undefined) continue;
      this.cursors[controller] = card;
      this.claims[card] = controller;
      if (assignment.playerIndex === 0) this.activeController = controller;
    }
  }

  private toggleClaim(controller: number): void {
    this.activeController = controller;
    const current = this.findClaim(controller);
    if (current >= 0) { this.claims[current] = undefined; return; }
    const card = this.cursors[controller];
    if (this.claims[card] === undefined) this.claims[card] = controller;
  }

  private moveCursor(controller: number, direction: number): void {
    this.activeController = controller;
    this.cursors[controller] = Math.max(0, Math.min(this.characters.length - 1, this.cursors[controller] + direction));
  }

  private getVisibleStart(): number {
    if (this.characters.length <= Hs2dControlPlayerPickerScene.PAGE_SIZE) return 0;
    const cursor = Math.max(0, Math.min(this.characters.length - 1, this.cursors[this.activeController]));
    return Math.floor(cursor / Hs2dControlPlayerPickerScene.PAGE_SIZE) * Hs2dControlPlayerPickerScene.PAGE_SIZE;
  }

  private controllerLabel(controller: number): string {
    return controller === 0 ? 'R' : 'C' + String(controller);
  }

  override dispose(): void { this.bitmapCache.dispose(); }
}
