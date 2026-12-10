import { rcompare, valid } from 'semver';

export type CompilerReleaseChoice = {
  label: string;
  value: string;
  recommended?: boolean;
  releasedAt?: string;
};

export type CompilerReleaseCatalogSource = 'npm' | 'bundled';

export type LoadCompilerReleaseChoicesOptions = {
  fetchReleases?: FetchLike;
  /** @deprecated Public npm compiler releases do not require a license. Ignored. */
  licenseKey?: string;
  maxReleases?: number;
};

export type LoadCompilerReleaseChoicesResult = {
  choices: CompilerReleaseChoice[];
  source: CompilerReleaseCatalogSource;
  warnings: string[];
};

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type NpmCompilerMetadata = {
  versions?: Record<string, { deprecated?: string }>;
  time?: Record<string, string>;
  'dist-tags'?: Record<string, string>;
  error?: string;
};

export const COMPILER_NPM_PACKAGE = '@tantawowa/hsc';
export const COMPILER_NPM_REGISTRY = 'https://registry.npmjs.org';
export const DEFAULT_COMPILER_RELEASE_LIMIT = 12;

// Offline callers retain their configured/installed versions. Do not offer old
// Keygen releases as npm choices, or assume a release has already been published.
export const BUNDLED_COMPILER_RELEASE_CHOICES: CompilerReleaseChoice[] = [];

export async function loadCompilerReleaseChoices(
  options: LoadCompilerReleaseChoicesOptions = {},
): Promise<LoadCompilerReleaseChoicesResult> {
  try {
    const choices = await fetchNpmCompilerReleaseChoices(options.fetchReleases, options.maxReleases);
    if (choices.length === 0) {
      throw new Error('no compiler releases returned');
    }
    return {
      choices,
      source: 'npm',
      warnings: [],
    };
  } catch (error) {
    return {
      choices: BUNDLED_COMPILER_RELEASE_CHOICES,
      source: 'bundled',
      warnings: [`Failed to load compiler releases from npm: ${error instanceof Error ? error.message : String(error)}`],
    };
  }
}

export function formatCompilerReleaseDate(releasedAt: string): string {
  const dateOnlyMatch = releasedAt.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnlyMatch
    ? new Date(Date.UTC(Number(dateOnlyMatch[1]), Number(dateOnlyMatch[2]) - 1, Number(dateOnlyMatch[3])))
    : new Date(releasedAt);
  if (Number.isNaN(date.getTime())) return releasedAt;

  const hasTime = !dateOnlyMatch;
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    ...(hasTime ? {
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    } : {}),
  }).format(date);
}

async function fetchNpmCompilerReleaseChoices(
  fetchReleases: FetchLike = defaultFetch,
  maxReleases = DEFAULT_COMPILER_RELEASE_LIMIT,
): Promise<CompilerReleaseChoice[]> {
  const response = await fetchReleases(`${COMPILER_NPM_REGISTRY}/${encodeURIComponent(COMPILER_NPM_PACKAGE)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({})) as NpmCompilerMetadata;
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);

  const choices: CompilerReleaseChoice[] = Object.entries(body.versions ?? {})
    .filter(([version, metadata]) => valid(version) && /^\d+\.\d+\.\d+$/.test(version) && !metadata.deprecated)
    .sort(([left], [right]) => rcompare(left, right))
    .slice(0, maxReleases)
    .map(([version]) => ({ label: `Stable ${version}`, value: version, releasedAt: body.time?.[version] }));
  const recommended = choices.find(choice => choice.value === body['dist-tags']?.latest) ?? choices[0];
  if (recommended) recommended.recommended = true;
  return choices;
}

function defaultFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const fetchFn = (globalThis as { fetch?: FetchLike }).fetch;
  if (!fetchFn) {
    throw new Error('global fetch is not available');
  }
  return fetchFn(input, init);
}
