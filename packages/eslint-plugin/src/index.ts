import { wrapRuleWithHsDisable } from './utils/hs-disable';
import noHosannaGeneratedImports from './rules/no-hosanna-generated-imports';
import hosannaImportPrefix from './rules/hosanna-import-prefix';
import noJsonImports from './rules/no-json-imports';
import noAsyncManagerCommandsImport from './rules/no-async-manager-commands-import';
import noAwaitExpression from './rules/no-await-expression';
import noNestedFunctions from './rules/no-nested-functions';
import noInlineClasses from './rules/no-inline-classes';
import computedPropertyInObjectLiteral from './rules/computed-property-in-object-literal';
import noHotPathAllocation from './rules/no-hot-path-allocation';
import noDateUsage from './rules/no-date-usage';
import noReservedWords from './rules/no-reserved-words';
import noUnsupportedArrayMethods from './rules/no-unsupported-array-methods';
import noUnsupportedStringMethods from './rules/no-unsupported-string-methods';
import noEpsilonUsage from './rules/no-epsilon-usage';
import noNaNUsage from './rules/no-nan-usage';
import noNumberIsNaN from './rules/no-number-isnan';
import noUnsafeNumberParsing from './rules/no-unsafe-number-parsing';
import noNonNullOnCallExpression from './rules/no-non-null-on-call-expression';
import noIsNaNEmulated from './rules/no-isnan-emulated';
import noLargeNumericLiterals from './rules/no-large-numeric-literals';
import noFunctionExpressionOnAnonymousObject from './rules/no-function-expression-on-anonymous-object';
import noIifeUsage from './rules/no-iife-usage';
import noTsModuleDeclarations from './rules/no-ts-module-declarations';
import noFunctionReferenceOutsideModule from './rules/no-function-reference-outside-module';
import noClosureVariableModification from './rules/no-closure-variable-modification';
import noClosureCapturesVariableBeforeAssignment from './rules/no-closure-captures-variable-before-assignment';
import noSelfCapturingClosureProperty from './rules/no-self-capturing-closure-property';
import noSelfCapturingClassFieldArrow from './rules/no-self-capturing-class-field-arrow';
import weakmapConvertedToMap from './rules/weakmap-converted-to-map';
import requireSgObserverCleanup from './rules/require-sg-observer-cleanup';
import noNativeFunctionClosureOrVariadicInvocation from './rules/no-native-function-closure-or-variadic-invocation';
import noExportAliasing from './rules/no-export-aliasing';
import noUnaryOnIllegalType from './rules/no-unary-on-illegal-type';
import noUnionExpressionInNonStatement from './rules/no-union-expression-in-non-statement';
import noCallOnAnonymousFunction from './rules/no-call-on-anonymous-function';
import noImportExtensions from './rules/no-import-extensions';
import notificationHandlerValid from './rules/notification-handler-valid';
import noFreshCallbackInUnsubscribe from './rules/no-fresh-callback-in-unsubscribe';
import noSupplementaryDeclarativeViewLifecycle from './rules/no-supplementary-declarative-view-lifecycle';
import viewRegistrationValid from './rules/view-registration-valid';
import requireLifecycleSuper from './rules/require-lifecycle-super';
import noSideEffectsInGetViews from './rules/no-side-effects-in-get-views';
import subscriptionCleanup from './rules/subscription-cleanup';
import focusTargetValid from './rules/focus-target-valid';
import noViewCaptureInFragmentCallback from './rules/no-view-capture-in-fragment-callback';
import noDuplicateSiblingId from './rules/no-duplicate-sibling-id';
import batchDataSourceUpdates from './rules/batch-data-source-updates';
import noAsyncFunctionPointerInvalidReference from './rules/no-async-function-pointer-invalid-reference';
import appConfigJsonValid from './rules/app-config-json-valid';
import appConfigStyleKeyValid from './rules/app-config-style-key-valid';
import appConfigGetValid from './rules/app-config-get-valid';
import appConfigRowsCellsValid from './rules/app-config-rows-cells-valid';
import noUnsupportedRegexFlags from './rules/no-unsupported-regex-flags';
import noUint8ArrayDeclaration from './rules/no-uint8array-declaration';
import noThisInNonArrowClosure from './rules/no-this-in-non-arrow-closure';
import noConditionalCompilationElse from './rules/no-conditional-compilation-else';
import noMixedConditionalCompilation from './rules/no-mixed-conditional-compilation';
import noRuntimeConditionalCompilation from './rules/no-runtime-conditional-compilation';
import noJsonStringifySpace from './rules/no-json-stringify-space';
import promiseStaticPolyfilled from './rules/promise-static-polyfilled';
import symbolBasicSupportRoku from './rules/symbol-basic-support-roku';
import noUnsupportedPromiseMethods from './rules/no-unsupported-promise-methods';

