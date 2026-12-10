import { HsViewModel } from '@hs-src/hosanna-ui/hosanna-api';
import { observable, observableField } from '@hs-src/hosanna-ui/lib/decorators';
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

/**
 * Screen behaviour held outside the view. It owns the search service, the
 * request-generation guard and the derived presentation text, and it observes
 * a shared player observable, reflecting it into its own fields.
 *
 * It imports no view code, so it can be constructed and driven without a
 * view tree.
 */
export class ViewModelRigSearchViewModel extends HsViewModel {
  id = 'viewModelRigSearchViewModel';

  @observable(['position'])
  playerState?: ViewModelRigPlayerState;

  @observableField
  query = '';

  @observableField
  selectedFilter = 'all';

  @observableField
  status = 'too-short';

  @observableField
  statusText = formatViewModelRigStatus('too-short', '', 0);

  @observableField
  results: ViewModelRigResult[] = [];

  @observableField
  counts: ViewModelRigFilterCount[] = makeEmptyViewModelRigCounts();

  @observableField
  total = 0;

  @observableField
  highlightedIndex = 0;

  @observableField
  nowPlayingText = '';

  @observableField
  playerFraction = 0;

  private service = new ViewModelRigSearchService();
  private requestGeneration = 0;
  public playerUpdateCount = 0;
  /** Lifecycle events forwarded by the view that holds this model, in order. */
  public viewLifecycle: string[] = [];

  changeQuery(query: string): void {
    this.query = query;
    this.runSearch();
  }

  selectFilter(filter: string): void {
    this.selectedFilter = filter;
    this.runSearch();
  }

  moveHighlight(index: number): void {
    this.highlightedIndex = index;
  }

  /** Starts following a shared player observable. */
  attachPlayerState(playerState: ViewModelRigPlayerState): void {
    this.playerState = playerState;
    this.refreshNowPlaying();
  }

  protected override onObservableFieldUpdated(observableFieldName: string, _field: string): void {
    if (observableFieldName === 'playerState') {
      this.refreshNowPlaying();
    }
  }

  override start(_context?: unknown): void {
    this.viewLifecycle.push('start');
  }

  override suspend(): void {
    this.viewLifecycle.push('suspend');
  }

  override resume(_context?: unknown): void {
    this.viewLifecycle.push('resume');
  }

  override dispose(): void {
    this.viewLifecycle.push('dispose');
    this.requestGeneration++;
    super.dispose();
  }

  private refreshNowPlaying(): void {
    const playerState = this.playerState;
    if (!playerState) {
      return;
    }
    this.playerUpdateCount++;
    this.nowPlayingText = formatViewModelRigNowPlaying(
      playerState.title,
      playerState.position,
      playerState.duration
    );
    this.playerFraction = resolveViewModelRigPlayerFraction(
      playerState.position,
      playerState.duration
    );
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
}
