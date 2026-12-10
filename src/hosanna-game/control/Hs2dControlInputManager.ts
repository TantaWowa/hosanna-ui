import { GameInput, type GameButton } from '../core/GameInput';
import {
  H2D_CONTROL_MAX_PLAYERS,
  PAIRED_CONTROLS_SOURCE_ADAPTER,
  hs2dControlButtonCode,
  type Hs2dControlClientMessage,
  type Hs2dControlInputMessage,
  type Hs2dControlPairingState,
  type Hs2dControlPlayer,
  type Hs2dControlServer,
  type Hs2dControlServerResponse,
} from './Hs2dControlProtocol';
import type { Hs2dControllerPresentation, Hs2dControllerPresentationPayload } from './Hs2dControllerPresentation';
import type { Hs2dPlayerAssignment } from './Hs2dControllerPresentation';

const PLAYER_COLORS = [0x38bdf8ff, 0xf97316ff, 0x22c55eff, 0xe879f9ff];

export interface Hs2dControlInputManagerOptions {
  server: Hs2dControlServer;
  host?: string;
  port?: number;
  sessionToken?: string;
  controllerRoot?: string;
  now?: () => number;
}

export class Hs2dControlInputManager {
  private readonly players: Hs2dControlPlayer[] = [];
  private inputQueue: GameInput[] = [];
  private drainedInputQueue: GameInput[] = [];
  private sessionToken: string;
  private lastError = '';
  private isEnabled = false;
  private now: () => number;
  private controllerPresentation?: Hs2dControllerPresentation;
  private selectedPlayerIndices: number[] = [];
  private selectingPlayers = false;
  private playerAssignments: Hs2dPlayerAssignment[] = [];

  constructor(private readonly options: Hs2dControlInputManagerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.sessionToken = options.sessionToken ?? this.createSessionToken();
  }

  start(): void {
    if (this.isEnabled) return;
    this.options.server.start({
      host: this.options.host,
      port: this.options.port ?? 49280,
      sessionToken: this.sessionToken,
      controllerRoot: this.options.controllerRoot,
    });
    this.isEnabled = true;
    this.logPairingUrl();
  }

  stop(): void {
    this.options.server.stop();
    this.players.length = 0;
    this.inputQueue.length = 0;
    this.drainedInputQueue.length = 0;
    this.selectedPlayerIndices = [];
    this.playerAssignments = [];
    this.isEnabled = false;
  }

  resetPairings(): void {
    for (let i = 0; i < this.players.length; i++) {
      this.options.server.closeConnection(this.players[i].connectionId);
    }
    this.players.length = 0;
    this.inputQueue.length = 0;
    this.drainedInputQueue.length = 0;
    this.selectedPlayerIndices = [];
    this.playerAssignments = [];
    this.sessionToken = this.createSessionToken();
    if (this.isEnabled) {
      this.options.server.stop();
      this.isEnabled = false;
      this.start();
    }
  }

  getPairingUrl(): string {
    return this.options.server.getHttpOrigin() + '/controller?session=' + this.sessionToken;
  }

  getWebSocketUrl(): string {
    return this.options.server.getWebSocketUrl(this.sessionToken);
  }

  /** Installs the layout and live state used by popup and hosted controller clients. */
  setControllerPresentation(presentation?: Hs2dControllerPresentation): void {
    this.controllerPresentation = presentation;
    this.options.server.setControllerPresentation?.(presentation);
    this.publishControllerPresentation();
  }

  openControllerPopup(playerIndex: number): boolean {
    return this.options.server.openControllerPopup?.(playerIndex) ?? false;
  }