// Tier 1: Pure AST rules (LOW performance impact)
import noInfinityUsage from './rules/no-infinity-usage';
import noTooManyIfElse from './rules/no-too-many-if-else';
import noTooManySwitchCases from './rules/no-too-many-switch-cases';
import noLogicalExpressionLimit from './rules/no-logical-expression-limit';
import noTooManyNots from './rules/no-too-many-nots';
import noUnsupportedCompoundAssignment from './rules/no-unsupported-compound-assignment';
import noBufferApi from './rules/no-buffer-api';
import noCryptoApi from './rules/no-crypto-api';
import noJsonStringifyReplacer from './rules/no-json-stringify-replacer';
import noUnsupportedObjectMethods from './rules/no-unsupported-object-methods';
import noUnsupportedMathMethods from './rules/no-unsupported-math-methods';
import noUnsupportedNumberStaticMethods from './rules/no-unsupported-number-static-methods';
import noInterfaceComputedProperty from './rules/no-interface-computed-property';
import noArgumentBinding from './rules/no-argument-binding';
import noForInOnArray from './rules/no-for-in-on-array';
import noForInOverScenegraphNode from './rules/no-for-in-over-scenegraph-node';
import noForInUnsupportedRhs from './rules/no-for-in-unsupported-rhs';
import noUnsupportedJsonFunctions from './rules/no-unsupported-json-functions';
import noFindNodeMethod from './rules/no-find-node-method';
import noUnsupportedDestructuringContext from './rules/no-unsupported-destructuring-context';
import noCaseInsensitiveModuleCollision from './rules/no-case-insensitive-module-collision';
import noConsoleApi from './rules/no-console-api';
import noIsPrototypeOfArity from './rules/no-is-prototype-of-arity';
import noUnsupportedSpreadContext from './rules/no-unsupported-spread-context';
import noUnsupportedDeleteOperator from './rules/no-unsupported-delete-operator';
import statementVoidExpressionErased from './rules/statement-void-expression-erased';
import noSatisfiesExpression from './rules/no-satisfies-expression';
import noArrayMethodInHotPath from './rules/no-array-method-in-hot-path';
import noRepeatedFieldReadsInLoop from './rules/no-repeated-field-reads-in-loop';

// Tier 2: Type-aware rules (MEDIUM performance impact)
import noForOfOnNonArray from './rules/no-for-of-on-non-array';
import noBasicTypeBinaryComparison from './rules/no-basic-type-binary-comparison';
import noIhsIdentifiableBinaryComparison from './rules/no-ihs-identifiable-binary-comparison';
import noMixedBrsNodeBinaryComparison from './rules/no-mixed-brs-node-binary-comparison';
import noFunctionTypedAsAny from './rules/no-function-typed-as-any';
import noSuboptimalArrayAccess from './rules/no-suboptimal-array-access';
import noStringMethodOnNonString from './rules/no-string-method-on-non-string';
import noNumberMethodOnNonNumber from './rules/no-number-method-on-non-number';
import noStaticMemberAccessWithThis from './rules/no-static-member-access-with-this';
import noTypeofBrsNodeMethod from './rules/no-typeof-brs-node-method';
import noComparisonBrsNodeMethod from './rules/no-comparison-brs-node-method';
import noSgnodeEqualityUnsafe from './rules/no-sgnode-equality-unsafe';
import noAnyUnknownEqualityUnsafe from './rules/no-any-unknown-equality-unsafe';
import noUnsafeAnyOperation from './rules/no-unsafe-any-operation';
import noSgnNodeMutation from './rules/no-sgn-node-mutation';
import noRecursionInLogicalExpression from './rules/no-recursion-in-logical-expression';
import noTernaryIifeSlowPath from './rules/no-ternary-iife-slow-path';
import noNullishCoalescingIifeSlowPath from './rules/no-nullish-coalescing-iife-slow-path';
import noNullishCoalescingBareLocalCapture from './rules/no-nullish-coalescing-bare-local-capture';
import noTernaryBareLocalCapture from './rules/no-ternary-bare-local-capture';
import noCtorParamPropertyClosureCapture from './rules/no-ctor-param-property-closure-capture';
import noBareOptionalParameterProperty from './rules/no-bare-optional-parameter-property';
import noUnsignedRightShift from './rules/no-unsigned-right-shift';
import bitwiseOperatorPolyfill from './rules/bitwise-operator-polyfill';
import logicalCompoundAssignmentLowered from './rules/logical-compound-assignment-lowered';
import noCallfuncTooManyArguments from './rules/no-callfunc-too-many-arguments';
import noMemberAssignmentOnCallableReference from './rules/no-member-assignment-on-callable-reference';
import noUnsupportedUpdateNonNumber from './rules/no-unsupported-update-non-number';
import noAmbiguousArrayMethodCall from './rules/no-ambiguous-array-method-call';
import noTypeofRokuGlobalFunctions from './rules/no-typeof-roku-global-functions';
import noTopLevelRuntimeInNoModule from './rules/no-top-level-runtime-in-no-module';
import preferSortBy from './rules/prefer-sort-by';

