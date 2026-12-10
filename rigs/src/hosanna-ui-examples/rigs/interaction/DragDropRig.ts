// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DragDropRigViewStruct, DragDropRig } from '@hs-generated/hosanna-ui-examples/rigs/interaction/DragDropRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DragDropRigState } from '@hs-generated/hosanna-ui-examples/rigs/interaction/DragDropRig-generated-struct';
export { DragDropRigViewStruct, DragDropRig };

import { Direction } from '@hs-src/hosanna-bridge-core/api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import {
  DragDropControl,
  DragDropIntentEvent,
} from '../../controls/DragDropControl';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const TILE_WIDTH = 230;
const TILE_HEIGHT = 130;
const DESIGN_WIDTH = 1920;
const DESIGN_HEIGHT = 1080;
const INITIAL_TILE_POSITION: [number, number] = [845, 475];

export interface DropZoneDefinition {
  id: string;
  label: string;
  direction: Direction;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DROP_ZONES: DropZoneDefinition[] = [
  {
    id: 'north',
    label: 'NORTH',
    direction: Direction.Up,
    x: 810,
    y: 220,
    width: 300,
    height: 150,
  },
  {
    id: 'east',
    label: 'EAST',
    direction: Direction.Right,
    x: 1340,
    y: 465,
    width: 300,
    height: 150,
  },
  {
    id: 'south',
    label: 'SOUTH',
    direction: Direction.Down,
    x: 810,
    y: 760,
    width: 300,
    height: 150,
  },
  {
    id: 'west',
    label: 'WEST',
    direction: Direction.Left,
    x: 280,
    y: 465,
    width: 300,
    height: 150,
  },
];

@view('DragDropRig')
export class DragDropRigView extends BaseExampleScreenView<DragDropRigState> {
  @state tilePosition: [number, number] = [
    INITIAL_TILE_POSITION[0],
    INITIAL_TILE_POSITION[1],
  ];
  @state candidateTargetId?: string;
  @state committedTargetId?: string;
  @state isCarrying = false;
  @state status = 'Focused tile ready · OK/Enter picks up';

