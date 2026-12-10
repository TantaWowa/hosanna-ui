// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ViewModelRigRegularScreenViewStruct, ViewModelRigRegularScreen } from '@hs-generated/hosanna-ui-examples/rigs/viewmodel/ViewModelRigRegularScreen-generated-struct';

export { ViewModelRigRegularScreenViewStruct, ViewModelRigRegularScreen };

import { observable, state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { ViewModelRigPlayerState } from './ViewModelRigPlayerState';
import {
  ViewModelRigFilterCount,
  ViewModelRigResult,
  ViewModelRigSearchResponse,
  ViewModelRigSearchService,
  formatViewModelRigNowPlaying,
  formatViewModelRigStatus,
  makeEmptyViewModelRigCounts,
  resolveViewModelRigPlayerFraction,
  resolveViewModelRigStatus,
} from './viewmodel-rig-data';
import { IViewModelRigScreen, makeViewModelRigCard } from './viewmodel-rig-views';

export interface ViewModelRigRegularScreenState extends ViewState {
  query?: string;
  selectedFilter?: string;
  status?: string;
  statusText?: string;
  results?: ViewModelRigResult[];
  counts?: ViewModelRigFilterCount[];
  total?: number;
  highlightedIndex?: number;
  playerState?: ViewModelRigPlayerState;
}

/**
 * Regular Hosanna variant: screen data is `@state` on the view, and the
 * search behaviour lives in the view alongside `getViews()`.
 */
@view('ViewModelRigRegularScreen')
export class ViewModelRigRegularScreenView
  extends BaseView<ViewModelRigRegularScreenState>
  implements IViewModelRigScreen {
  @state query = '';
  @state selectedFilter = 'all';
  @state status = 'too-short';
  @state statusText = formatViewModelRigStatus('too-short', '', 0);
  @state results: ViewModelRigResult[] = [];
  @state counts: ViewModelRigFilterCount[] = makeEmptyViewModelRigCounts();
  @state total = 0;
  @state highlightedIndex = 0;

  @observable(['position']) playerState!: ViewModelRigPlayerState;

  private service = new ViewModelRigSearchService();
  private requestGeneration = 0;

  public renderCount = 0;
  public observableUpdateCount = 0;

  protected override onObservableFieldUpdated(observableFieldName: string, field?: string): boolean {
    this.observableUpdateCount++;
    return super.onObservableFieldUpdated(observableFieldName, field);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    this.renderCount++;

    const results = this.results;
    const highlightedIndex = this.highlightedIndex;
    const cards: ViewStruct<ViewState>[] = [];
    for (let index = 0; index < results.length; index++) {
      cards.push(makeViewModelRigCard(results[index], index, index === highlightedIndex));
    }

    const selectedFilter = this.selectedFilter;
    const filterButtons: ViewStruct<ViewState>[] = [];
    for (const count of this.counts) {
      filterButtons.push(this.makeFilterButton(count, count.id === selectedFilter));
    }

    const playerState = this.playerState;
    const nowPlayingText = formatViewModelRigNowPlaying(
      playerState.title,
      playerState.position,
      playerState.duration
    );
    const playerFraction = resolveViewModelRigPlayerFraction(
      playerState.position,
      playerState.duration
    );

    return [
      Group([
        Rectangle({ color: '#101418', width: 1920, height: 1080 }),
        Label({
          id: 'viewModelRigTitle',
          text: 'Regular screen',
          width: 700,
          height: 48,
        }).translation([80, 40]),
        Label({
          id: 'viewModelRigQuery',
          text: `Query: "${this.query}"`,
          width: 700,
          height: 40,
        }).translation([80, 100]),
        Label({
          id: 'viewModelRigStatus',
          text: this.statusText,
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
      this.selectFilter(count.id);
    });
  }

  /*******************************************************************
   * Screen behaviour
   *******************************************************************/

  private changeQuery(query: string): void {
    this.query = query;
    this.runSearch();
  }

  private selectFilter(filter: string): void {
    this.selectedFilter = filter;
    this.runSearch();
  }

  private moveHighlight(index: number): void {
    this.highlightedIndex = index;
  }

  private runSearch(): void {
    this.requestGeneration++;
    const generation = this.requestGeneration;
    if (resolveViewModelRigStatus(this.query, 1) === 'too-short') {
      this.status = 'too-short';
      this.statusText = formatViewModelRigStatus('too-short', this.query, 0);
      this.results = [];
      this.counts = makeEmptyViewModelRigCounts();
      this.total = 0;
      return;
    }

    this.status = 'loading';
    this.statusText = formatViewModelRigStatus('loading', this.query, 0);
    this.service
      .search(this.query, this.selectedFilter, generation)
      .then((response) => {
        this.applySearchResponse(response);
      });
  }

  private applySearchResponse(response: ViewModelRigSearchResponse): void {
    if (response.generation !== this.requestGeneration) {
      return;
    }
    const status = resolveViewModelRigStatus(this.query, response.total);
    this.results = response.results;
    this.counts = response.counts;
    this.total = response.total;
    this.status = status;
    this.statusText = formatViewModelRigStatus(status, this.query, response.total);
    if (this.highlightedIndex >= response.results.length) {
      this.highlightedIndex = 0;
    }
  }

  /*******************************************************************
   * Benchmark surface
   *******************************************************************/

  rigChangeQuery(query: string): void {
    this.changeQuery(query);
  }

  rigSelectFilter(filter: string): void {
    this.selectFilter(filter);
  }

  rigMoveHighlight(index: number): void {
    this.moveHighlight(index);
  }

  rigReadFields(): number {
    return this.query.length
      + this.selectedFilter.length
      + this.status.length
      + this.statusText.length
      + this.results.length
      + this.counts.length
      + this.total
      + this.highlightedIndex;
  }

  rigReadFieldsHoisted(): number {
    return this.rigReadFields();
  }
}
