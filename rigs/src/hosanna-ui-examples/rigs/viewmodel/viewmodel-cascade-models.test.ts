import { describe, expect, it } from 'vitest';
import { CascadeScreenViewModel, runViewModelCascadeChecks } from './viewmodel-cascade-models';

describe('ViewModel cascade models', () => {
  it('passes every cascade check without a view', () => {
    const failures = runViewModelCascadeChecks()
      .filter((check) => !check.passed)
      .map((check) => `${check.name}: ${check.detail}`);

    expect(failures).toEqual([]);
  });

  it('reports the self-check on the screen model', () => {
    const screen = new CascadeScreenViewModel();

    screen.runSelfCheck();

    expect(screen.failedCount).toBe(0);
    expect(screen.passedCount).toBe(screen.checkLines.length);
    expect(screen.passedCount).toBeGreaterThan(0);
  });
});
