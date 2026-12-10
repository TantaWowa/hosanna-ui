/**
 * Canonical supported / unsupported API surface for Hosanna → BrightScript.
 * HS codes in JSDoc reference transpiler diagnostics (see DiagnosticMessages).
 */

/** HS-1047 static / HS-1110 instance — must match transpiler arrayMethodMap. */
export const SUPPORTED_ARRAY_STATIC_METHODS = ['isArray', 'from', 'of'] as const;

export const SUPPORTED_ARRAY_INSTANCE_METHODS = [
  'map',
  'filter',
  'entries',
  'reduce',
  'reduceRight',
  'forEach',
  'slice',
  'splice',
  'copyWithin',
  'concat',
  'find',
  'findIndex',
  'findLast',
  'findLastIndex',
  'includes',
  'indexOf',
  'lastIndexOf',
  'join',
  'push',
  'pop',
  'shift',
  'unshift',
  'every',
  'some',
  'flat',
  'flatMap',
  'reverse',
  'sort',
  'SortBy',
  'keys',
  'values',
  'fill',
  'toString',
] as const;

/** HS-1048 — String static methods the transpiler implements (brsStaticFunctionMap). */
export const SUPPORTED_STRING_STATIC_METHODS = ['fromCharCode'] as const;

/**
 * HS-1109 — String instance methods implemented by StringCallExpressionHandler
 * (maps + toString). Not included: optional-chaining-only hs_string_* fallbacks for arbitrary names.
 */
export const SUPPORTED_STRING_INSTANCE_METHODS = [
  'charAt',
  'charCodeAt',
  'concat',
  'endsWith',
  'includes',
  'indexOf',
  'lastIndexOf',
  'match',
  'matchAll',
  'padEnd',
  'padStart',
  'repeat',
  'replace',
  'replaceAll',
  'slice',
  'split',
  'startsWith',
  'substring',
  'toLocaleLowerCase',
  'toLocaleUpperCase',
  'toLowerCase',
  'toString',
  'toUpperCase',
  'trim',
  'trimEnd',
  'trimStart',
] as const;

/** HS-1051 — Object static methods (brsObjectFunctionMap). */
export const SUPPORTED_OBJECT_STATIC_METHODS = [
  'assign',
  'defineProperties',
  'defineProperty',
  'entries',
  'getOwnPropertyNames',
  'keys',
  'values',
] as const;

/**
 * HS-1050 — Object.prototype-style instance names treated as unsupported on plain objects
 * (ObjectInstanceExpressionHandler.unsupportedObjectInstanceMethods).
 */
export const OBJECT_INSTANCE_UNSUPPORTED_METHOD_NAMES = [
  'defineProperties',
  'defineProperty',
  'freeze',
  'getOwnPropertyDescriptor',
  'getOwnPropertyDescriptors',
  'getPrototypeOf',
  'isExtensible',
  'isFrozen',
  'isSealed',
  'preventExtensions',
  'seal',
  'setPrototypeOf',
  'toLocaleDateString',
  'toLocaleString',
  'toLocaleTimeString',
] as const;

/** Human-readable notes (documentation / future diagnostics). */
export const OBJECT_INSTANCE_UNSUPPORTED_DETAILS = Object.freeze({
  freeze: 'Requires Roku OS 11.5+ and not universally needed; use explicit immutability patterns instead.',
  isFrozen: 'Requires Roku OS 11.5+ and not commonly used in BRS context.',
  seal: 'No direct BRS equivalent; sealing (preventing new properties while allowing modification) isn’t supported by AAs.',
  isSealed: 'No direct BRS equivalent; sealing concept doesn’t exist in BRS AAs.',
  preventExtensions: 'No BRS equivalent; AAs are always extensible unless frozen (in newer OS versions).',
  isExtensible: 'No BRS equivalent; AAs are extensible by default unless frozen.',
  getOwnPropertyDescriptors: 'No BRS equivalent; AAs don’t have property descriptors like JS (configurable, enumerable, etc.).',
  defineProperty: 'No BRS equivalent; AAs don’t support property descriptors or advanced property definitions.',
  defineProperties: 'No BRS equivalent; bulk property definition with descriptors isn’t supported.',
  getOwnPropertyDescriptor: 'No BRS equivalent; AAs lack property descriptor metadata.',
  setPrototypeOf: 'Not supported; BRS AAs don’t use prototype chains, and your class system handles inheritance differently.',
  getPrototypeOf: 'Not supported; use your existing constructorName/class hierarchy system instead.',
  toLocaleString: 'Date/Number method; use on Date, HsDate, or number types.',
  toLocaleDateString: 'Date method; use on Date or HsDate.',
  toLocaleTimeString: 'Date method; use on Date or HsDate.',
} satisfies Readonly<Record<string, string>>);

