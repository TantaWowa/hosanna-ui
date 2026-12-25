import { describe, it, expect } from 'vitest';
import { ESLINT_RULE_TO_HS_CODES, ESLINT_RULE_TO_HS_CODES_LOWER, toEslintToHsMapping } from './eslint-rule-to-hs-codes';

describe('eslint-rule-to-hs-codes', () => {
  it.each([
    ['notification-handler-valid', 'HS-1078'],
    ['no-runtime-conditional-compilation', 'HS-1142'],
    ['no-unsafe-any-operation', 'HS-1163'],
    ['no-epsilon-usage', 'HS-1065'],
  ] as const)('maps %s to %s in compiler and suppression exports', (rule, code) => {
    expect(ESLINT_RULE_TO_HS_CODES[rule]).toEqual([code]);
    expect(ESLINT_RULE_TO_HS_CODES_LOWER[rule]).toEqual([code.toLowerCase()]);
    expect(toEslintToHsMapping()[rule]).toBe(code);
  });

  it('lowercase map matches uppercase', () => {
    for (const [rule, codes] of Object.entries(ESLINT_RULE_TO_HS_CODES)) {
      const lower = ESLINT_RULE_TO_HS_CODES_LOWER[rule];
      expect(lower).toBeDefined();
      expect([...lower!]).toEqual([...codes].map((c) => c.toLowerCase()));
    }
  });

  it('toEslintToHsMapping preserves single vs array', () => {
    const m = toEslintToHsMapping();
    expect(m['no-await-expression']).toEqual(['HS-1032', 'HS-1150', 'HS-1151', 'HS-1152', 'HS-1154', 'HS-1155', 'HS-1156']);
    expect(Array.isArray(m['no-unsupported-string-methods'])).toBe(true);
    expect(m['no-unsupported-string-methods']).toEqual(['HS-1048', 'HS-1109']);
    expect(m['no-unsupported-object-methods']).toEqual(['HS-1050', 'HS-1051']);
  });

  it('maps conditional compilation rule to HS-1091', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-conditional-compilation-else']).toEqual(['HS-1091']);
  });

  it('maps mixed conditional rule to HS-1011 and delete rule to HS-1016 and HS-1001', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-mixed-conditional-compilation']).toEqual(['HS-1011']);
    expect(ESLINT_RULE_TO_HS_CODES['no-unsupported-delete-operator']).toEqual(['HS-1016', 'HS-1001']);
  });

  it('maps mixed BRS node binary comparison rule to HS-1019', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-mixed-brs-node-binary-comparison']).toEqual(['HS-1019']);
  });

  it('maps IHsIdentifiable binary comparison rule to HS-1054 and HS-1058', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-ihs-identifiable-binary-comparison']).toEqual([
      'HS-1054',
      'HS-1058',
    ]);
  });

  it('maps basic-type binary comparison rule to HS-1019, IHsIdentifiable emit codes, and HS-1118 for eslint/transpiler parity', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-basic-type-binary-comparison']).toEqual([
      'HS-1019',
      'HS-1054',
      'HS-1058',
      'HS-1118',
    ]);
  });

  it('maps no-unsigned-right-shift to HS-1119', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-unsigned-right-shift']).toEqual(['HS-1119']);
  });

  it('maps no-callfunc-too-many-arguments to HS-1120', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-callfunc-too-many-arguments']).toEqual(['HS-1120']);
  });

  it('maps no-member-assignment-on-callable-reference to HS-1121', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-member-assignment-on-callable-reference']).toEqual(['HS-1121']);
  });

  it('maps no-for-in-over-scenegraph-node to HS-1122 and no-for-in-unsupported-rhs to HS-1123', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-for-in-over-scenegraph-node']).toEqual(['HS-1122']);
    expect(ESLINT_RULE_TO_HS_CODES['no-for-in-unsupported-rhs']).toEqual(['HS-1123']);
  });

  it('maps no-satisfies-expression to HS-1132', () => {
    expect(ESLINT_RULE_TO_HS_CODES['no-satisfies-expression']).toEqual(['HS-1132']);
    expect(ESLINT_RULE_TO_HS_CODES['weakmap-converted-to-map']).toEqual(['HS-1128']);
  });
});
