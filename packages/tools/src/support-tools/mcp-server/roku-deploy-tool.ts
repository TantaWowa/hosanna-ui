/**
 * Non-interactive Roku build & deploy for MCP tool use.
 *
 * Wraps the existing `performDeploy` / `formatDeployError` from run-roku.ts
 * but returns structured results instead of writing to stdout or entering
 * interactive readline mode.
 */

import { execFile } from 'node:child_process';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { performDeploy, formatDeployError } from '../run-roku.js';

export interface RokuBuildResult {
  success: boolean;
  output: string;
  durationMs: number;
  error?: string;
}

export interface RokuDeployResult {
  success: boolean;
  output: string;
  durationMs: number;
  error?: string;
  /** The source root that was deployed. */
  sourceRoot?: string;
}

/**
 * Run `npm run roku:build` in the given project directory.
 * Returns structured result with captured stdout/stderr.
 */
export function rokuBuild(projectPath: string): Promise<RokuBuildResult> {
  return new Promise((resolve) => {
    if (!fs.existsSync(path.join(projectPath, 'package.json'))) {
      resolve({
        success: false,
        output: '',
        durationMs: 0,
        error: `No package.json found at ${projectPath}. Is this the hosanna-ui project root?`,
      });
      return;
    }

    const start = Date.now();

    execFile('npm', ['run', 'roku:build'], { cwd: projectPath, maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      const durationMs = Date.now() - start;
      const output = [stdout, stderr].filter(Boolean).join('\n');

      if (err) {
        // Extract the last few lines of output as the error summary —
        // compiler/transpiler errors appear in stderr/stdout, not err.message.
        const lines = output.trim().split('\n');
        const tailLines = lines.slice(-20).join('\n');
        resolve({
          success: false,
          output,
          durationMs,
          error: tailLines || `Build failed (exit code ${err.code ?? 'unknown'}): ${err.message}`,
        });
        return;
      }

      resolve({
        success: true,
        output,
        durationMs,
      });
    });
  });
}

/**
 * Deploy a built Roku app to a device.
 * Uses the existing `performDeploy` from run-roku.ts.
 */
export async function rokuDeploy(opts: {
  ip: string;
  password: string;
  projectPath: string;
  sourceRoot?: string;
}): Promise<RokuDeployResult> {
  const sourceRoot = opts.sourceRoot ?? 'platforms/roku/src';
  const fullSourceRoot = path.resolve(opts.projectPath, sourceRoot);

  if (!fs.existsSync(fullSourceRoot)) {
    return {
      success: false,
      output: '',
      durationMs: 0,
      error: `Source root not found: ${fullSourceRoot}. Did you run the build first?`,
      sourceRoot,
    };
  }

  const start = Date.now();

  // Redirect console.info/log to stderr during deploy — performDeploy uses
  // console.info for progress which would corrupt MCP stdio transport on stdout.
  const origInfo = console.info;
  const origLog = console.log;
  console.info = (...args: unknown[]) => console.error('[deploy]', ...args);
  console.log = (...args: unknown[]) => console.error('[deploy]', ...args);

  try {
    await performDeploy({
      ip: opts.ip,
      installerPassword: opts.password,
      cwd: opts.projectPath,
      opts: {
        sourceRoot,
        files: ['*', '*.*', '**/*.*'],
      },
    });

    return {
      success: true,
      output: `Deployed ${fullSourceRoot} to ${opts.ip}`,
      durationMs: Date.now() - start,
      sourceRoot,
    };
  } catch (err) {
    return {
      success: false,
      output: '',
      durationMs: Date.now() - start,
      error: formatDeployError(err),
      sourceRoot,
    };
  } finally {
    console.info = origInfo;
    console.log = origLog;
  }
}
