// Shared, view-independent behaviour for the ViewModel comparison rig.
// Both screen variants call these functions, so the only difference between
// them is where the resulting state lives: on the view, or on a ViewModel.
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

export interface ViewModelRigResult {
  id: string;
  title: string;
  subtitle: string;
  kind: string;
  progress: number;
}

export interface ViewModelRigFilterCount {
  id: string;
  label: string;
  count: number;
}

export interface ViewModelRigSearchResponse {
  generation: number;
  results: ViewModelRigResult[];
  counts: ViewModelRigFilterCount[];
  total: number;
}

export const VIEW_MODEL_RIG_VISIBLE_RESULTS = 24;
export const VIEW_MODEL_RIG_MINIMUM_QUERY_LENGTH = 2;
export const VIEW_MODEL_RIG_CATALOGUE_SIZE = 120;

const FILTER_IDS = ['all', 'show', 'episode', 'short', 'live', 'course'];
const FILTER_LABELS = ['All', 'Shows', 'Episodes', 'Shorts', 'Live', 'Courses'];
const KINDS = ['show', 'episode', 'short', 'live', 'course'];
const SUBJECTS = ['Home', 'Faith', 'Garden', 'Journey', 'Morning', 'Family', 'Health', 'Story'];
const FORMS = ['Sessions', 'Stories', 'Notes', 'Hour', 'Table', 'Road'];

export function getViewModelRigFilterIds(): string[] {
  return FILTER_IDS;
}

export function makeViewModelRigCatalogue(): ViewModelRigResult[] {
  const catalogue: ViewModelRigResult[] = [];
  for (let index = 0; index < VIEW_MODEL_RIG_CATALOGUE_SIZE; index++) {
    const subject = SUBJECTS[index % SUBJECTS.length];
    const form = FORMS[index % FORMS.length];
    const kind = KINDS[index % KINDS.length];
    catalogue.push({
      id: `viewModelRigItem${index}`,
      title: `${subject} ${form} ${index + 1}`,
      subtitle: `${kind} · part ${(index % 9) + 1}`,
      kind,
      progress: ((index * 7) % 100) / 100,
    });
  }
  return catalogue;
}

export function makeEmptyViewModelRigCounts(): ViewModelRigFilterCount[] {
  const counts: ViewModelRigFilterCount[] = [];
  for (let index = 0; index < FILTER_IDS.length; index++) {
    counts.push({ id: FILTER_IDS[index], label: FILTER_LABELS[index], count: 0 });
  }
  return counts;
}

function matchesQuery(item: ViewModelRigResult, normalizedQuery: string): boolean {
  return item.title.toLowerCase().indexOf(normalizedQuery) !== -1;
}

export function searchViewModelRigCatalogue(
  catalogue: ViewModelRigResult[],
  query: string,
  filter: string,
  generation: number
): ViewModelRigSearchResponse {
  const normalizedQuery = query.trim().toLowerCase();
  const counts = makeEmptyViewModelRigCounts();
  const results: ViewModelRigResult[] = [];
  let total = 0;
  for (const item of catalogue) {
    if (!matchesQuery(item, normalizedQuery)) {
      continue;
    }
    counts[0].count++;
    for (let index = 1; index < counts.length; index++) {
      if (counts[index].id === item.kind) {
        counts[index].count++;
      }
    }
    if (filter === 'all' || filter === item.kind) {
      total++;
      if (results.length < VIEW_MODEL_RIG_VISIBLE_RESULTS) {
        results.push(item);
      }
    }
  }
  return { generation, results, counts, total };
}

export function resolveViewModelRigStatus(query: string, total: number): string {
  if (query.trim().length < VIEW_MODEL_RIG_MINIMUM_QUERY_LENGTH) {
    return 'too-short';
  }
  if (total === 0) {
    return 'empty';
  }
  return 'results';
}

export function formatViewModelRigStatus(status: string, query: string, total: number): string {
  if (status === 'too-short') {
    return `Type at least ${VIEW_MODEL_RIG_MINIMUM_QUERY_LENGTH} characters`;
  }
  if (status === 'loading') {
    return `Searching for "${query.trim()}"`;
  }
  if (status === 'empty') {
    return `Nothing found for "${query.trim()}"`;
  }
  if (status === 'error') {
    return 'Search failed';
  }
  return `${total} results for "${query.trim()}"`;
}

export function formatViewModelRigNowPlaying(title: string, position: number, duration: number): string {
  return `Now playing: ${title} · ${Math.floor(position)}s of ${Math.floor(duration)}s`;
}

export function resolveViewModelRigPlayerFraction(position: number, duration: number): number {
  if (duration <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, position / duration));
}

/**
 * Stands in for an injected search service. It answers through a promise, as
 * a real service would, so both variants carry the same request-generation
 * guard that a production screen needs.
 */
export class ViewModelRigSearchService {
  private catalogue: ViewModelRigResult[] = makeViewModelRigCatalogue();

  search(query: string, filter: string, generation: number): HsPromise<ViewModelRigSearchResponse> {
    return HsPromise.resolve(searchViewModelRigCatalogue(this.catalogue, query, filter, generation));
  }
}
