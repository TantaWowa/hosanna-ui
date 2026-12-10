import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import os from 'os';
import * as child_process from 'child_process';

vi.mock('child_process', async () => {
  const actual = await vi.importActual<typeof child_process>('child_process');
  return {
    ...actual,
    spawnSync: vi.fn(),
  };
});

vi.mock('./lib/env-info', async () => {
  const actual = await vi.importActual<typeof import('./lib/env-info')>('./lib/env-info');
  return {
    ...actual,
    collectEnvInfo: vi.fn(),
    formatEnvReportWithChecks: vi.fn(),
    fixAllEnvironmentIssues: vi.fn(),
    allEnvChecksPass: vi.fn(),
  };
});
const mockFixAllEnvironmentIssues = vi.fn();

describe('CLI env command', () => {
  const originalArgv = process.argv.slice();
  const originalCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-env-'));

  beforeEach(() => {
    vi.resetModules();
    process.env.VITEST = '1';
    // Project layout expected by env collector
    fs.mkdirSync(path.join(tmpDir, 'hosanna-ui'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'hosanna-ui', 'package.json'), JSON.stringify({ version: '9.9.9' }), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({ 'sdk-version': '0.24.4' }, null, 2), 'utf8');
    process.chdir(tmpDir);
    process.argv = ['node', 'hst', 'env', 'check'];
    vi.mocked(child_process.spawnSync).mockReturnValue({ status: 0, stdout: '0.33.7\n' } as unknown as ReturnType<typeof child_process.spawnSync>);
  });

  afterEach(() => {
    process.argv = originalArgv.slice();
    process.chdir(originalCwd);
    delete process.env.VITEST;
    vi.resetAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('prints environment info and does not exit in test mode', async () => {
    // Set up mocks for this test
    const { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass } = await import('./lib/env-info');
    vi.mocked(collectEnvInfo).mockReturnValue({
      hstVersion: '1.0.0',
      hscVersion: '0.33.7',
      hscSemver: '0.33.7',
      hosannaFrameworkVersion: '9.9.9',
      hosannaJson: { 'sdk-version': '0.24.4' },
      issues: [],
      hstInstallType: 'local',
      localHstVersion: '1.0.0',
      globalHstVersion: null
    } as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Environment checks: 5/5 passed\n\n✓ hosanna-ui version - 9.9.9\n✓ hst version - 1.0.0\n✓ hsc version - 0.33.7\n✓ hosanna.json present - present\n✓ sdk-version matches hosanna-ui\n\n✅ All environment checks passed!\n\n✅ You\'re using a locally installed hosanna-tools\n   This is the recommended approach for version consistency.\n\nAvailable versions:\n  Local:  1.0.0 (currently running)\n');
    vi.mocked(allEnvChecksPass).mockReturnValue(true);

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
    expect(printed).toContain('Environment checks: 5/5 passed');
    expect(printed).toContain('✅ All environment checks passed!');
    infoSpy.mockRestore();
  });

  it('runs doctor as a read-only environment check by default', async () => {
    const {
      allEnvChecksPass,
      collectEnvInfo,
      fixAllEnvironmentIssues,
      formatEnvReportWithChecks,
    } = await import('./lib/env-info');
    vi.mocked(collectEnvInfo).mockReturnValue({} as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Doctor dependency report');
    vi.mocked(allEnvChecksPass).mockReturnValue(false);
    process.argv = ['node', 'hst', 'doctor'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => expect(infoSpy).toHaveBeenCalledWith('Doctor dependency report'));

    expect(fixAllEnvironmentIssues).not.toHaveBeenCalled();
    expect(collectEnvInfo).toHaveBeenCalledTimes(1);
    infoSpy.mockRestore();
  });

  it('routes doctor --fix through the shared environment repair path', async () => {
    const {
      allEnvChecksPass,
      collectEnvInfo,
      fixAllEnvironmentIssues,
      formatEnvReportWithChecks,
    } = await import('./lib/env-info');
    vi.mocked(collectEnvInfo).mockReturnValue({} as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Doctor dependency report');
    vi.mocked(allEnvChecksPass).mockReturnValue(false);
    vi.mocked(fixAllEnvironmentIssues).mockResolvedValue({
      success: true,
      message: 'Doctor repaired dependencies',
      actionsTaken: [],
      remainingIssues: [],
    });
    process.argv = ['node', 'hst', 'doctor', '--fix'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => expect(fixAllEnvironmentIssues).toHaveBeenCalledWith(process.cwd()));

    expect(infoSpy.mock.calls.flat().join('\n')).toContain('Doctor repaired dependencies');
    infoSpy.mockRestore();
  });

  it('handles --fix flag and installs missing SDK version', async () => {
    // Set up a hosanna.json with SDK version requirement
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'sdk-version': '0.24.4'
    }, null, 2), 'utf8');

    // Set up mocks
    const { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass, fixAllEnvironmentIssues } = await import('./lib/env-info');
    mockFixAllEnvironmentIssues.mockResolvedValue({
      success: true,
      message: '🎉 All environment issues fixed successfully! 1 action(s) completed.',
      actionsTaken: [
        {
          type: 'sdk',
          description: 'Update hosanna-ui SDK to match hosanna.json sdk-version',
          expectedVersion: '0.24.4',
          currentVersion: '9.9.9'
        }
      ],
      remainingIssues: []
    });
    vi.mocked(fixAllEnvironmentIssues).mockImplementation(mockFixAllEnvironmentIssues);
    vi.mocked(collectEnvInfo).mockReturnValue({
      hstVersion: '1.1.0-next',
      hscVersion: '0.33.7',
      hscSemver: '0.33.7',
      hosannaFrameworkVersion: '9.9.9',
      hosannaJson: { 'sdk-version': '0.24.4' },
      issues: [],
      hstInstallType: 'global',
      localHstVersion: null,
      globalHstVersion: '1.1.0-next'
    } as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Mocked env report');
    vi.mocked(allEnvChecksPass).mockReturnValue(false);

    process.argv = ['node', 'hst', 'env', 'fix'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => {
      const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
      expect(printed).toContain('🎉 All environment issues fixed successfully! 1 action(s) completed.');
    });

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');

    expect(printed).toContain('Mocked env report');
    expect(printed).toContain('🎉 All environment issues fixed successfully! 1 action(s) completed.');

    expect(mockFixAllEnvironmentIssues).toHaveBeenCalledWith(process.cwd());
    // When fixes succeed with no remaining issues, should NOT re-check (collectEnvInfo should only be called once initially)
    expect(vi.mocked(collectEnvInfo)).toHaveBeenCalledTimes(1);

    infoSpy.mockRestore();
  });

  it('handles --fix flag when all versions already match', async () => {
    // Set up matching versions
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'sdk-version': '0.24.4'
    }, null, 2), 'utf8');

    // Set up mocks
    const { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass } = await import('./lib/env-info');
    vi.mocked(collectEnvInfo).mockReturnValue({
      hstVersion: '1.0.0',
      hscVersion: '0.33.7',
      hscSemver: '0.33.7',
      hosannaFrameworkVersion: '0.24.4',
      hosannaJson: { 'sdk-version': '0.24.4' },
      issues: [],
      hstInstallType: 'global',
      localHstVersion: null,
      globalHstVersion: '1.0.0'
    } as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Mocked env report');
    vi.mocked(allEnvChecksPass).mockReturnValue(true); // All checks pass

    process.argv = ['node', 'hst', 'env', 'fix'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => {
      const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
      expect(printed).toContain('✅ All environment checks passed - no fixes needed.');
    });

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');

    expect(printed).toContain('Mocked env report');
    expect(printed).toContain('✅ All environment checks passed - no fixes needed.');

    infoSpy.mockRestore();
  });

  it('handles --fix flag when SDK version mismatch exists', async () => {
    // hosanna.json with SDK version mismatch
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'sdk-version': '0.24.4'
    }, null, 2), 'utf8');

    // Set up mocks
    const { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass, fixAllEnvironmentIssues } = await import('./lib/env-info');
    mockFixAllEnvironmentIssues.mockResolvedValue({
      success: true,
      message: '🎉 All environment issues fixed successfully! 1 action(s) completed.',
      actionsTaken: [
        {
          type: 'sdk',
          description: 'Update hosanna-ui SDK to match hosanna.json sdk-version',
          expectedVersion: '0.24.4',
          currentVersion: '9.9.9'
        }
      ],
      remainingIssues: []
    });
    vi.mocked(fixAllEnvironmentIssues).mockImplementation(mockFixAllEnvironmentIssues);
    vi.mocked(collectEnvInfo).mockReturnValue({
      hstVersion: '1.0.0',
      hscVersion: '0.33.7',
      hscSemver: '0.33.7',
      hosannaFrameworkVersion: '9.9.9',
      hosannaJson: { 'sdk-version': '0.24.4' },
      issues: [],
      hstInstallType: 'global',
      localHstVersion: null,
      globalHstVersion: '1.0.0'
    } as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Mocked env report');
    vi.mocked(allEnvChecksPass).mockReturnValue(false);

    process.argv = ['node', 'hst', 'env', 'fix'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => {
      const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
      expect(printed).toContain('🎉 All environment issues fixed successfully! 1 action(s) completed.');
    });

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');

    expect(printed).toContain('Mocked env report');
    expect(printed).toContain('🎉 All environment issues fixed successfully! 1 action(s) completed.');

    expect(mockFixAllEnvironmentIssues).toHaveBeenCalledWith(process.cwd());
    // When fixes succeed with no remaining issues, should NOT re-check (collectEnvInfo should only be called once initially)
    expect(vi.mocked(collectEnvInfo)).toHaveBeenCalledTimes(1);

    infoSpy.mockRestore();
  });

  it('handles --fix flag failure gracefully', async () => {
    // Set up a hosanna.json with tools version requirement
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'sdk-version': '0.24.4'
    }, null, 2), 'utf8');

    // Set up mocks
    const { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass, fixAllEnvironmentIssues } = await import('./lib/env-info');
    mockFixAllEnvironmentIssues.mockResolvedValue({
      success: false,
      message: '⚠️  Some issues could not be fixed. 1 action(s) completed, 1 remaining.',
      actionsTaken: [
        {
          type: 'sdk',
          description: 'Update hosanna-ui SDK to match hosanna.json sdk-version',
          expectedVersion: '0.24.4',
          currentVersion: '9.9.9'
        }
      ],
      remainingIssues: ['Failed to install tools: Failed to install @tantawowa/hosanna-tools@1.2.0. npm exit code: 1']
    });
    vi.mocked(fixAllEnvironmentIssues).mockImplementation(mockFixAllEnvironmentIssues);
    vi.mocked(collectEnvInfo).mockReturnValue({
      hstVersion: '1.1.0-next',
      hscVersion: '0.33.7',
      hscSemver: '0.33.7',
      hosannaFrameworkVersion: '9.9.9',
      hosannaJson: { 'sdk-version': '0.24.4' },
      issues: [],
      hstInstallType: 'global',
      localHstVersion: null,
      globalHstVersion: '1.1.0-next'
    } as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Mocked env report');
    vi.mocked(allEnvChecksPass).mockReturnValue(false);

    process.argv = ['node', 'hst', 'env', 'fix'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => {
      const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
      expect(printed).toContain('⚠️  Some issues could not be fixed. 1 action(s) completed, 1 remaining.');
    });

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');

    expect(printed).toContain('Mocked env report');
    expect(printed).toContain('⚠️  Some issues could not be fixed. 1 action(s) completed, 1 remaining.');
    expect(printed).toContain('❌ Remaining issues:');
    expect(printed).toContain('Failed to install tools: Failed to install @tantawowa/hosanna-tools@1.2.0. npm exit code: 1');

    expect(mockFixAllEnvironmentIssues).toHaveBeenCalledWith(process.cwd());
    // When fixes fail or have remaining issues, should re-check (collectEnvInfo should be called twice: initial + re-check)
    expect(vi.mocked(collectEnvInfo)).toHaveBeenCalledTimes(2);

    infoSpy.mockRestore();
  });

  it('handles --fix flag when fixes succeed but have remaining issues (re-checks)', async () => {
    // Set up a hosanna.json with SDK version requirement
    fs.writeFileSync(path.join(tmpDir, 'hosanna.json'), JSON.stringify({
      'sdk-version': '0.24.4'
    }, null, 2), 'utf8');

    // Set up mocks
    const { collectEnvInfo, formatEnvReportWithChecks, allEnvChecksPass, fixAllEnvironmentIssues } = await import('./lib/env-info');
    mockFixAllEnvironmentIssues.mockResolvedValue({
      success: true,
      message: '⚠️  Some issues fixed but some remain. 1 action(s) completed, 1 remaining.',
      actionsTaken: [
        {
          type: 'sdk',
          description: 'Update hosanna-ui SDK to match hosanna.json sdk-version',
          expectedVersion: '0.24.4',
          currentVersion: '9.9.9'
        }
      ],
      remainingIssues: ['Some remaining issue']
    });
    vi.mocked(fixAllEnvironmentIssues).mockImplementation(mockFixAllEnvironmentIssues);
    // First call (initial check) - has issues
    // Second call (re-check) - still has issues
    vi.mocked(collectEnvInfo)
      .mockReturnValueOnce({
        hstVersion: '1.0.0',
        hscVersion: '0.33.7',
        hscSemver: '0.33.7',
        hosannaFrameworkVersion: '9.9.9',
        hosannaJson: { 'sdk-version': '0.24.4' },
        issues: [],
        hstInstallType: 'global',
        localHstVersion: null,
        globalHstVersion: '1.0.0'
      } as any)
      .mockReturnValueOnce({
        hstVersion: '1.0.0',
        hscVersion: '0.33.7',
        hscSemver: '0.33.7',
        hosannaFrameworkVersion: '0.24.4',
        hosannaJson: { 'sdk-version': '0.24.4' },
        issues: [],
        hstInstallType: 'global',
        localHstVersion: null,
        globalHstVersion: '1.0.0'
      } as any);
    vi.mocked(formatEnvReportWithChecks).mockReturnValue('Mocked env report');
    vi.mocked(allEnvChecksPass)
      .mockReturnValueOnce(false) // Initial check fails
      .mockReturnValueOnce(true);  // Re-check passes

    process.argv = ['node', 'hst', 'env', 'fix'];

    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => { /* silence */ });
    await import('./cli');
    await vi.waitFor(() => {
      const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');
      expect(printed).toContain('⚠️  Some issues fixed but some remain. 1 action(s) completed, 1 remaining.');
    });

    const printed = infoSpy.mock.calls.map(args => args.join(' ')).join('\n');

    expect(printed).toContain('Mocked env report');
    expect(printed).toContain('⚠️  Some issues fixed but some remain. 1 action(s) completed, 1 remaining.');
    expect(printed).toContain('❌ Remaining issues:');
    expect(printed).toContain('Some remaining issue');

    expect(mockFixAllEnvironmentIssues).toHaveBeenCalledWith(process.cwd());
    // When fixes succeed but have remaining issues, should re-check (collectEnvInfo should be called twice: initial + re-check)
    expect(vi.mocked(collectEnvInfo)).toHaveBeenCalledTimes(2);
    // allEnvChecksPass should be called twice: initial check + re-check
    expect(vi.mocked(allEnvChecksPass)).toHaveBeenCalledTimes(2);

    infoSpy.mockRestore();
  });

});
