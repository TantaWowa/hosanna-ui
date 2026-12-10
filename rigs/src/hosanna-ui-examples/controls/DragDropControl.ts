// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DragDropControlViewStruct, DragDropControl as GeneratedDragDropControl } from '@hs-generated/hosanna-ui-examples/controls/DragDropControl-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DragDropControlState } from '@hs-generated/hosanna-ui-examples/controls/DragDropControl-generated-struct';
export { DragDropControlViewStruct };

import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { DragEvent } from '@hs-src/hosanna-ui/hosanna-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { layoutState, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import {
  ViewEvent,
  ViewEventHandler,
  ViewState,
  ViewStruct,
} from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';

export type DragDropIntent = 'start' | 'move' | 'drop' | 'cancel';
export type DragDropInput = 'key' | 'pointer';

export interface DragDropIntentEvent extends ViewEvent<DragDropControlView> {
  intent: DragDropIntent;
  input: DragDropInput;
  direction?: Direction;
  sceneX?: number;
  sceneY?: number;
  startSceneX?: number;
  startSceneY?: number;
  sourceAdapter?: string;
}

/**
 * Focusable drag source that emits semantic intents. The hosting rig owns tile
 * geometry and target selection; this leaf owns only input translation.
 */
@view('DragDropControl')
export class DragDropControlView extends BaseView<DragDropControlState> {
  @state text = 'DRAG ME';
  @state isCarrying = false;
  @state candidateTargetLabel?: string;
  @state committedTargetLabel?: string;
  @state onIntent?: ViewEventHandler<DragDropIntentEvent>;
  @layoutState width = 230;
  @layoutState height = 130;

  canReceiveFocus = true;
  compositeView = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const focused = this.activeViewStatus === ViewStatus.Focused;
    const backgroundColor = this.isCarrying
      ? '#ea580cff'
      : focused
        ? '#0e7490ff'
        : '#155e75ff';
    const targetText = this.candidateTargetLabel
      ? `\n→ ${this.candidateTargetLabel}`
      : this.committedTargetLabel
        ? `\nIN ${this.committedTargetLabel}`
        : '';

    return [
      Rectangle({
        color: focused || this.isCarrying ? '#ffffffff' : '#67e8f9ff',
        width: this.width,
        height: this.height,
      }),
      Rectangle({
        color: backgroundColor,
        width: Math.max(0, this.width - 8),
        height: Math.max(0, this.height - 8),
        translation: [4, 4],
      }),
      Label({
        text: `${this.isCarrying ? 'CARRYING' : this.text}${targetText}`,
        color: '#ffffffff',
        fontKey: 'MediumBold,22',
        width: this.width,
        height: this.height,
      }),
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    if (!event.isKeyPress) {
      super.onInputEvent(event);
      return;
    }

    if (event.key === Key.Ok) {
      this.emitIntent(this.isCarrying ? 'drop' : 'start', 'key', event);
      event.preventDefault = true;
    } else if (this.isCarrying && event.key === Key.Back) {
      this.emitIntent('cancel', 'key', event);
      event.preventDefault = true;
    } else if (this.isCarrying) {
      const direction = directionForKey(event.key);
      if (direction !== undefined) {
        this.emitIntent('move', 'key', event, direction);
        event.preventDefault = true;
      }
    }

    super.onInputEvent(event);
  }

  handlePointerDragStart(event: DragEvent): boolean {
    this.emitPointerIntent('start', event);
    return true;
  }

  handlePointerDragUpdate(event: DragEvent): void {
    this.emitPointerIntent('move', event);
  }

  handlePointerDragEnd(event: DragEvent): void {
    this.emitPointerIntent(event.cancelled ? 'cancel' : 'drop', event);
  }

  private emitPointerIntent(intent: DragDropIntent, event: DragEvent): void {
    if (!this.onIntent) return;
    this.onIntent({
      type: 'dragDropIntent',
      view: this,
      intent,
      input: 'pointer',
      sceneX: event.sceneX,
      sceneY: event.sceneY,
      startSceneX: event.startSceneX,
      startSceneY: event.startSceneY,
      sourceAdapter: event.sourceAdapter,
      preventDefault: false,
    });
  }

  private emitIntent(
    intent: DragDropIntent,
    input: DragDropInput,
    event: HsInputEvent,
    direction?: Direction
  ): void {
    if (!this.onIntent) return;
    this.onIntent({
      type: 'dragDropIntent',
      view: this,
      intent,
      input,
      direction,
      sourceAdapter: event.sourceAdapter,
      preventDefault: false,
    });
  }
}

/** Generated factory plus the control-owned pointer lifecycle bindings. */
export function DragDropControl(
  dragDropState?: DragDropControlState
): DragDropControlViewStruct {
  return GeneratedDragDropControl(dragDropState)
    .onDragStart(handleDragDropStart)
    .onDragUpdate(handleDragDropUpdate)
    .onDragEnd(handleDragDropEnd);
}

export function handleDragDropStart(event: DragEvent): boolean {
  return (event.view as DragDropControlView).handlePointerDragStart(event);
}

export function handleDragDropUpdate(event: DragEvent): void {
  (event.view as DragDropControlView).handlePointerDragUpdate(event);
}

export function handleDragDropEnd(event: DragEvent): void {
  (event.view as DragDropControlView).handlePointerDragEnd(event);
}

function directionForKey(key: Key): Direction | undefined {
  switch (key) {
    case Key.Up:
      return Direction.Up;
    case Key.Down:
      return Direction.Down;
    case Key.Left:
      return Direction.Left;
    case Key.Right:
      return Direction.Right;
    default:
      return undefined;
  }
}
