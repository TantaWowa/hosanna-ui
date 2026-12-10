import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('CLI command surface', () => {
  const cliSource = fs.readFileSync(path.resolve(__dirname, 'cli.ts'), 'utf8');

  it('registers the canonical command taxonomy', () => {
    for (const command of [
      'compiler:install [compilerVersion]',
      'compiler:status',
      'compiler:list',
      'config [action]',
      'doctor',
      'env <action>',
      'build-config:resolve',
      'build-config:restore-secrets',
      'generate:all',
      'game:prep-level <input>',
      'sdk:install',
      'sdk:migrate',
      'template:create [directory]',
      'dev:start',
      'debugger:start',
      'mcp:start',
      'mcp:stop',
      'capture [platformArg]',
      'ci:project-actions',
      'build [platform] [env] [target] [deviceSelector]',
      'run [platform] [env] [target] [deviceSelector]',
      'target:list [platform]',
      'roku:run',
      'roku:command <command>',
      'roku:package',
      'device:run',
    ]) {
      expect(cliSource).toContain(`'${command}'`);
    }
  });

  it('routes doctor and env through the same check/fix handler', () => {
    expect(cliSource).toContain("async function runEnvironmentCommand(action: 'check' | 'fix'");
    expect(cliSource).toContain("await runEnvironmentCommand(args.action as 'check' | 'fix'");
    expect(cliSource).toContain("await runEnvironmentCommand(args.fix ? 'fix' : 'check'");
    expect(cliSource).toContain(".option('fix'");
  });

  it('registers hst run dry-run planning flags', () => {
    for (const snippet of [
      "'dry-run'",
      "choices: ['text', 'json'] as const",
      "'app'",
      "'hsconfig'",
      "'hsc-project'",
      "'app-config'",
      "'build-only'",
      "'profile'",
      "'allow-profile-in-prod'",
      "'last'",
    ]) {
      expect(cliSource).toContain(snippet);
    }
  });

  it('registers hst build as a first-class build-only planner command', () => {
    expect(cliSource).toContain("'build [platform] [env] [target] [deviceSelector]'");
    expect(cliSource).toContain('createBuildPlan');
    expect(cliSource).toContain('`hst ${command} plan:');
    expect(cliSource).toContain('formatRunPlanText(plan, Boolean(args.explain), command)');
    expect(cliSource).toContain(".option('output-root'");
    expect(cliSource).toContain("outputRoot: rawHasFlag('output-root')");
  });

  it('prints resolved hsconfig values in explain output', () => {
    expect(cliSource).toContain("key === 'hsconfig'");
    expect(cliSource).toContain("key === 'hscProject'");
    expect(cliSource).toContain('plan.resolved.hsconfig');
  });

  it('accepts target:list positional platform and format output', () => {
    expect(cliSource).toContain("'target:list [platform]'");
    expect(cliSource).toContain(".positional('platform'");
    expect(cliSource).toContain("'format'");
    expect(cliSource).toContain("const RUN_PLATFORM_CHOICES = ['browser', 'web', 'roku']");
    expect(cliSource).toContain("choices: ['tv']");
  });

  it('does not register removed or deprecated commands', () => {
    for (const command of [
      'config [action] [mode]',
      'framework:update',
      'framework:sync',
      'framework:doctor',
      'env:cloud-agent-setup',
      'publish-roku',
      'ci:configure-hosanna-url [gitUrl]',
      'install:compiler [compilerVersion]',
      'install',
      'install:template',
      'build-config resolve',
      'generate',
      'game prep-level <input>',
      'run:dev',
      'run:debugger',
      'run:mcp',
      'stop:mcp',
      'run:stop',
    ]) {
      expect(cliSource).not.toMatch(new RegExp(`\\.command\\(\\s*'${command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`));
    }
  });
});