// Tier 3: Cross-file / deep analysis rules (HIGH performance impact)
import noCaseInsensitiveClassCollision from './rules/no-case-insensitive-class-collision';
import noDuplicateClassName from './rules/no-duplicate-class-name';
import noGetterSetterMismatch from './rules/no-getter-setter-mismatch';
import arrowAssignedToMethodSignatureMember from './rules/arrow-assigned-to-method-signature-member';
import noVagueStateFieldUsage from './rules/no-vague-state-field-usage';
import noVagueComputedAccess from './rules/no-vague-computed-access';
import { hasExcludeFromPlatformRokuDirective } from './utils/excludeFromPlatformRoku';

const preprocess = (text: string, _filename: string) => {
  if (hasExcludeFromPlatformRokuDirective(text)) {
    return [''];
  }
  return [text];
};

const jsonPreprocess = (text: string, _filename: string) => {
  return [text];
};

// Wrap all hosanna rules to respect hs:disable-next-line and /* hs:disable */ directives
function w(name: string, rule: import('eslint').Rule.RuleModule) {
  return wrapRuleWithHsDisable(rule, name);
}

const plugin = {
  rules: {
    // Original rules
    'no-async-manager-commands-import': w('no-async-manager-commands-import', noAsyncManagerCommandsImport),
    'no-hosanna-generated-imports': w('no-hosanna-generated-imports', noHosannaGeneratedImports),
    'hosanna-import-prefix': w('hosanna-import-prefix', hosannaImportPrefix),
    'no-json-imports': w('no-json-imports', noJsonImports),
    'no-await-expression': w('no-await-expression', noAwaitExpression),
    'no-nested-functions': w('no-nested-functions', noNestedFunctions),
    'no-inline-classes': w('no-inline-classes', noInlineClasses),
    'computed-property-in-object-literal': w('computed-property-in-object-literal', computedPropertyInObjectLiteral),
    'no-hot-path-allocation': w('no-hot-path-allocation', noHotPathAllocation),
    'no-date-usage': w('no-date-usage', noDateUsage),
    'no-reserved-words': w('no-reserved-words', noReservedWords),
    'no-unsupported-array-methods': w('no-unsupported-array-methods', noUnsupportedArrayMethods),
    'no-unsupported-string-methods': w('no-unsupported-string-methods', noUnsupportedStringMethods),
    'no-epsilon-usage': w('no-epsilon-usage', noEpsilonUsage),
    'no-nan-usage': w('no-nan-usage', noNaNUsage),
    'no-number-isnan': w('no-number-isnan', noNumberIsNaN),
    'no-unsafe-number-parsing': w('no-unsafe-number-parsing', noUnsafeNumberParsing),
    'no-non-null-on-call-expression': w('no-non-null-on-call-expression', noNonNullOnCallExpression),
    'no-isnan-emulated': w('no-isnan-emulated', noIsNaNEmulated),
    'no-large-numeric-literals': w('no-large-numeric-literals', noLargeNumericLiterals),
    'no-function-expression-on-anonymous-object': w('no-function-expression-on-anonymous-object', noFunctionExpressionOnAnonymousObject),
    'no-iife-usage': w('no-iife-usage', noIifeUsage),
    'no-ts-module-declarations': w('no-ts-module-declarations', noTsModuleDeclarations),
    'no-function-reference-outside-module': w('no-function-reference-outside-module', noFunctionReferenceOutsideModule),
    'no-closure-variable-modification': w('no-closure-variable-modification', noClosureVariableModification),
    'no-closure-captures-variable-before-assignment': w('no-closure-captures-variable-before-assignment', noClosureCapturesVariableBeforeAssignment),
    'no-self-capturing-closure-property': w('no-self-capturing-closure-property', noSelfCapturingClosureProperty),
    'no-self-capturing-class-field-arrow': w('no-self-capturing-class-field-arrow', noSelfCapturingClassFieldArrow),
    'weakmap-converted-to-map': w('weakmap-converted-to-map', weakmapConvertedToMap),
    'require-sg-observer-cleanup': w('require-sg-observer-cleanup', requireSgObserverCleanup),
    'no-native-function-closure-or-variadic-invocation': w('no-native-function-closure-or-variadic-invocation', noNativeFunctionClosureOrVariadicInvocation),
    'no-export-aliasing': w('no-export-aliasing', noExportAliasing),
    'no-unary-on-illegal-type': w('no-unary-on-illegal-type', noUnaryOnIllegalType),
    'no-union-expression-in-non-statement': w('no-union-expression-in-non-statement', noUnionExpressionInNonStatement),
    'no-call-on-anonymous-function': w('no-call-on-anonymous-function', noCallOnAnonymousFunction),
    'no-import-extensions': w('no-import-extensions', noImportExtensions),
    'no-async-function-pointer-invalid-reference': w('no-async-function-pointer-invalid-reference', noAsyncFunctionPointerInvalidReference),
    'notification-handler-valid': notificationHandlerValid,
    'no-fresh-callback-in-unsubscribe': noFreshCallbackInUnsubscribe,
    'no-supplementary-declarative-view-lifecycle': noSupplementaryDeclarativeViewLifecycle,
    'view-registration-valid': viewRegistrationValid,
    'require-lifecycle-super': requireLifecycleSuper,
    'no-side-effects-in-get-views': noSideEffectsInGetViews,
    'subscription-cleanup': subscriptionCleanup,
    'focus-target-valid': focusTargetValid,
    'no-view-capture-in-fragment-callback': noViewCaptureInFragmentCallback,
    'no-duplicate-sibling-id': noDuplicateSiblingId,
    'batch-data-source-updates': batchDataSourceUpdates,
    'app-config-json-valid': appConfigJsonValid,
    'app-config-style-key-valid': appConfigStyleKeyValid,
    'app-config-get-valid': appConfigGetValid,
    'app-config-rows-cells-valid': appConfigRowsCellsValid,
    'no-unsupported-regex-flags': w('no-unsupported-regex-flags', noUnsupportedRegexFlags),
    'no-uint8array-declaration': w('no-uint8array-declaration', noUint8ArrayDeclaration),
    'no-this-in-non-arrow-closure': w('no-this-in-non-arrow-closure', noThisInNonArrowClosure),
    'no-conditional-compilation-else': w('no-conditional-compilation-else', noConditionalCompilationElse),
    'no-mixed-conditional-compilation': w('no-mixed-conditional-compilation', noMixedConditionalCompilation),
    'no-runtime-conditional-compilation': w('no-runtime-conditional-compilation', noRuntimeConditionalCompilation),
    'no-json-stringify-space': w('no-json-stringify-space', noJsonStringifySpace),
    'promise-static-polyfilled': w('promise-static-polyfilled', promiseStaticPolyfilled),
    'symbol-basic-support-roku': w('symbol-basic-support-roku', symbolBasicSupportRoku),
    'no-unsupported-promise-methods': w('no-unsupported-promise-methods', noUnsupportedPromiseMethods),

    // Tier 1: Pure AST rules (LOW performance impact)
    'no-infinity-usage': w('no-infinity-usage', noInfinityUsage),
    'no-too-many-if-else': w('no-too-many-if-else', noTooManyIfElse),
    'no-too-many-switch-cases': w('no-too-many-switch-cases', noTooManySwitchCases),
    'no-logical-expression-limit': w('no-logical-expression-limit', noLogicalExpressionLimit),
    'no-too-many-nots': w('no-too-many-nots', noTooManyNots),
    'no-unsupported-compound-assignment': w('no-unsupported-compound-assignment', noUnsupportedCompoundAssignment),
    'no-buffer-api': w('no-buffer-api', noBufferApi),
    'no-crypto-api': w('no-crypto-api', noCryptoApi),
    'no-json-stringify-replacer': w('no-json-stringify-replacer', noJsonStringifyReplacer),
    'no-unsupported-object-methods': w('no-unsupported-object-methods', noUnsupportedObjectMethods),
    'no-unsupported-math-methods': w('no-unsupported-math-methods', noUnsupportedMathMethods),
    'no-unsupported-number-static-methods': w('no-unsupported-number-static-methods', noUnsupportedNumberStaticMethods),
    'no-interface-computed-property': w('no-interface-computed-property', noInterfaceComputedProperty),
    'no-argument-binding': w('no-argument-binding', noArgumentBinding),
    'no-for-in-on-array': w('no-for-in-on-array', noForInOnArray),
    'no-for-in-over-scenegraph-node': w('no-for-in-over-scenegraph-node', noForInOverScenegraphNode),
    'no-for-in-unsupported-rhs': w('no-for-in-unsupported-rhs', noForInUnsupportedRhs),
    'no-unsupported-json-functions': w('no-unsupported-json-functions', noUnsupportedJsonFunctions),
    'no-find-node-method': w('no-find-node-method', noFindNodeMethod),
    'no-unsupported-destructuring-context': w('no-unsupported-destructuring-context', noUnsupportedDestructuringContext),
    'no-case-insensitive-module-collision': w(
      'no-case-insensitive-module-collision',
      noCaseInsensitiveModuleCollision
    ),
    'no-console-api': w('no-console-api', noConsoleApi),
    'no-is-prototype-of-arity': w('no-is-prototype-of-arity', noIsPrototypeOfArity),
    'no-unsupported-spread-context': w('no-unsupported-spread-context', noUnsupportedSpreadContext),
    'no-unsupported-delete-operator': w('no-unsupported-delete-operator', noUnsupportedDeleteOperator),
    'no-typeof-roku-global-functions': w('no-typeof-roku-global-functions', noTypeofRokuGlobalFunctions),
    'no-top-level-runtime-in-no-module': w('no-top-level-runtime-in-no-module', noTopLevelRuntimeInNoModule),
    'statement-void-expression-erased': w('statement-void-expression-erased', statementVoidExpressionErased),
    'no-satisfies-expression': w('no-satisfies-expression', noSatisfiesExpression),
    'no-array-method-in-hot-path': w('no-array-method-in-hot-path', noArrayMethodInHotPath),
    'no-repeated-field-reads-in-loop': w('no-repeated-field-reads-in-loop', noRepeatedFieldReadsInLoop),

    // Tier 2: Type-aware rules (MEDIUM performance impact)
    'no-for-of-on-non-array': w('no-for-of-on-non-array', noForOfOnNonArray),
    'no-basic-type-binary-comparison': w('no-basic-type-binary-comparison', noBasicTypeBinaryComparison),
    'no-ihs-identifiable-binary-comparison': w(
      'no-ihs-identifiable-binary-comparison',
      noIhsIdentifiableBinaryComparison
    ),
    'no-mixed-brs-node-binary-comparison': w(
      'no-mixed-brs-node-binary-comparison',
      noMixedBrsNodeBinaryComparison
    ),
    'no-function-typed-as-any': w('no-function-typed-as-any', noFunctionTypedAsAny),
    'no-suboptimal-array-access': w('no-suboptimal-array-access', noSuboptimalArrayAccess),
    'no-string-method-on-non-string': w('no-string-method-on-non-string', noStringMethodOnNonString),
    'no-number-method-on-non-number': w('no-number-method-on-non-number', noNumberMethodOnNonNumber),
    'no-static-member-access-with-this': w('no-static-member-access-with-this', noStaticMemberAccessWithThis),
    'no-typeof-brs-node-method': w('no-typeof-brs-node-method', noTypeofBrsNodeMethod),
    'no-comparison-brs-node-method': w('no-comparison-brs-node-method', noComparisonBrsNodeMethod),
    'no-sgnode-equality-unsafe': w('no-sgnode-equality-unsafe', noSgnodeEqualityUnsafe),
    'no-any-unknown-equality-unsafe': w('no-any-unknown-equality-unsafe', noAnyUnknownEqualityUnsafe),
    'no-unsafe-any-operation': w('no-unsafe-any-operation', noUnsafeAnyOperation),
    'no-sgn-node-mutation': w('no-sgn-node-mutation', noSgnNodeMutation),
    'no-recursion-in-logical-expression': w('no-recursion-in-logical-expression', noRecursionInLogicalExpression),
    'no-ternary-iife-slow-path': w('no-ternary-iife-slow-path', noTernaryIifeSlowPath),
    'no-nullish-coalescing-iife-slow-path': w('no-nullish-coalescing-iife-slow-path', noNullishCoalescingIifeSlowPath),
    // Legacy-toolchain compat guards (miscompiled only on hsc below the noted versions)
    'no-nullish-coalescing-bare-local-capture': w('no-nullish-coalescing-bare-local-capture', noNullishCoalescingBareLocalCapture),
    'no-ternary-bare-local-capture': w('no-ternary-bare-local-capture', noTernaryBareLocalCapture),
    'no-ctor-param-property-closure-capture': w('no-ctor-param-property-closure-capture', noCtorParamPropertyClosureCapture),
    'no-bare-optional-parameter-property': w('no-bare-optional-parameter-property', noBareOptionalParameterProperty),
    'no-unsigned-right-shift': w('no-unsigned-right-shift', noUnsignedRightShift),
    'bitwise-operator-polyfill': w('bitwise-operator-polyfill', bitwiseOperatorPolyfill),
    'logical-compound-assignment-lowered': w('logical-compound-assignment-lowered', logicalCompoundAssignmentLowered),
    'no-callfunc-too-many-arguments': w('no-callfunc-too-many-arguments', noCallfuncTooManyArguments),
    'no-member-assignment-on-callable-reference': w(
      'no-member-assignment-on-callable-reference',
      noMemberAssignmentOnCallableReference
    ),
    'no-unsupported-update-non-number': w('no-unsupported-update-non-number', noUnsupportedUpdateNonNumber),
    'no-ambiguous-array-method-call': w('no-ambiguous-array-method-call', noAmbiguousArrayMethodCall),
    'prefer-sort-by': w('prefer-sort-by', preferSortBy),

    // Tier 3: Cross-file / deep analysis rules (HIGH performance impact)
    'no-case-insensitive-class-collision': w('no-case-insensitive-class-collision', noCaseInsensitiveClassCollision),
    'no-duplicate-class-name': w('no-duplicate-class-name', noDuplicateClassName),
    'no-getter-setter-mismatch': w('no-getter-setter-mismatch', noGetterSetterMismatch),
    'arrow-assigned-to-method-signature-member': w(
      'arrow-assigned-to-method-signature-member',
      arrowAssignedToMethodSignatureMember
    ),
    'no-vague-state-field-usage': w('no-vague-state-field-usage', noVagueStateFieldUsage),
    'no-vague-computed-access': w('no-vague-computed-access', noVagueComputedAccess),
  },
  configs: {
    recommended: {
      rules: {
        // Original rules
        '@hosanna-eslint/no-async-manager-commands-import': 'error',
        '@hosanna-eslint/no-hosanna-generated-imports': 'error',
        '@hosanna-eslint/hosanna-import-prefix': 'error',
        '@hosanna-eslint/no-json-imports': 'error',
        '@hosanna-eslint/no-await-expression': 'error',
        '@hosanna-eslint/no-nested-functions': 'error',
        '@hosanna-eslint/no-inline-classes': 'error',
        '@hosanna-eslint/computed-property-in-object-literal': 'warn',
        '@hosanna-eslint/no-hot-path-allocation': 'error',
        '@hosanna-eslint/no-date-usage': 'error',
        '@hosanna-eslint/no-reserved-words': 'error',
        '@hosanna-eslint/no-unsupported-array-methods': 'error',
        '@hosanna-eslint/no-unsupported-string-methods': 'error',
        '@hosanna-eslint/no-epsilon-usage': 'warn',
        '@hosanna-eslint/no-nan-usage': 'error',
        '@hosanna-eslint/no-number-isnan': 'error',
        '@hosanna-eslint/no-unsafe-number-parsing': 'warn',
        '@hosanna-eslint/no-non-null-on-call-expression': 'error',
        '@hosanna-eslint/no-isnan-emulated': 'warn',
        '@hosanna-eslint/no-large-numeric-literals': 'warn',
        '@hosanna-eslint/no-function-expression-on-anonymous-object': 'error',
        '@hosanna-eslint/no-iife-usage': 'error',
        '@hosanna-eslint/no-ts-module-declarations': 'error',
        '@hosanna-eslint/no-function-reference-outside-module': 'error',
        '@hosanna-eslint/no-closure-variable-modification': 'error',
        '@hosanna-eslint/no-closure-captures-variable-before-assignment': 'error',
        '@hosanna-eslint/no-self-capturing-closure-property': 'error',
        '@hosanna-eslint/no-self-capturing-class-field-arrow': 'error',
        '@hosanna-eslint/weakmap-converted-to-map': 'warn',
        '@hosanna-eslint/require-sg-observer-cleanup': 'warn',
        '@hosanna-eslint/no-native-function-closure-or-variadic-invocation': 'warn',
        '@hosanna-eslint/no-export-aliasing': 'error',
        '@hosanna-eslint/no-unary-on-illegal-type': 'error',
        '@hosanna-eslint/no-union-expression-in-non-statement': 'error',
        '@hosanna-eslint/no-call-on-anonymous-function': 'error',
        '@hosanna-eslint/no-import-extensions': 'warn',
        '@hosanna-eslint/no-async-function-pointer-invalid-reference': 'error',
        '@hosanna-eslint/notification-handler-valid': 'error',
        '@hosanna-eslint/no-fresh-callback-in-unsubscribe': 'error',
        '@hosanna-eslint/no-supplementary-declarative-view-lifecycle': 'error',
        '@hosanna-eslint/view-registration-valid': 'error',
        '@hosanna-eslint/require-lifecycle-super': 'error',
        '@hosanna-eslint/no-side-effects-in-get-views': 'error',
        '@hosanna-eslint/subscription-cleanup': 'warn',
        '@hosanna-eslint/focus-target-valid': 'error',
        '@hosanna-eslint/no-view-capture-in-fragment-callback': 'error',
        '@hosanna-eslint/no-duplicate-sibling-id': 'error',
        '@hosanna-eslint/batch-data-source-updates': 'warn',
        '@hosanna-eslint/app-config-json-valid': 'error',
        '@hosanna-eslint/app-config-style-key-valid': 'error',
        '@hosanna-eslint/app-config-get-valid': 'error',
        '@hosanna-eslint/app-config-rows-cells-valid': 'error',
        '@hosanna-eslint/no-unsupported-regex-flags': 'warn',
        '@hosanna-eslint/no-uint8array-declaration': 'warn',
        '@hosanna-eslint/no-this-in-non-arrow-closure': 'error',
        '@hosanna-eslint/no-conditional-compilation-else': 'error',
        '@hosanna-eslint/no-mixed-conditional-compilation': 'error',
        '@hosanna-eslint/no-runtime-conditional-compilation': 'error',
        '@hosanna-eslint/no-json-stringify-space': 'warn',
        '@hosanna-eslint/promise-static-polyfilled': 'warn',
        '@hosanna-eslint/symbol-basic-support-roku': 'warn',
        '@hosanna-eslint/no-unsupported-promise-methods': 'error',

        // Tier 1: Pure AST rules (LOW performance impact)
        '@hosanna-eslint/no-infinity-usage': 'warn',
        '@hosanna-eslint/no-too-many-if-else': 'error',
        '@hosanna-eslint/no-too-many-switch-cases': 'error',
        '@hosanna-eslint/no-logical-expression-limit': 'error',
        '@hosanna-eslint/no-too-many-nots': 'error',
        '@hosanna-eslint/no-unsupported-compound-assignment': 'error',
        '@hosanna-eslint/no-buffer-api': 'error',
        '@hosanna-eslint/no-crypto-api': 'error',
        '@hosanna-eslint/no-json-stringify-replacer': 'error',
        '@hosanna-eslint/no-unsupported-object-methods': 'error',
        '@hosanna-eslint/no-unsupported-math-methods': 'error',
        '@hosanna-eslint/no-unsupported-number-static-methods': 'error',
        '@hosanna-eslint/no-interface-computed-property': 'error',
        '@hosanna-eslint/no-argument-binding': 'error',
        '@hosanna-eslint/no-for-in-on-array': 'warn',
        '@hosanna-eslint/no-for-in-over-scenegraph-node': 'warn',
        '@hosanna-eslint/no-for-in-unsupported-rhs': 'warn',
        '@hosanna-eslint/no-unsupported-json-functions': 'error',
        '@hosanna-eslint/no-find-node-method': 'warn',
        '@hosanna-eslint/no-unsupported-destructuring-context': 'error',
        '@hosanna-eslint/no-case-insensitive-module-collision': 'error',
        '@hosanna-eslint/no-console-api': 'warn',
        '@hosanna-eslint/no-is-prototype-of-arity': 'warn',
        '@hosanna-eslint/no-unsupported-spread-context': 'error',
        '@hosanna-eslint/no-unsupported-delete-operator': 'error',
        '@hosanna-eslint/no-typeof-roku-global-functions': 'error',
        '@hosanna-eslint/no-top-level-runtime-in-no-module': 'error',
        '@hosanna-eslint/statement-void-expression-erased': 'warn',
        '@hosanna-eslint/no-satisfies-expression': 'warn',
        '@hosanna-eslint/no-array-method-in-hot-path': 'warn',
        // perf suggestion for hot-path code; enable per-directory where loops are per-frame
        '@hosanna-eslint/no-repeated-field-reads-in-loop': 'off',

        // Tier 2: Type-aware rules (MEDIUM performance impact)
        '@hosanna-eslint/no-for-of-on-non-array': 'error',
        '@hosanna-eslint/no-basic-type-binary-comparison': 'warn',
        '@hosanna-eslint/no-ihs-identifiable-binary-comparison': 'warn',
        '@hosanna-eslint/no-mixed-brs-node-binary-comparison': 'error',
        '@hosanna-eslint/no-function-typed-as-any': 'error',
        '@hosanna-eslint/no-suboptimal-array-access': 'warn',
        '@hosanna-eslint/no-string-method-on-non-string': 'warn',
        '@hosanna-eslint/no-number-method-on-non-number': 'warn',
        '@hosanna-eslint/no-static-member-access-with-this': 'error',
        '@hosanna-eslint/no-typeof-brs-node-method': 'warn',
        '@hosanna-eslint/no-comparison-brs-node-method': 'warn',
        '@hosanna-eslint/no-sgnode-equality-unsafe': 'warn',
        '@hosanna-eslint/no-any-unknown-equality-unsafe': 'warn',
        '@hosanna-eslint/no-sgn-node-mutation': 'warn',
        '@hosanna-eslint/no-recursion-in-logical-expression': 'warn',
        '@hosanna-eslint/no-ternary-iife-slow-path': 'warn',
        '@hosanna-eslint/no-nullish-coalescing-iife-slow-path': 'warn',
        // Compat guards for codegen bugs fixed in hsc 1.29.0/1.32.0 — warn, not error,
        // because the flagged shapes are compiled correctly by current transpilers
        '@hosanna-eslint/no-nullish-coalescing-bare-local-capture': 'warn',
        '@hosanna-eslint/no-ternary-bare-local-capture': 'warn',
        '@hosanna-eslint/no-ctor-param-property-closure-capture': 'warn',
        '@hosanna-eslint/no-bare-optional-parameter-property': 'warn',
        '@hosanna-eslint/no-unsigned-right-shift': 'warn',
        '@hosanna-eslint/bitwise-operator-polyfill': 'warn',
        '@hosanna-eslint/logical-compound-assignment-lowered': 'warn',
        '@hosanna-eslint/no-callfunc-too-many-arguments': 'error',
        '@hosanna-eslint/no-member-assignment-on-callable-reference': 'error',
        '@hosanna-eslint/no-unsupported-update-non-number': 'error',
        '@hosanna-eslint/no-ambiguous-array-method-call': 'error',
        '@hosanna-eslint/prefer-sort-by': 'warn',

        // Tier 3: Cross-file / deep analysis rules (HIGH performance impact)
        '@hosanna-eslint/no-case-insensitive-class-collision': 'error',
        '@hosanna-eslint/no-duplicate-class-name': 'error',
        '@hosanna-eslint/no-getter-setter-mismatch': 'error',
        '@hosanna-eslint/arrow-assigned-to-method-signature-member': 'error',
        '@hosanna-eslint/no-vague-state-field-usage': 'warn',
        '@hosanna-eslint/no-vague-computed-access': 'warn',
      },
    },
    /** Merge with `recommended` for additional compiler diagnostics. */
    strict: {
      rules: {
        '@hosanna-eslint/no-date-usage': ['warn', { reportNewDateAsHs1099: true }],
        '@hosanna-eslint/no-unsafe-any-operation': 'error',
      },
    },
  },
  processors: {
    'ts': { preprocess },
    'tsx': { preprocess },
    'js': { preprocess },
    'jsx': { preprocess },
    'json': { preprocess: jsonPreprocess },
  },
};

// For CommonJS compatibility with ESLint
module.exports = plugin;
