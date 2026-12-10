import type { ISGROBitmap, ISGRORegion, ISGROScreen } from '@hs-src/hosanna-bridge-core/brs-api';
import type { GameBitmapSource, GameRegionSource, GameScreen } from './types';

type AssertExtends<T extends U, U> = T extends U ? true : never;

export type _RoScreenSupportsGameScreen = AssertExtends<ISGROScreen, GameScreen>;
export type _GameBitmapSourceUsesRoBitmap = AssertExtends<GameBitmapSource, ISGROBitmap>;
export type _GameRegionSourceUsesRoRegion = AssertExtends<GameRegionSource, ISGRORegion>;
