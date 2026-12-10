import { describe, expect, it } from 'vitest';
import { createHosannaTestTarget, matchesHosannaTestTarget, resolveHosannaTestTarget } from './target.js';

describe('Hosanna test target selection', () => {
  it('resolves environment-selected Roku device runs', () => {
    const target = resolveHosannaTestTarget(
      { appConfig: 'tv' },
      { HS_TEST_PLATFORM: 'roku', HS_TEST_TARGET: 'device' },
    );

    expect(target).toEqual({ platform: 'roku', target: 'device', appConfig: 'tv' });
    expect(matchesHosannaTestTarget(target, { platform: 'roku', target: 'device' })).toBe(true);
    expect(matchesHosannaTestTarget(target, { platform: 'web' })).toBe(false);
  });

  it('supports platform sets for shared TV and mobile suites', () => {
    const roku = createHosannaTestTarget(
      { appConfig: 'tv' },
      { HS_TEST_PLATFORM: 'roku', HS_TEST_TARGET: 'device' },
    );

    expect(roku.matches({ platform: ['roku', 'browser'] })).toBe(true);
    expect(roku.matches({ platform: ['browser'] })).toBe(false);
    expect(roku.isPlatform('roku')).toBe(true);
    expect(roku.isTarget('device')).toBe(true);
  });

  it('canonicalizes browser and simulator aliases', () => {
    expect(resolveHosannaTestTarget({}, { HS_TEST_PLATFORM: 'roku', HS_TEST_TARGET: 'browser' }).target)
      .toBe('web');
    expect(resolveHosannaTestTarget({}, { HS_TEST_PLATFORM: 'roku', HS_TEST_TARGET: 'simulator' }).target)
      .toBe('web');
  });
});