  /** Publishes changed game state to every currently paired controller client. */
  publishControllerPresentation(): void {
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      const presentation = this.getPresentationPayload(player.playerIndex);
      let response: Hs2dControlServerResponse;
      if (presentation) {
        response = { type: 'presentation', presentation };
      } else {
        response = { type: 'presentation', clearPresentation: true };
      }
      this.send(player.connectionId, response);
    }
  }

  private logPairingUrl(): void {
    console.warn('[Hs2dControls] COPY CONTROLLER URL: ' + this.getPairingUrl());
    console.warn('[Hs2dControls] Controller websocket URL: ' + this.getWebSocketUrl());
  }

  getPlayers(): Hs2dControlPlayer[] {
    return this.players.map(player => ({ ...player }));
  }

  getSelectedPlayerIndices(): number[] {
    return this.selectedPlayerIndices.slice();
  }

  isPlayerSelected(playerIndex: number): boolean {
    return this.selectedPlayerIndices.includes(playerIndex);
  }

  /** P1 is always the local remote; selected phone slots become P2–P4 in order. */
  getGamePlayerIndexForControllerSlot(playerIndex: number): number | undefined {
    for (let i = 0; i < this.playerAssignments.length; i++) {
      const assignment = this.playerAssignments[i];
      if (assignment.controller.kind === 'paired' && assignment.controller.controllerSlot === playerIndex) return assignment.playerIndex;
    }
    const selectedIndex = this.selectedPlayerIndices.indexOf(playerIndex);
    return selectedIndex < 0 ? undefined : selectedIndex + 1;
  }

  beginPlayerSelection(): void { this.selectingPlayers = true; }
  endPlayerSelection(): void { this.selectingPlayers = false; }
  isSelectingPlayers(): boolean { return this.selectingPlayers; }
  setSelectedPlayerIndices(playerIndices: number[]): void {
    this.selectedPlayerIndices = playerIndices.filter(index => index >= 0 && index < 3 && this.hasPlayerIndex(index));
  }

  setPlayerAssignments(assignments: readonly Hs2dPlayerAssignment[]): void {
    this.playerAssignments = assignments.map(assignment => ({
      playerIndex: assignment.playerIndex,
      characterId: assignment.characterId,
      controller: { ...assignment.controller },
    }));
    this.selectedPlayerIndices = this.playerAssignments
      .filter(assignment => assignment.controller.kind === 'paired')
      .map(assignment => assignment.controller.kind === 'paired' ? assignment.controller.controllerSlot : -1)
      .filter(index => index >= 0);
  }

  getPlayerAssignments(): Hs2dPlayerAssignment[] {
    return this.playerAssignments.map(assignment => ({
      playerIndex: assignment.playerIndex,
      characterId: assignment.characterId,
      controller: { ...assignment.controller },
    }));
  }

  hasPlayerAssignments(): boolean {
    return this.playerAssignments.length > 0;
  }

  toggleSelectedPlayer(playerIndex: number): void {
    const index = this.selectedPlayerIndices.indexOf(playerIndex);
    if (index >= 0) {
      this.selectedPlayerIndices.splice(index, 1);
      return;
    }
    if (!this.hasPlayerIndex(playerIndex)) return;
    this.selectedPlayerIndices.push(playerIndex);
    this.selectedPlayerIndices.sort((left, right) => left - right);
  }

  getPairingState(): Hs2dControlPairingState {
    const players = this.getPlayers();
    let connectedPlayerCount = 0;
    let lastInputPlayer: Hs2dControlPlayer | undefined;
    const pairedSlotLabels: string[] = [];
    for (let i = 0; i < H2D_CONTROL_MAX_PLAYERS; i++) {
      pairedSlotLabels.push('');
    }
    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      if (player.connected) connectedPlayerCount++;
      pairedSlotLabels[player.playerIndex] = player.label;
      if (player.lastInput && (!lastInputPlayer || (player.lastInput.timestamp ?? 0) >= (lastInputPlayer.lastInput?.timestamp ?? 0))) {
        lastInputPlayer = player;
      }
    }
    return {
      isEnabled: this.isEnabled,
      sessionToken: this.sessionToken,
      pairingUrl: this.getPairingUrl(),
      websocketUrl: this.getWebSocketUrl(),
      maxPlayers: H2D_CONTROL_MAX_PLAYERS,
      players,
      connectedPlayerCount,
      pairedSlotLabels,
      lastInput: lastInputPlayer && lastInputPlayer.lastInput ? {
        playerIndex: lastInputPlayer.playerIndex,
        control: String(lastInputPlayer.lastInput.control),
        phase: lastInputPlayer.lastInput.phase,
        timestamp: lastInputPlayer.lastInput.timestamp,
      } : undefined,
      lastError: this.lastError || undefined,
    };
  }

  removePlayer(playerIndex: number): boolean {
    for (let i = 0; i < this.players.length; i++) {
      const player = this.players[i];
      if (player.playerIndex === playerIndex) {
        this.options.server.closeConnection(player.connectionId);
        this.clearPlayerAssignment(player);
        this.players.splice(i, 1);
        this.broadcastPlayers();
        return true;
      }
    }
    return false;
  }

  drainInputs(): GameInput[] {
    const drained = this.inputQueue;
    this.inputQueue = this.drainedInputQueue;
    this.inputQueue.length = 0;
    this.drainedInputQueue = drained;
    return drained;
  }

  _tick(deltaMs: number): void {
    this.options.server._tick?.(deltaMs);
    const events = this.options.server.drainEvents();
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event.type === 'message') {
        this.handleMessage(event.connectionId, event.message);
      } else if (event.type === 'disconnect') {
        this.markDisconnected(event.connectionId);
      } else if (event.type === 'error') {
        this.lastError = event.message;
      }
    }
  }

  private handleMessage(connectionId: string, message: Hs2dControlClientMessage): void {
    if (message.type === 'hello') {
      this.pairController(connectionId, message.deviceId, message.label, message.requestedPlayerIndex);
      return;
    }
    if (message.type === 'input') {
      this.handleInput(connectionId, message);
      return;
    }
    if (message.type === 'heartbeat') {
      const player = this.findPlayerByConnection(connectionId);
      if (player) player.lastSeenAt = this.now();
      return;
    }
    if (message.type === 'leave') {
      this.removeConnection(connectionId);
    }
  }

  private pairController(connectionId: string, deviceId: string, label?: string, requestedPlayerIndex?: number): void {
    const existing = this.findPlayerByDevice(deviceId);
    if (existing) {
      existing.connectionId = connectionId;
      existing.connected = true;
      existing.lastSeenAt = this.now();
      this.send(connectionId, { type: 'paired', playerIndex: existing.playerIndex, players: this.getPlayers(), sessionToken: this.sessionToken, presentation: this.getPresentationPayload(existing.playerIndex) });
      this.broadcastPlayers();
      return;
    }
    const playerIndex = this.resolvePlayerIndex(requestedPlayerIndex);
    if (playerIndex < 0) {
      this.send(connectionId, { type: 'rejected', reason: 'full', players: this.getPlayers(), sessionToken: this.sessionToken });
      return;
    }
    const now = this.now();
    this.players.push({
      playerIndex,
      deviceId,
      connectionId,
      label: label && label.length > 0 ? label : 'Player ' + String(playerIndex + 1),
      color: PLAYER_COLORS[playerIndex] ?? 0xffffffff,
      connected: true,
      pairedAt: now,
      lastSeenAt: now,
    });
    this.sortPlayers();
    this.send(connectionId, { type: 'paired', playerIndex, players: this.getPlayers(), sessionToken: this.sessionToken, presentation: this.getPresentationPayload(playerIndex) });
    this.broadcastPlayers();
  }

  private handleInput(connectionId: string, message: Hs2dControlInputMessage): void {
    const player = this.findPlayerByConnection(connectionId);
    if (!player) {
      this.send(connectionId, { type: 'rejected', reason: 'not-paired', sessionToken: this.sessionToken });
      return;
    }
    player.lastSeenAt = this.now();
    const buttonCode = hs2dControlButtonCode(message.control);
    const continuesCustomAxis = message.phase === 'release'
      && player.lastInput?.control === message.control
      && player.lastInput.phase === 'axis';
    const isAxis = message.phase === 'axis' || message.control === 'leftStick' || message.control === 'rightStick' || continuesCustomAxis;
    player.lastInput = { ...message };
    this.inputQueue.push(new GameInput({
      buttonCode,
      button: this.resolveButton(message.control, isAxis),
      press: message.phase === 'press',
      held: message.phase === 'held' || message.phase === 'axis',
      release: message.phase === 'release',
      heldTimeMs: 0,
      x: message.x,
      y: message.y,
      sourceAdapter: PAIRED_CONTROLS_SOURCE_ADAPTER,
      deviceType: 'touch',
      deviceId: player.deviceId,
      playerIndex: player.playerIndex,
      timestamp: message.timestamp ?? this.now(),
      axis: isAxis ? {
        name: String(message.control),
        value: message.value ?? 0,
        x: message.x,
        y: message.y,
      } : undefined,
      motion: message.motion ? { ...message.motion } : undefined,
      control: String(message.control),
    }));
  }

  private getPresentationPayload(playerIndex: number): Hs2dControllerPresentationPayload | undefined {
    const presentation = this.controllerPresentation;
    if (!presentation) return undefined;
    return {
      id: presentation.id,
      state: presentation.getState?.(playerIndex) ?? {},
      motion: presentation.motion ? { ...presentation.motion } : undefined,
      buttonLabels: presentation.buttonLabels ? { ...presentation.buttonLabels } : undefined,
    };
  }

  private resolveButton(control: string, isAxis: boolean): GameButton {
    if (isAxis) return control === 'rightStick' ? 'rightStick' : 'leftStick';
    if (control === 'attack' || control === 'bomb' || control === 'confirm') return 'ok';
    const buttonCode = hs2dControlButtonCode(control);
    if (buttonCode < 0) return 'unknown';
    if (control === 'a') return 'ok';
    if (control === 'start') return 'play';
    return control as GameButton;
  }

  private resolvePlayerIndex(requestedPlayerIndex?: number): number {
    if (requestedPlayerIndex !== undefined && requestedPlayerIndex >= 0 && requestedPlayerIndex < H2D_CONTROL_MAX_PLAYERS && !this.hasPlayerIndex(requestedPlayerIndex)) {
      return requestedPlayerIndex;
    }
    for (let i = 0; i < H2D_CONTROL_MAX_PLAYERS; i++) {
      if (!this.hasPlayerIndex(i)) return i;
    }
    return -1;
  }

  private hasPlayerIndex(playerIndex: number): boolean {
    return this.players.some(player => player.playerIndex === playerIndex);
  }

  private findPlayerByConnection(connectionId: string): Hs2dControlPlayer | undefined {
    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].connectionId === connectionId) return this.players[i];
    }
    return undefined;
  }

  private findPlayerByDevice(deviceId: string): Hs2dControlPlayer | undefined {
    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].deviceId === deviceId) return this.players[i];
    }
    return undefined;
  }

  private markDisconnected(connectionId: string): void {
    const player = this.findPlayerByConnection(connectionId);
    if (!player) return;
    player.connected = false;
    player.lastSeenAt = this.now();
    this.broadcastPlayers();
  }

  private removeConnection(connectionId: string): void {
    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].connectionId === connectionId) {
        this.clearPlayerAssignment(this.players[i]);
        this.players.splice(i, 1);
        this.broadcastPlayers();
        return;
      }
    }
  }

  private broadcastPlayers(): void {
    const response: Hs2dControlServerResponse = { type: 'players', players: this.getPlayers(), sessionToken: this.sessionToken };
    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].connected) {
        this.send(this.players[i].connectionId, response);
      }
    }
  }

  private clearPlayerAssignment(player: Hs2dControlPlayer): void {
    for (let i = this.playerAssignments.length - 1; i >= 0; i--) {
      const controller = this.playerAssignments[i].controller;
      if (controller.kind === 'paired' && (controller.id === player.deviceId || controller.controllerSlot === player.playerIndex)) {
        this.playerAssignments.splice(i, 1);
      }
    }
    const selectedIndex = this.selectedPlayerIndices.indexOf(player.playerIndex);
    if (selectedIndex >= 0) this.selectedPlayerIndices.splice(selectedIndex, 1);
  }

  private send(connectionId: string, response: Hs2dControlServerResponse): void {
    this.options.server.send(connectionId, response);
  }

  private sortPlayers(): void {
    this.players.sort((a, b) => a.playerIndex - b.playerIndex);
  }

  private createSessionToken(): string {
    return 'hs2d-' + Math.floor(Math.random() * 99999999).toString(36) + '-' + Math.floor(this.now()).toString(36);
  }
}
