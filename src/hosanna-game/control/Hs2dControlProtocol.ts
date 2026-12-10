import type { GameButton, GameInputMotion } from '../core/GameInput';
import type { Hs2dControllerPresentation, Hs2dControllerPresentationPayload } from './Hs2dControllerPresentation';

export const H2D_CONTROL_MAX_PLAYERS = 4;
export const PAIRED_CONTROLS_SOURCE_ADAPTER = 'pairedControlsInput';

export type Hs2dControlPhase = 'press' | 'held' | 'release' | 'axis';
export type Hs2dControlMessageType = 'hello' | 'input' | 'heartbeat' | 'leave';

export interface Hs2dControlHelloMessage {
  type: 'hello';
  connectionId?: string;
  deviceId: string;
  label?: string;
  requestedPlayerIndex?: number;
}

export interface Hs2dControlInputMessage {
  type: 'input';
  connectionId?: string;
  playerIndex?: number;
  control: GameButton | 'leftStick' | 'rightStick' | string;
  phase: Hs2dControlPhase;
  value?: number;
  x?: number;
  y?: number;
  timestamp?: number;
  /** Raw sensor data accompanying a normalized motion axis. */
  motion?: GameInputMotion;
}

export interface Hs2dControlHeartbeatMessage {
  type: 'heartbeat';
  connectionId?: string;
  timestamp?: number;
}

export interface Hs2dControlLeaveMessage {
  type: 'leave';
  connectionId?: string;
}

export type Hs2dControlClientMessage =
  | Hs2dControlHelloMessage
  | Hs2dControlInputMessage
  | Hs2dControlHeartbeatMessage
  | Hs2dControlLeaveMessage;

export interface Hs2dControlPlayer {
  playerIndex: number;
  deviceId: string;
  connectionId: string;
  label: string;
  color: number;
  connected: boolean;
  pairedAt: number;
  lastSeenAt: number;
  lastInput?: Hs2dControlInputMessage;
}

export interface Hs2dControlPairingState {
  isEnabled: boolean;
  sessionToken: string;
  pairingUrl: string;
  websocketUrl: string;
  maxPlayers: number;
  players: Hs2dControlPlayer[];
  connectedPlayerCount?: number;
  pairedSlotLabels?: string[];
  lastInput?: {
    playerIndex: number;
    control: string;
    phase: Hs2dControlPhase;
    timestamp?: number;
  };
  lastError?: string;
}

export type Hs2dControlServerEvent =
  | { type: 'message'; connectionId: string; message: Hs2dControlClientMessage }
  | { type: 'disconnect'; connectionId: string }
  | { type: 'listening'; host: string; port: number }
  | { type: 'error'; message: string };

export interface Hs2dControlServerResponse {
  type: 'paired' | 'rejected' | 'players' | 'presentation';
  playerIndex?: number;
  reason?: string;
  players?: Hs2dControlPlayer[];
  sessionToken?: string;
  presentation?: Hs2dControllerPresentationPayload;
  clearPresentation?: boolean;
}

export interface Hs2dControlServer {
  readonly name: string;
  start(options: Hs2dControlServerStartOptions): void;
  stop(): void;
  _tick?(deltaMs: number): void;
  drainEvents(): Hs2dControlServerEvent[];
  send(connectionId: string, response: Hs2dControlServerResponse): void;
  closeConnection(connectionId: string): void;
  getHttpOrigin(): string;
  getWebSocketUrl(sessionToken: string): string;
  /** Browser-only extension; ignored by hosted/controller-server implementations. */
  setControllerPresentation?(presentation?: Hs2dControllerPresentation): void;
  /** Browser-only extension used by the pairing screen to open a custom popup. */
  openControllerPopup?(playerIndex: number): boolean;
}

export interface Hs2dControlServerStartOptions {
  sessionToken: string;
  port: number;
  host?: string;
  controllerRoot?: string;
}

export function hs2dControlButtonCode(button: string): number {
  if (button === 'back') return 0;
  if (button === 'up') return 2;
  if (button === 'down') return 3;
  if (button === 'left') return 4;
  if (button === 'right') return 5;
  if (button === 'ok' || button === 'a') return 6;
  if (button === 'replay') return 7;
  if (button === 'rewind') return 8;
  if (button === 'fastForward') return 9;
  if (button === 'options') return 10;
  if (button === 'play' || button === 'start') return 13;
  if (button === 'b') return 101;
  if (button === 'x') return 102;
  if (button === 'y') return 103;
  if (button === 'leftShoulder') return 104;
  if (button === 'rightShoulder') return 105;
  if (button === 'leftTrigger') return 106;
  if (button === 'rightTrigger') return 107;
  if (button === 'select') return 108;
  if (button === 'leftStick') return 110;
  if (button === 'rightStick') return 111;
  return -1;
}
