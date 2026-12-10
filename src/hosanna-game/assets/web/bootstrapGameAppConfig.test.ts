import { describe, expect, it } from 'vitest';
import { getGameLaunchArgs } from './bootstrapGameAppConfig';

describe('getGameLaunchArgs', () => {
  it('reads the direct game launch query argument', () => {
    expect(getGameLaunchArgs('?game=mini-golf')).toEqual({
      game: 'mini-golf',
      appConfig: undefined,
      targetProfile: undefined,
    });
  });
});
