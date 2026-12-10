import type { IHosannaView, ViewEvent, ViewState } from '../../views/lib/view-api';

export type DragLifecyclePhase = 'start' | 'update' | 'end' | 'cancel';

/**
 * A view-level pointer drag. Input adapters reuse this object during a gesture;
 * handlers that need it later must copy the fields they need.
 */
export interface DragEvent<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> extends ViewEvent<T> {
  type: 'drag';
  phase: DragLifecyclePhase;
  sceneX: number;
  sceneY: number;
  startSceneX: number;
  startSceneY: number;
  frameDeltaX: number;
  frameDeltaY: number;
  totalDeltaX: number;
  totalDeltaY: number;
  velocityX: number;
  velocityY: number;
  timestamp: number;
  sourceAdapter: string;
  pointerId?: number;
  pointerType?: string;
  cancelled: boolean;
}

/** Return false to decline the gesture and leave normal tap/scroll handling intact. */
export type DragStartHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> =
  (event: DragEvent<T>) => boolean | void;
export type DragUpdateHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> =
  (event: DragEvent<T>) => void;
export type DragEndHandler<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> =
  (event: DragEvent<T>) => void;

export interface DragController {
  get isDragActive(): boolean;
  beginDrag(event: DragEvent): boolean;
  updateDrag(event: DragEvent): void;
  endDrag(event: DragEvent): void;
  cancelDrag(event: DragEvent): void;
}

export interface DragControllerProvider extends IHosannaView<ViewState> {
  getDragController?(): DragController | undefined;
}

export interface ResolvedDragController {
  controller: DragController;
  view: IHosannaView<ViewState>;
}

/** Resolve and capture the nearest drag-capable view for a pointer gesture. */
export function findDragController(view: IHosannaView<ViewState> | undefined): ResolvedDragController | undefined {
  let current = view as DragControllerProvider | undefined;
  while (current) {
    const controller = current.getDragController?.();
    if (controller) {
      return { controller, view: current };
    }
    current = current.parent as DragControllerProvider | undefined;
  }
  return undefined;
}
