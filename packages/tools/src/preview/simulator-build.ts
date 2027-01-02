import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify, stripVTControlCharacters } from 'node:util';
import { executeRunPlan } from '../run/executor';
import { createRunPlan } from '../run/planner';
import { resolveCompilerProject } from '../updater/compiler-project';
import type { PreviewResponse } from './http';
import { checkedPath } from './input';
import { isolatedConfig } from './simulator-config';
import { previewFiles } from './server';

async function build(cwd: string, folder: string, project: string): Promise<PreviewResponse> {
  const compiler = resolveCompilerProject(cwd);
  if (compiler.error || compiler.source !== 'npm' || compiler.developerOverride ||
      !compiler.packageVersion || compiler.packageVersion !== compiler.requiredVersion ||
      checkedPath(cwd, compiler.executablePath) !== join('node_modules', '@tantawowa', 'hsc', 'bin', 'hsc.cjs'))
    throw Error('Install the project’s pinned @tantawowa/hsc npm dependency and retry.');
  const hscProject = join(folder, 'hsconfig-roku.json');
  const plan = createRunPlan({
    cwd,
    flags: { platform: 'roku', env: 'dev', target: 'device', buildOnly: true, hscProject, outputRoot: join(folder, 'build') },
  });
  const { compilerOutDir, sourceRoot } = plan.resolved.isolation;
  writeFileSync(join(cwd, hscProject), JSON.stringify(isolatedConfig(cwd, project, compilerOutDir)));
  // HST already runs generation and its watcher for this application.
  // Never install packages or run app-supplied scripts from the browser.
  await executeRunPlan(plan, {
    async runCommand(command, args, options) {
      if (command === 'hst' && args[0] === 'compiler:install') return;
      if (resolve(cwd, command) !== compiler.executablePath) throw Error('Unexpected preview build action.');
      try {
        await promisify(execFile)(process.execPath, [compiler.executablePath, ...args], { ...options, maxBuffer: 8 * 1024 * 1024 });
      } catch (error) {
        const { stdout, stderr } = error as { stdout?: string; stderr?: string };
        const lines = stripVTControlCharacters([stdout, stderr].join('\n')).split(/\r?\n/);
        const detail = lines.find(line => /\berror (?:HS-|TS)|ENOENT|Cannot load/i.test(line));
        throw Error(detail || 'HSC could not compile this project. Check the installed compiler and Roku configuration.');
      }
    },
  });
  const { routes, scopes, channel, previewId } = await previewFiles(
    join(cwd, sourceRoot, 'manifest'), undefined, false, {}, 'fast', true
  );
  return { routes, scopes, previewId, channel: { sha256: channel.sha256 } };
}

// Run both compilers off the Vite event loop. The parent retains just the
// portable snapshot, with no compiler caches or workspace file handles.
if (require.main === module && process.send) {
  const cwd = process.cwd();
  build(cwd, process.argv[2], process.argv[3]).then(
    output => process.send({ output }),
    (error: Error) => process.send({ error: error.message.replaceAll(cwd + '/', '').slice(0, 500) })
  );
}
