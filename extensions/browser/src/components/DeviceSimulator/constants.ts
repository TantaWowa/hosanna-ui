export enum MODAL_SCALE {
  XXS = 0.1,
  XS = 0.2,
  SM = 0.3,
  MD = 0.5,
}

export const SIMULATOR_DIMENSIONS = {
  width: 1920,
  height: 1080,
} as const;

export const INITIAL_OFFSETS = {
  right: 16, // right-4 = 16px
  top: 36,   // top-9 = 36px
} as const;

export enum SERVER_DELAY {
  ZERO = 0,
  THREE_HUNDRED = 300,
  FIVE_HUNDRED = 500,
}

export const DEFAULT_SIMULATOR_POSITION = {
  left: 100,
  top: 100,
} as const;


