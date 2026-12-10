import { describe, expect, it } from 'vitest';
import { createSampleWebLaunchArgs } from '../platforms/web/lib/sample-web-launch-args';

describe('sample web launch arguments', () => {
  it('keeps explicit content values as strings without duplicate aliases', () => {
    const { args } = createSampleWebLaunchArgs('?contentID=0042&MediaType=episode&payload=%7B%22enabled%22%3Atrue%7D');

    expect(args).toMatchObject({
      contentId: '0042',
      mediaType: 'episode',
      payload: { enabled: true },
    });
    expect(args).not.toHaveProperty('contentID');
    expect(args).not.toHaveProperty('MediaType');
  });

  it('uses the framework disposition for internal and forwarded browser keys', () => {
    const { args } = createSampleWebLaunchArgs(
      '?device=galaxy-z-fold6-open&deviceChrome=on&pwa=true&designWidth=707&custom=%5B1%2C2%5D&__proto__=unsafe'
    );

    expect(args).toMatchObject({
      device: 'galaxy-z-fold6-open',
      designWidth: '707',
      custom: [1, 2],
    });
    expect(args).not.toHaveProperty('deviceChrome');
    expect(args).not.toHaveProperty('pwa');
    expect(Object.prototype.hasOwnProperty.call(args, '__proto__')).toBe(false);
  });

  it('preserves malformed JSON-shaped generic values as raw strings', () => {
    const { args } = createSampleWebLaunchArgs(new URLSearchParams('custom=%7Bbroken'));
    expect(args.custom).toBe('{broken');
  });
});
