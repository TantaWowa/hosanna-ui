import { createHosannaTestTarget } from '@tantawowa/hosanna-tools/testing';
import config from '../hosanna-test.config';

export const testTarget = createHosannaTestTarget(config);
export const isBrowserTarget = testTarget.matches({ target: 'web' });
export const isDesktopWebTarget = testTarget.matches({ platform: 'browser', target: 'web' });
export const isTouchBrowserTarget = testTarget.matches({
  platform: 'browser',
  target: 'web',
});
