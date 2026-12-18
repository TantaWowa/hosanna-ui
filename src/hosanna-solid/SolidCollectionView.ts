import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import { CollectionView, type CollectionViewState } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionViewRowFocusStrategy, isSameRowItem, RowFocusAnimationStrategy,
  type IBaseCollectionViewRow, type ICollectionViewDataSourceItem, type ICollectionViewRowSettings, type ILoadingItem,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { hsMount, hsView } from './bindings';
import { currentSolidHost } from './host';
import { useFocusable } from './navigation';
import type { Child, Component } from './properties';
import { captureContext, createSignal, type RenderContext } from './solid';

/** Valid horizontal animation and vertical entry pairs for hosted TSX shelves. */
export type SolidRowFocus =
  | { animation: 'hybrid'; entry: 'previous' | 'leadingEdge' }
  | { animation: 'floating'; entry: 'previous' | 'closest' };

/** Apply before constructing the data source. CollectionView owns movement and row history. */
export function withSolidRowFocus(settings: ICollectionViewRowSettings, focus?: SolidRowFocus): ICollectionViewRowSettings {
  if (!focus) return settings;
  const horizAnimSettings = focus.animation === 'hybrid' ? RowFocusAnimationStrategy.Hybrid : RowFocusAnimationStrategy.Floating;
  const focusStrategy = focus.entry === 'leadingEdge' ? CollectionViewRowFocusStrategy.FocusOnLeadingEdgeItem
    : focus.entry === 'closest' ? CollectionViewRowFocusStrategy.FocusOnClosestItem : CollectionViewRowFocusStrategy.FocusOnPreviousItem;
  return { ...settings, focusStrategy, focusSettings: { ...settings.focusSettings, horizAnimSettings } };
}

/** The authored component reads item, position and size as reactive JSX props. */
export interface SolidCellProps<T> {
  readonly item: T;
  readonly row: number;
  readonly col: number;
  readonly width: number;
  readonly height: number;
  readonly focused: () => boolean;
}

export type SolidCellTemplate<T> = (props: SolidCellProps<T>) => Child;

interface CellScope {
  templates: Record<string, Component>;
  context?: RenderContext;
}

type Content = Omit<SolidCellProps<IIdentifiable>, 'focused'>;
interface Binding {
  key: string;
  content: Content;
  update: (value: Content) => void;
  focus: (value: boolean) => void;
  dispose: () => void;
}

/** Keep the holder in the CollectionView pool. A reactive root belongs to one occupant only. */
class SolidCell extends BaseCell {
  private readonly holder = CreateObject<ISGNGroup>('roSGNode', 'Group');
  private binding?: Binding;
  scope?: CellScope;

  protected override isSameContainer(row: IBaseCollectionViewRow): boolean {
    const content = this.binding?.content;
    return content?.row === row.index && content.col === this.index && this.holder.getParent()?.isSameNode(row.container) === true;
  }

  protected override changeRowHidden(item?: ICollectionViewDataSourceItem): void {
    const scope = this.scope;
    if (!item || !scope) {
      this.unbind();
      return;
    }
    const row = this.row;
    let key = row.cellSettingsKey;
    if ((item as unknown as ILoadingItem).isLoadingItem === true) {
      key = row.loadingCellStyleKey || row.cellSettingsKey;
    } else if (row.useMixedCellStyleKeys === true) {
      key = item.cellSettingsKey ?? row.cellSettingsKey;
    }
    const content = { item, row: row.index, col: this.index, width: this.cellSize[0], height: this.cellSize[1] };
    const binding = this.binding;
    if (binding && binding.key === key && isSameRowItem(binding.content.item, item) && binding.content.row === row.index) {
      binding.content = content;
      const update = binding.update;
      update(content);
    } else {
      this.unbind();
      const template = scope.templates[key];
      if (!template) throw new Error('Missing Solid cell template: ' + key);
      const [read, update] = createSignal(content);
      const [focused, focus] = createSignal(this.viewStatus === ViewStatus.Focused || this.viewStatus === ViewStatus.FocusSelected);
      const dispose = hsMount(this.holder, () => hsView(template, { focused }, {
        item: () => read().item, row: () => read().row, col: () => read().col,
        width: () => read().width, height: () => read().height,
      }), [], [], scope.context);
      this.binding = { key, content, update, focus, dispose };
    }
    if (!this.holder.getParent()?.isSameNode(row.container)) row.container.appendChild(this.holder);
  }

  override applyViewStatus(status: ViewStatus): void {
    if (this.viewStatus === status) return;
    this.viewStatus = status;
    const focus = this.binding?.focus;
    if (focus) focus(status === ViewStatus.Focused || status === ViewStatus.FocusSelected);
  }

  override getFocusHolder(): ISGNGroup {
    return this.holder;
  }

  override renderAt(x: number, y: number): void {
    const position = this.holder.translation;
    if (position[0] !== x || position[1] !== y) this.holder.translation = [x, y];
  }

  override applyScale(scale: number): void {
    this.holder.scaleRotateCenter = [this.cellSize[0] / 2, this.cellSize[1] / 2];
    this.holder.scale = [scale, scale];
  }

  override setVisible(visible: boolean): void {
    this.holder.visible = visible;
  }

  private unbind(): void {
    const dispose = this.binding?.dispose;
    this.binding = undefined;
    dispose?.();
  }

  override reset(): void {
    this.unbind();
    this.holder.getParent()?.removeChild(this.holder);
    this.holder.scale = [1, 1];
    this.scope = undefined;
    super.reset();
  }

  override onWillRelease(): void {
    this.reset();
    super.onWillRelease();
  }
}

/** Call during hosted TSX render. Template names are normal row or mixed-item cellSettingsKey values. */
export function mountSolidCollection<T extends IIdentifiable>(
  state: CollectionViewState,
  templates: Record<string, SolidCellTemplate<T>>,
): ISGNGroup {
  const mount = currentSolidHost()?.mountView;
  if (!mount) throw new Error('Solid collections require a hosted SolidScreen');
  const focus = useFocusable({ focusId: state.id });
  return mount(solidCollection(state, templates), focus.isFocused);
}

/** @internal Shared by the Hosanna API and the SDK FlexGrid adapter. */
export function solidCollection<T extends IIdentifiable>(state: CollectionViewState, templates: Record<string, SolidCellTemplate<T>>) {
  const scope: CellScope = { context: captureContext(), templates: templates as unknown as Record<string, Component> };
  return CollectionView({
    ...state,
    cellFactory: pool => {
      const cell = pool.get<SolidCell>('SolidCell', SolidCell);
      cell.scope = scope;
      return cell;
    },
  });
}
