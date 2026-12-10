/**
 * SceneGraph `CallFunc` / `callFunc` — shared limits for transpiler (HS-1120) and ESLint.
 * TS typings use `CallFunc(funcName, ...args)`; Roku caps total BrightScript arguments (tune when OS limits change).
 */

/** 0-based index where `...args` starts in `CallFunc(funcName: string, ...args: unknown[])` */
export const ROKU_CALLFUNC_VARIADIC_INDEX = 1;

/**
 * Maximum `arguments.length` for a single CallFunc/callFunc call (function name plus pass-through args).
 * Matches transpiler diagnostic HS-1120.
 */
export const ROKU_CALLFUNC_MAX_TOTAL_ARGUMENTS = 6;

export type RokuSgVariadicUnbundleRule = {
  variadicIndex: number;
  maxTotalArguments: number;
};

const CALLFUNC_RULE: RokuSgVariadicUnbundleRule = {
  variadicIndex: ROKU_CALLFUNC_VARIADIC_INDEX,
  maxTotalArguments: ROKU_CALLFUNC_MAX_TOTAL_ARGUMENTS,
};

/**
 * Methods that use `...rest` in typings but must emit as flat comma-separated BrightScript args.
 * Keys: TS identifier spelling (`CallFunc`, `callFunc`).
 */
export const ROKU_SG_VARIADIC_UNBUNDLE: Readonly<Record<string, RokuSgVariadicUnbundleRule>> = Object.freeze({
  CallFunc: CALLFUNC_RULE,
  callFunc: CALLFUNC_RULE,
});
