export type TestStreamEnvironment = NodeJS.ProcessEnv | Record<string, string | undefined>;

/**
 * Resolve the clear, test-only media fixture URL used by Roku and browser tests.
 * Credentials are deliberately forbidden because this value is embedded in
 * test configuration and appears in launch diagnostics.
 */
export function resolveTestStreamBaseUrl(env: TestStreamEnvironment): string | undefined {
  const raw = env.HS_TEST_STREAM_BASE_URL?.trim();
  if (!raw) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`HS_TEST_STREAM_BASE_URL must be an absolute HTTP(S) URL: ${raw}`);
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol) ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error(
      'HS_TEST_STREAM_BASE_URL must be a clear absolute HTTP(S) URL without credentials, a query, or a fragment.',
    );
  }
  return parsed.toString().replace(/\/$/, '');
}
