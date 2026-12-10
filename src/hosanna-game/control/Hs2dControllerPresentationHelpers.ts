import type {
  Hs2dControllerMotionPresentation,
  Hs2dControllerPresentation,
  Hs2dControllerStateResolver,
} from './Hs2dControllerPresentation';

/** Minimal host contract used to attach a presentation without coupling games to the input manager. */
export interface Hs2dControllerPresentationHost {
  setControllerPresentation(presentation?: Hs2dControllerPresentation): void;
  publishControllerPresentation(): void;
}

/**
 * Owns a controller presentation for the lifetime of one game controller.
 * Nested controllers can disable the binding so their parent remains the sole
 * presentation owner.
 */
export class Hs2dControllerPresentationBinding {
  private readonly isInstalled: boolean;
  private isDisposed = false;

  constructor(
    private readonly host: Hs2dControllerPresentationHost | undefined,
    presentation: Hs2dControllerPresentation,
    enabled = true
  ) {
    this.isInstalled = enabled && host !== undefined;
    if (this.isInstalled) host?.setControllerPresentation(presentation);
  }

  publish(): void {
    if (this.isInstalled && !this.isDisposed) this.host?.publishControllerPresentation();
  }

  dispose(): void {
    if (!this.isInstalled || this.isDisposed) return;
    this.isDisposed = true;
    this.host?.setControllerPresentation();
  }
}

export function bindHs2dControllerPresentation(
  host: Hs2dControllerPresentationHost | undefined,
  presentation: Hs2dControllerPresentation,
  enabled = true
): Hs2dControllerPresentationBinding {
  return new Hs2dControllerPresentationBinding(host, presentation, enabled);
}

/** Dungeon action layout shared by popup and paired-controller game integrations. */
export function createHs2dDungeonControllerPresentation(
  getState?: Hs2dControllerStateResolver
): Hs2dControllerPresentation {
  return {
    id: 'gauntlet-dungeon',
    renderHtml: renderHs2dDungeonControllerHtml,
    getState,
  };
}

export function renderHs2dDungeonControllerHtml(playerIndex: number): string {
  const playerNumber = String(playerIndex + 1);
  return '<main class="gamepad-shell gauntlet-controller">'
    + '<section class="status themed-status"><strong id="player">Hero ' + playerNumber + '</strong><span id="state">Connecting</span></section>'
    + '<section class="gauntlet-hud">'
    + '<img class="hero-avatar" src="/asset-bundles/gauntlet-dungeon/images/hero.png" alt="Dungeon hero" draggable="false">'
    + '<div class="gauntlet-identity"><span class="eyebrow">DUNGEON HERO</span><strong data-hs2d-state="heroName">Hero ' + playerNumber + '</strong></div>'
    + '<div class="gauntlet-stat health-stat"><span>HEALTH</span><b><i data-hs2d-state="health">--</i>/<i data-hs2d-state="maxHealth">--</i></b></div>'
    + '<div class="gauntlet-stat score-stat"><span>SCORE</span><b data-hs2d-state="score">0</b></div>'
    + '<div class="gauntlet-loot"><span>Gold <b data-hs2d-state="gold">0</b></span><span>XP <b data-hs2d-state="xp">0</b></span><span>Weapon <b data-hs2d-state="weapon">--</b></span></div>'
    + '</section>'
    + '<section class="surface gauntlet-deck">'
    + '<div class="stick dungeon-stick" data-hs2d-stick aria-label="Move"><span></span></div>'
    + '<div class="gauntlet-actions"><button data-hs2d-control="inventory" class="inventory-button"><span>Satchel</span><small>ITEMS</small></button><button data-hs2d-control="attack" class="primary attack-button"><span>⚔</span><strong>ATTACK</strong></button></div>'
    + '</section>'
    + '</main>';
}

const HS2D_RACING_MOTION: Hs2dControllerMotionPresentation = {
  control: 'steering',
  rangeDegrees: 45,
  enableLabel: 'Use motion',
  disableLabel: 'Use joystick',
};

/** Outrun-style racing layout and input labels shared by racing games. */
export function createHs2dRacingControllerPresentation(
  getState?: Hs2dControllerStateResolver
): Hs2dControllerPresentation {
  return {
    id: 'outrun',
    renderHtml: renderHs2dRacingControllerHtml,
    getState,
    motion: { ...HS2D_RACING_MOTION },
    buttonLabels: { a: 'Gas', b: 'Brake' },
  };
}

export function renderHs2dRacingControllerHtml(playerIndex: number): string {
  return '<main class="gamepad-shell outrun-controller">'
    + '<section class="status themed-status"><strong id="player">Driver ' + String(playerIndex + 1) + '</strong><span id="state">Connecting</span></section>'
    + '<section class="outrun-hud">'
    + '<div class="speedometer"><span>SPEED</span><strong data-hs2d-state="speed">--</strong><small>MPH</small></div>'
    + '<div class="outrun-readouts"><span>STAGE <b data-hs2d-state="stage">1/5</b></span><span>SCORE <b data-hs2d-state="score">0</b></span><span class="turbo-readout" data-hs2d-state="turbo">N2O READY</span></div>'
    + '</section>'
    + '<section class="surface outrun-deck">'
    + '<div class="steering-controls"><span class="control-label">STEER</span><div id="stick" class="stick outrun-stick" data-hs2d-stick><span></span></div><button class="motion-toggle" data-hs2d-motion-toggle hidden>Use motion</button></div>'
    + '<div class="pedal-controls"><button data-hs2d-control="down" class="brake-button"><small>BRAKE</small></button><button data-hs2d-control="up" class="primary throttle-button"><span>▲</span><strong>GAS</strong></button></div>'
    + '</section>'
    + '</main>';
}
