import type {
  HosannaControlLocator,
  HosannaControlState,
  HosannaTestClient,
} from '@tantawowa/hosanna-tools/testing';

export function semanticValue(state: HosannaControlState, key: string): unknown {
  return state.state?.[key] ?? state[key];
}

export function semanticText(state: HosannaControlState): string | undefined {
  const value = semanticValue(state, 'text');
  return typeof value === 'string' ? value : undefined;
}

export async function waitForText(
  hs: HosannaTestClient,
  locator: HosannaControlLocator,
  expected: string | RegExp,
): Promise<HosannaControlState> {
  return hs.wait.forData(
    () => locator.state(),
    state => {
      const text = semanticText(state);
      if (typeof text !== 'string') return false;
      if (typeof expected === 'string') return text === expected;
      expected.lastIndex = 0;
      return expected.test(text);
    },
    { description: `${JSON.stringify(locator.query)} text to match ${String(expected)}` },
  );
}

export function expectPositiveBounds(state: HosannaControlState): void {
  for (const key of ['width', 'height'] as const) {
    const value = state[key];
    if (typeof value !== 'number' || value <= 0) {
      throw new Error(`Expected ${state.id ?? state._hid ?? '<control>'} ${key} to be positive; received ${String(value)}.`);
    }
  }
  for (const key of ['x', 'y'] as const) {
    if (typeof state[key] !== 'number') {
      throw new Error(`Expected ${state.id ?? state._hid ?? '<control>'} ${key} to be numeric.`);
    }
  }
}

export function flattenHierarchy(roots: HosannaControlState[]): HosannaControlState[] {
  const result: HosannaControlState[] = [];
  const visit = (node: HosannaControlState): void => {
    result.push(node);
    for (const child of node.children ?? []) visit(child);
  };
  roots.forEach(visit);
  return result;
}
