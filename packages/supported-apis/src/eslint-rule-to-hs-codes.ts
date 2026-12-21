/**
 * ESLint rule name (without @hosanna-eslint/) → HS diagnostic codes.
 * Uppercase HS-XXXX form is canonical; hs:disable uses lowercase via ESLINT_RULE_TO_HS_CODES_LOWER.
 */

const RULE_TO_CODES = {
  'no-async-function-pointer-invalid-reference': ['HS-1094'],
  'notification-handler-valid': ['HS-1078'],
  'no-runtime-conditional-compilation': ['HS-1142'],
  'no-this-in-non-arrow-closure': ['HS-1098'],
  'no-json-imports': ['HS-1061'],
  'no-await-expression': ['HS-1032', 'HS-1150', 'HS-1151', 'HS-1152', 'HS-1153', 'HS-1154', 'HS-1155', 'HS-1156'],
  'no-nested-functions': ['HS-1035'],
  'no-inline-classes': ['HS-1062'],
  'computed-property-in-object-literal': ['HS-1031'],
  // HS-1099 is reported when rule option reportNewDateAsHs1099 is enabled (see strict config).
  'no-date-usage': ['HS-1082', 'HS-1052', 'HS-1083', 'HS-1084', 'HS-1099'],
  'no-reserved-words': ['HS-1027'],
  'no-unsupported-array-methods': ['HS-1047', 'HS-1110'],
  'no-unsupported-string-methods': ['HS-1048', 'HS-1109'],
  'no-epsilon-usage': ['HS-1065'],
  'no-nan-usage': ['HS-1022'],
  'no-number-isnan': ['HS-1066'],
  'no-non-null-on-call-expression': ['HS-1072'],
  'no-isnan-emulated': ['HS-1067'],
  'no-large-numeric-literals': ['HS-1075'],
  'no-function-expression-on-anonymous-object': ['HS-1024'],
  'no-iife-usage': ['HS-1030'],
  'no-ts-module-declarations': ['HS-1018', 'HS-1017'],
  'no-function-reference-outside-module': ['HS-1025'],
  'no-closure-variable-modification': ['HS-1023'],
  'no-closure-captures-variable-before-assignment': ['HS-1116'],
  'no-native-function-closure-or-variadic-invocation': ['HS-1115'],
  'no-export-aliasing': ['HS-1012'],
  'no-unary-on-illegal-type': ['HS-1070'],
  'no-union-expression-in-non-statement': ['HS-1013'],
  'no-call-on-anonymous-function': ['HS-1029'],
  'no-unsupported-regex-flags': ['HS-1095'],
  'promise-static-polyfilled': ['HS-1100'],
  'symbol-basic-support-roku': ['HS-1117'],
  'no-unsupported-promise-methods': ['HS-1101', 'HS-1102'],
  'no-unsafe-number-parsing': ['HS-1105'],
  'no-json-stringify-space': ['HS-1097'],
  'no-infinity-usage': ['HS-1038'],
  'no-too-many-if-else': ['HS-1002'],
  'no-too-many-switch-cases': ['HS-1003'],
  'no-logical-expression-limit': ['HS-1036'],
  'no-too-many-nots': ['HS-1060'],
  'no-unsupported-compound-assignment': ['HS-1039'],
  'no-object-prototype': ['HS-1077'],
  'no-buffer-api': ['HS-1085'],
  'no-crypto-api': ['HS-1086'],
  'no-json-stringify-replacer': ['HS-1096'],
  'no-unsupported-object-methods': ['HS-1050', 'HS-1051'],
  'no-unsupported-math-methods': ['HS-1108'],
  'no-unsupported-number-static-methods': ['HS-1064'],
  'no-interface-computed-property': ['HS-1080'],
  'no-argument-binding': ['HS-1071'],
  'no-for-in-on-array': ['HS-1033'],
  'no-unsupported-json-functions': ['HS-1045'],
  'no-find-node-method': ['HS-1076'],
  'no-unsupported-destructuring-context': ['HS-1040', 'HS-1041'],
  'no-for-of-on-non-array': ['HS-1014'],
  // ESLint often flags unknown/non-basic as HS-1019; emit may use IHsIdentifiable (HS-1054/1058) or any/unknown equality (HS-1118). Map all so one eslint-disable matches the compiler.
  'no-basic-type-binary-comparison': ['HS-1019', 'HS-1054', 'HS-1058', 'HS-1118'],
  'no-ihs-identifiable-binary-comparison': ['HS-1054', 'HS-1058'],
  'no-mixed-brs-node-binary-comparison': ['HS-1019'],
  'no-function-typed-as-any': ['HS-1034'],
  'no-suboptimal-array-access': ['HS-1042', 'HS-1042_1', 'HS-1043', 'HS-1044'],
  'no-string-method-on-non-string': ['HS-1106'],
  'no-number-method-on-non-number': ['HS-1107'],
  'no-static-member-access-with-this': ['HS-1056'],
  'no-typeof-brs-node-method': ['HS-1103'],
  'no-comparison-brs-node-method': ['HS-1104'],
  'no-sgnode-equality-unsafe': ['HS-1114'],
  'no-any-unknown-equality-unsafe': ['HS-1118'],
  'no-unsafe-any-operation': ['HS-1163'],
  'no-recursion-in-logical-expression': ['HS-1037'],
  'no-ternary-iife-slow-path': ['HS-1112'],
  'no-nullish-coalescing-iife-slow-path': ['HS-1113'],
  'no-unsigned-right-shift': ['HS-1119'],
  'no-callfunc-too-many-arguments': ['HS-1120'],
  'no-member-assignment-on-callable-reference': ['HS-1121'],
  'no-for-in-over-scenegraph-node': ['HS-1122'],
  'no-for-in-unsupported-rhs': ['HS-1123'],
  'no-top-level-runtime-in-no-module': ['HS-1133'],
  'no-case-insensitive-class-collision': ['HS-1020'],
  'no-duplicate-class-name': ['HS-1063'],
  'no-getter-setter-mismatch': ['HS-1057'],
  'no-vague-state-field-usage': ['HS-1073'],
  'no-vague-computed-access': ['HS-1081'],
  'no-conditional-compilation-else': ['HS-1091'],
  'no-case-insensitive-module-collision': ['HS-1021'],
  'no-console-api': ['HS-1046'],
  'no-is-prototype-of-arity': ['HS-1049'],
  'no-unsupported-spread-context': ['HS-1093', 'HS-1005'],
  'no-unsupported-delete-operator': ['HS-1016', 'HS-1001'],
  'no-mixed-conditional-compilation': ['HS-1011'],
  'no-unsupported-update-non-number': ['HS-1026'],
  'no-ambiguous-array-method-call': ['HS-1069'],
  'no-satisfies-expression': ['HS-1132'],
  'weakmap-converted-to-map': ['HS-1128'],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type EslintRuleName = keyof typeof RULE_TO_CODES;

export const ESLINT_RULE_TO_HS_CODES = Object.freeze(
  RULE_TO_CODES as unknown as { readonly [K in EslintRuleName]: readonly string[] }
);

/** Precomputed lowercase codes for hs:disable matching. */
export const ESLINT_RULE_TO_HS_CODES_LOWER = Object.freeze(
  Object.fromEntries(
    Object.entries(ESLINT_RULE_TO_HS_CODES).map(([rule, codes]) => [
      rule,
      Object.freeze(codes.map((c) => c.toLowerCase())),
    ])
  ) as Readonly<Record<string, readonly string[]>>
);

/** Shape expected by transpiler eslintMappings / diagnosticUtils.resolveToHsCodes. */
export function toEslintToHsMapping(): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [rule, codes] of Object.entries(ESLINT_RULE_TO_HS_CODES)) {
    const arr = [...codes];
    out[rule] = arr.length === 1 ? arr[0]! : arr;
  }
  return out;
}
