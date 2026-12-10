import type { Hs2dCamera } from '../camera/Hs2dCamera';
import type { GameCameraBounds } from '../camera/GameCamera';

export type Hs2dCameraPushDirection = 'left' | 'right' | 'up' | 'down';
export type Hs2dCameraPushDecision = 'allow' | 'block';

export interface Hs2dCameraPoint {
  x: number;
  y: number;
}

export interface Hs2dCameraDeadzone {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Hs2dCameraPushContext {
  direction: Hs2dCameraPushDirection;
  requestedDx: number;
  requestedDy: number;
  camera: Hs2dCamera;
  target?: Hs2dCameraPoint;
}

export interface Hs2dCameraPushDelegate {
  /**
   * The context is a borrowed per-controller workspace. Read it synchronously;
   * do not retain it beyond this call because the next push mutates it in place.
   */
  onCameraPush(context: Hs2dCameraPushContext): Hs2dCameraPushDecision;
}

/**
 * Borrowed per-controller update result. Consume it before calling update()
 * again; the controller reuses this object to keep Roku's frame path allocation
 * free.
 */
export interface Hs2dCameraUpdateResult {
  dx: number;
  dy: number;
  automaticDx: number;
  automaticDy: number;
  followDx: number;
  followDy: number;
}

export interface Hs2dCameraController {
  update(deltaMs: number, camera: Hs2dCamera): Hs2dCameraUpdateResult;
}

export abstract class BaseCameraController implements Hs2dCameraController {
  private readonly updateResult: Hs2dCameraUpdateResult = {
    dx: 0,
    dy: 0,
    automaticDx: 0,
    automaticDy: 0,
    followDx: 0,
    followDy: 0,
  };

  update(_deltaMs: number, _camera: Hs2dCamera): Hs2dCameraUpdateResult {
    const result = this.updateResult;
    result.dx = 0;
    result.dy = 0;
    result.automaticDx = 0;
    result.automaticDy = 0;
    result.followDx = 0;
    result.followDy = 0;
    return result;
  }

  protected createResult(oldX: number, oldY: number, automaticX: number, automaticY: number, camera: Hs2dCamera): Hs2dCameraUpdateResult {
    const result = this.updateResult;
    result.dx = camera.x - oldX;
    result.dy = camera.y - oldY;
    result.automaticDx = automaticX - oldX;
    result.automaticDy = automaticY - oldY;
    result.followDx = camera.x - automaticX;
    result.followDy = camera.y - automaticY;
    return result;
  }
}

export interface StaticCameraControllerOptions {
  x: number;
  y: number;
  bounds?: GameCameraBounds;
}

export class StaticCameraController extends BaseCameraController {
  constructor(private readonly options: StaticCameraControllerOptions) {
    super();
  }

  override update(_deltaMs: number, camera: Hs2dCamera): Hs2dCameraUpdateResult {
    const oldX = camera.x;
    const oldY = camera.y;
    camera.setPosition(this.options.x, this.options.y);
    if (this.options.bounds) {
      camera.clampToWorld(this.options.bounds);
    }
    return this.createResult(oldX, oldY, oldX, oldY, camera);
  }
}

export interface FollowCameraControllerOptions {
  target: Hs2dCameraPoint;
  followX?: boolean;
  followY?: boolean;
  deadzone?: Hs2dCameraDeadzone;
  automaticVelocity?: Hs2dCameraPoint;
  bounds?: GameCameraBounds;
  pushDelegate?: Hs2dCameraPushDelegate;
}

export class FollowCameraController extends BaseCameraController {
  private readonly target: Hs2dCameraPoint;
  private readonly automaticVelocity?: Hs2dCameraPoint;
  private readonly pushContext: Hs2dCameraPushContext;

  constructor(private readonly options: FollowCameraControllerOptions) {
    super();
    this.target = options.target;
    this.automaticVelocity = options.automaticVelocity;
    this.pushContext = {
      direction: 'left',
      requestedDx: 0,
      requestedDy: 0,
      camera: undefined as unknown as Hs2dCamera,
      target: this.target,
    };
  }

/** @hotPath — per-frame follow controller; must not allocate (C2). */
  override update(deltaMs: number, camera: Hs2dCamera): Hs2dCameraUpdateResult {
    const oldX = camera.x;
    const oldY = camera.y;
    const velocity = this.automaticVelocity;
    if (velocity) {
      camera.moveBy(velocity.x * deltaMs / 1000, velocity.y * deltaMs / 1000);
      this.clamp(camera);
    }
    const automaticX = camera.x;
    const automaticY = camera.y;
    const deadzone = this.options.deadzone;
    if (deadzone) {
      if (this.options.followX !== false) {
        this.applyHorizontalFollow(camera, deadzone);
      }
      if (this.options.followY !== false) {
        this.applyVerticalFollow(camera, deadzone);
      }
      this.clamp(camera);
    }
    return this.createResult(oldX, oldY, automaticX, automaticY, camera);
  }

  private applyHorizontalFollow(camera: Hs2dCamera, deadzone: Hs2dCameraDeadzone): void {
    const screenX = camera.toScreenX(this.target.x);
    if (screenX < deadzone.left) {
      const dx = this.target.x - camera.screenPixelsToWorld(deadzone.left) - camera.x;
      this.push(camera, 'left', dx, 0);
    } else if (screenX > deadzone.right) {
      const dx = this.target.x - camera.screenPixelsToWorld(deadzone.right) - camera.x;
      this.push(camera, 'right', dx, 0);
    }
  }

  private applyVerticalFollow(camera: Hs2dCamera, deadzone: Hs2dCameraDeadzone): void {
    const screenY = camera.toScreenY(this.target.y);
    if (screenY < deadzone.top) {
      const dy = this.target.y - camera.screenPixelsToWorld(deadzone.top) - camera.y;
      this.push(camera, 'up', 0, dy);
    } else if (screenY > deadzone.bottom) {
      const dy = this.target.y - camera.screenPixelsToWorld(deadzone.bottom) - camera.y;
      this.push(camera, 'down', 0, dy);
    }
  }

  private push(camera: Hs2dCamera, direction: Hs2dCameraPushDirection, dx: number, dy: number): void {
    const delegate = this.options.pushDelegate;
    if (delegate) {
      const context = this.pushContext;
      context.direction = direction;
      context.requestedDx = dx;
      context.requestedDy = dy;
      context.camera = camera;
      const decision = delegate.onCameraPush(context);
      if (decision === 'block') {
        return;
      }
    }
    camera.moveBy(dx, dy);
  }

  private clamp(camera: Hs2dCamera): void {
    if (this.options.bounds) {
      camera.clampToWorld(this.options.bounds);
    }
  }
}

export interface RoomCameraControllerOptions {
  target: Hs2dCameraPoint;
  roomWidth: number;
  roomHeight: number;
  bounds?: GameCameraBounds;
}

export class RoomCameraController extends BaseCameraController {
  constructor(private readonly options: RoomCameraControllerOptions) {
    super();
  }

  override update(_deltaMs: number, camera: Hs2dCamera): Hs2dCameraUpdateResult {
    const oldX = camera.x;
    const oldY = camera.y;
    const roomX = Math.floor(this.options.target.x / this.options.roomWidth);
    const roomY = Math.floor(this.options.target.y / this.options.roomHeight);
    camera.setPosition(roomX * this.options.roomWidth, roomY * this.options.roomHeight);
    if (this.options.bounds) {
      camera.clampToWorld(this.options.bounds);
    }
    return this.createResult(oldX, oldY, oldX, oldY, camera);
  }
}
