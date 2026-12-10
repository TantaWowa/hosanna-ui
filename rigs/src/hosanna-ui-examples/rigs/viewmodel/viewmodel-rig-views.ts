// Struct builders shared by both screen variants. They take plain values, so
// they cost the same whichever variant calls them.
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewModelRigResult } from './viewmodel-rig-data';

export const VIEW_MODEL_RIG_SCREEN_ID = 'viewModelRigScreen';
export const VIEW_MODEL_RIG_GRID_COLUMNS = 6;

/** What the benchmark host drives on either screen variant. */
export interface IViewModelRigScreen {
  renderCount: number;
  observableUpdateCount: number;
  rigChangeQuery(query: string): void;
  rigSelectFilter(filter: string): void;
  rigMoveHighlight(index: number): void;
  rigReadFields(): number;
  rigReadFieldsHoisted(): number;
}

function getKindColor(kind: string): string {
  if (kind === 'show') {
    return '#63b3ed';
  }
  if (kind === 'episode') {
    return '#68d391';
  }
  if (kind === 'short') {
    return '#f6ad55';
  }
  if (kind === 'live') {
    return '#fc8181';
  }
  return '#b794f4';
}

export function makeViewModelRigCard(
  item: ViewModelRigResult,
  index: number,
  isHighlighted: boolean
): ViewStruct<ViewState> {
  const column = index % VIEW_MODEL_RIG_GRID_COLUMNS;
  const row = Math.floor(index / VIEW_MODEL_RIG_GRID_COLUMNS);
  const textColor = isHighlighted ? '#101418' : '#ffffff';
  return Group([
    Rectangle({
      color: isHighlighted ? '#f2c14e' : '#1f2933',
      width: 280,
      height: 150,
    }),
    Rectangle({
      color: getKindColor(item.kind),
      width: 280,
      height: 8,
    }),
    Label({
      text: item.title,
      color: textColor,
      width: 256,
      height: 40,
    }).translation([12, 24]),
    Label({
      text: item.subtitle,
      color: textColor,
      width: 256,
      height: 34,
    }).translation([12, 70]),
    Rectangle({
      color: '#4fd1c5',
      width: Math.max(1, Math.floor(256 * item.progress)),
      height: 6,
    }).translation([12, 126]),
  ])
    .id(`viewModelRigCard${index}`)
    .translation([column * 300, row * 170]);
}