/** HS-1101 — Promise static methods mapped to HsPromise. */
export const HSPROMISE_SUPPORTED_STATIC_METHODS = [
  'resolve',
  'reject',
  'all',
  'race',
  'allSettled',
  'any',
] as const;

/** HS-1102 — HsPromise instance surface (lint heuristic). */
export const HSPROMISE_SUPPORTED_INSTANCE_METHODS = ['then', 'catch', 'finally'] as const;

/** HS-1108 — Math methods (MathCallExpressionHandler.brsFunctionMap). */
export const SUPPORTED_MATH_METHODS = [
  'abs',
  'atan',
  'sin',
  'cos',
  'tan',
  'exp',
  'sqrt',
  'log',
  'random',
  'sign',
  'min',
  'max',
  'pow',
  'round',
  'ceil',
  'floor',
  'asin',
  'acos',
  'atan2',
  'cbrt',
  'trunc',
  'fround',
  'imul',
  'hypot',
  'log10',
  'log2',
  'expm1',
  'log1p',
  'clz32',
  'sinh',
  'cosh',
  'tanh',
  'asinh',
  'acosh',
  'atanh',
] as const;

export const SUPPORTED_MATH_PROPERTIES = [
  'PI',
  'E',
  'LN2',
  'LN10',
  'LOG2E',
  'LOG10E',
  'SQRT2',
  'SQRT1_2',
] as const;

/** HS-1064 — Number static (NumberCallExpressionHandler.brsFunctionMap). */
export const SUPPORTED_NUMBER_STATIC_METHODS = [
  'isFinite',
  'isInteger',
  'isNaN',
  'isSafeInteger',
  'parseFloat',
  'parseInt',
  'toString',
] as const;

/** HS-1045 */
export const SUPPORTED_JSON_METHODS = ['parse', 'stringify'] as const;

/**
 * HS-1046 — `console` methods implemented by `ConsoleCallExpressionHandler` in the transpiler.
 * Any other `console.*` call receives ConsoleFunctionNotSupported.
 */
export const SUPPORTED_CONSOLE_METHOD_NAMES = [
  'log',
  'debug',
  'info',
  'warn',
  'error',
  'assert',
  'clear',
  'count',
  'countReset',
  'group',
  'groupCollapsed',
  'groupEnd',
  'time',
  'timeEnd',
  'timeLog',
  'timeStamp',
  'trace',
  'transpileError',
] as const;

/** HS-1095 — flags the transpiler rejects (BabelVisitor / Class-utils). */
export const UNSUPPORTED_REGEX_FLAGS = ['u', 'y'] as const;

/** HS-1039 — compound assignment operators emitted for BrightScript (lint rule). */
export const SUPPORTED_COMPOUND_ASSIGNMENT_OPERATORS = ['=', '+=', '-=', '*=', '/='] as const;

/** HS-1040 / HS-1041 — destructuring parent contexts (lint rule). */
export const SUPPORTED_DESTRUCTURING_PARENT_TYPES = [
  'VariableDeclarator',
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
] as const;

export function toReadonlySet<T extends string>(arr: readonly T[]): ReadonlySet<T> {
  return new Set(arr);
}
