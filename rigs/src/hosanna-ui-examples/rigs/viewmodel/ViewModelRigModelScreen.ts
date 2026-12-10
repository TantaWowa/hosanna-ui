// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewModelRigModelScreenViewStruct, ViewModelRigModelScreen } from '@hs-generated/hosanna-ui-examples/rigs/viewmodel/ViewModelRigModelScreen-generated-struct';

export { ViewModelRigModelScreenViewStruct, ViewModelRigModelScreen };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewModelRigSearchViewModel } from './ViewModelRigSearchViewModel';
import { ViewModelRigFilterCount } from './viewmodel-rig-data';
import { IViewModelRigScreen, makeViewModelRigCard } from './viewmodel-rig-views';

export type ViewModelRigModelScreenState = ViewState;

/**
 * ViewModel variant: the view holds no screen data. Its parent passes the
 * model in as `viewModel`; the framework observes it and sends it the lifecycle.
 */
@view('ViewModelRigModelScreen')
export class ViewModelRigModelScreenView
  extends BaseView<ViewModelRigModelScreenState>
  implements IViewModelRigScreen {
  public renderCount = 0;
  public observableUpdateCount = 0;

  protected override onViewModelChanged(field: string): boolean {
    this.observableUpdateCount++;
    return super.onViewModelChanged(field);
  }

  /** The parent supplies the model, so the field is only given its type here. */
  declare viewModel: ViewModelRigSearchViewModel;

  protected override getViews(): ViewStruct<ViewState>[] {
    this.renderCount++;
    const vm = this.viewModel;

    const results = vm.results;
    const highlightedIndex = vm.highlightedIndex;
    const cards: ViewStruct<ViewState>[] = [];
    for (let index = 0; index < results.length; index++) {
      cards.push(makeViewModelRigCard(results[index], index, index === highlightedIndex));
    }

    const selectedFilter = vm.selectedFilter;
    const filterButtons: ViewStruct<ViewState>[] = [];
    for (const count of vm.counts) {
      filterButtons.push(this.makeFilterButton(count, count.id === selectedFilter));
    }

    const nowPlayingText = vm.nowPlayingText;
    const playerFraction = vm.playerFraction;

    return [
      Group([
        Rectangle({ color: '#101418', width: 1920, height: 1080 }),
        Label({
          id: 'viewModelRigTitle',
          text: 'ViewModel screen',
          width: 700,
          height: 48,
        }).translation([80, 40]),
        Label({
          id: 'viewModelRigQuery',
          text: `Query: "${vm.query}"`,
          width: 700,
          height: 40,
        }).translation([80, 100]),
        Label({
          id: 'viewModelRigStatus',
          text: vm.statusText,
          width: 900,
          height: 40,
        }).translation([80, 150]),
        HGroup(filterButtons)
          .id('viewModelRigFilters')
          .itemSpacing(12)
          .translation([80, 210]),
        Group(cards)
          .id('viewModelRigResults')
          .translation([80, 290]),
        Label({
          id: 'viewModelRigNowPlaying',
          text: nowPlayingText,
          width: 900,
          height: 36,
        }).translation([80, 990]),
        Rectangle({ color: '#2d3748', width: 800, height: 8 }).translation([80, 1040]),
        Rectangle({
          id: 'viewModelRigPlayerFill',
          color: '#4fd1c5',
          width: Math.max(1, Math.floor(800 * playerFraction)),
          height: 8,
        }).translation([80, 1040]),
      ]),
    ];
  }

  private makeFilterButton(count: ViewModelRigFilterCount, isSelected: boolean): ViewStruct<ViewState> {
    return Button({
      id: `viewModelRigFilter_${count.id}`,
      text: `${isSelected ? '* ' : ''}${count.label} (${count.count})`,
      width: 250,
      height: 54,
    }).onClick(() => {
      this.viewModel.selectFilter(count.id);
    });
  }

  /*******************************************************************
   * Benchmark surface
   *******************************************************************/

  rigChangeQuery(query: string): void {
    this.viewModel.changeQuery(query);
  }

  rigSelectFilter(filter: string): void {
    this.viewModel.selectFilter(filter);
  }

  rigMoveHighlight(index: number): void {
    this.viewModel.moveHighlight(index);
  }

  rigReadFields(): number {
    return this.viewModel.query.length
      + this.viewModel.selectedFilter.length
      + this.viewModel.status.length
      + this.viewModel.statusText.length
      + this.viewModel.results.length
      + this.viewModel.counts.length
      + this.viewModel.total
      + this.viewModel.highlightedIndex;
  }

  rigReadFieldsHoisted(): number {
    const vm = this.viewModel;
    return vm.query.length
      + vm.selectedFilter.length
      + vm.status.length
      + vm.statusText.length
      + vm.results.length
      + vm.counts.length
      + vm.total
      + vm.highlightedIndex;
  }
}