  private pickupPosition: [number, number] = [
    INITIAL_TILE_POSITION[0],
    INITIAL_TILE_POSITION[1],
  ];
  private pointerOffset: [number, number] = [TILE_WIDTH / 2, TILE_HEIGHT / 2];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ color: '#071523ff', width: DESIGN_WIDTH, height: DESIGN_HEIGHT }),
      Label({
        text: 'Interaction · Drag and Drop',
        color: '#ffffffff',
        fontKey: 'LargeBold,42',
        width: 1500,
        height: 58,
        translation: [110, 54],
      }),
      Label({
        text: 'Mouse/touch: drag into a zone. Keyboard/remote: OK picks up, arrows choose, OK drops, Back cancels.',
        color: '#a5f3fcff',
        fontKey: 'Medium,22',
        width: 1650,
        height: 40,
        translation: [110, 118],
      }),
      Label({
        id: 'dragDropStatus',
        text: this.status,
        color: '#fbbf24ff',
        fontKey: 'MediumBold,26',
        width: 1500,
        height: 44,
        translation: [110, 164],
      }),
      ...DROP_ZONES.map((zone) => this.dropZone(zone)),
      DragDropControl({
        id: 'dragDropTile',
        text: 'DRAG ME',
        isCarrying: this.isCarrying,
        candidateTargetLabel: this.zoneLabel(this.candidateTargetId),
        committedTargetLabel: this.zoneLabel(this.committedTargetId),
        width: TILE_WIDTH,
        height: TILE_HEIGHT,
      })
        .translation(this.tilePosition)
        .onIntent((event) => this.handleIntent(event))
        .isInitialFocus(),
    ];
  }

  private dropZone(zone: DropZoneDefinition): ViewStruct<ViewState> {
    const isCandidate = this.candidateTargetId === zone.id;
    const isCommitted = this.committedTargetId === zone.id;
    return Group([
      Rectangle({
        color: isCandidate
          ? '#f97316ff'
          : isCommitted
            ? '#0d9488ff'
            : '#1e3a5fff',
        width: zone.width,
        height: zone.height,
      }),
      Rectangle({
        color: '#0b1f33ff',
        width: zone.width - 12,
        height: zone.height - 12,
        translation: [6, 6],
      }),
      Label({
        text: `${zone.label}${isCandidate ? '\nRELEASE TO DROP' : isCommitted ? '\nDROPPED' : ''}`,
        color: isCandidate ? '#fed7aaff' : '#bae6fdff',
        fontKey: 'MediumBold,24',
        width: zone.width,
        height: zone.height,
      }),
    ])
      .id(`dropZone-${zone.id}`)
      .translation([zone.x, zone.y])
      .width(zone.width)
      .height(zone.height);
  }

  private handleIntent(event: DragDropIntentEvent): void {
    switch (event.intent) {
      case 'start':
        this.startCarry(event);
        return;
      case 'move':
        if (!this.isCarrying) return;
        if (event.input === 'pointer') {
          this.movePointer(event);
        } else if (event.direction !== undefined) {
          this.moveToDirection(event.direction);
        }
        return;
      case 'drop':
        if (!this.isCarrying) return;
        if (event.input === 'pointer') this.movePointer(event);
        this.commitOrRollback();
        return;
      case 'cancel':
        if (this.isCarrying) this.cancelCarry();
        return;
    }
  }

  private startCarry(event: DragDropIntentEvent): void {
    this.pickupPosition = [this.tilePosition[0], this.tilePosition[1]];
    if (event.input === 'pointer') {
      this.pointerOffset = [
        (event.sceneX ?? this.tilePosition[0] + TILE_WIDTH / 2) - this.tilePosition[0],
        (event.sceneY ?? this.tilePosition[1] + TILE_HEIGHT / 2) - this.tilePosition[1],
      ];
    }
    this.isCarrying = true;
    this.candidateTargetId = undefined;
    this.status = 'Carrying tile · choose a drop zone';
  }

  private movePointer(event: DragDropIntentEvent): void {
    if (event.sceneX === undefined || event.sceneY === undefined) return;
    this.tilePosition = [
      clamp(event.sceneX - this.pointerOffset[0], 0, DESIGN_WIDTH - TILE_WIDTH),
      clamp(event.sceneY - this.pointerOffset[1], 0, DESIGN_HEIGHT - TILE_HEIGHT),
    ];
    this.candidateTargetId = resolveDropTarget(event.sceneX, event.sceneY)?.id;
    this.status = this.candidateTargetId
      ? `${this.zoneLabel(this.candidateTargetId)} selected · release to drop`
      : 'Carrying tile · move into a drop zone';
  }

  private moveToDirection(direction: Direction): void {
    const zone = DROP_ZONES.find((candidate) => candidate.direction === direction);
    if (!zone) return;
    this.candidateTargetId = zone.id;
    this.tilePosition = centeredTilePosition(zone);
    this.status = `${zone.label} selected · OK/Enter drops · Back cancels`;
  }

  private commitOrRollback(): void {
    const zone = DROP_ZONES.find((candidate) => candidate.id === this.candidateTargetId);
    if (zone) {
      this.committedTargetId = zone.id;
      this.tilePosition = centeredTilePosition(zone);
      this.status = `Dropped in ${zone.label} · OK/Enter picks up again`;
    } else {
      this.tilePosition = [this.pickupPosition[0], this.pickupPosition[1]];
      this.status = this.committedTargetId
        ? `No target · returned to ${this.zoneLabel(this.committedTargetId)}`
        : 'No target · returned to start';
    }
    this.candidateTargetId = undefined;
    this.isCarrying = false;
  }

  private cancelCarry(): void {
    this.tilePosition = [this.pickupPosition[0], this.pickupPosition[1]];
    this.candidateTargetId = undefined;
    this.isCarrying = false;
    this.status = this.committedTargetId
      ? `Cancelled · returned to ${this.zoneLabel(this.committedTargetId)}`
      : 'Cancelled · returned to start';
  }

  private zoneLabel(id: string | undefined): string | undefined {
    return DROP_ZONES.find((zone) => zone.id === id)?.label;
  }
}

export function resolveDropTarget(
  sceneX: number,
  sceneY: number
): DropZoneDefinition | undefined {
  return DROP_ZONES.find(
    (zone) =>
      sceneX >= zone.x &&
      sceneX <= zone.x + zone.width &&
      sceneY >= zone.y &&
      sceneY <= zone.y + zone.height
  );
}

function centeredTilePosition(zone: DropZoneDefinition): [number, number] {
  return [
    Math.round(zone.x + (zone.width - TILE_WIDTH) / 2),
    Math.round(zone.y + (zone.height - TILE_HEIGHT) / 2),
  ];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
