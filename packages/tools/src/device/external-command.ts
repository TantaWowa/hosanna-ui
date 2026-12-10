import { execFile } from 'child_process';
import path from 'path';

export interface ExternalCommandOptions {
  cwd: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
}

export interface ExternalCommandResult {
  stdout: string;
  stderr: string;
}

export type ExternalCommandRunner = (
  command: string,
  args: string[],
  options: ExternalCommandOptions,
) => Promise<ExternalCommandResult>;

export function runExternalCommand(
  command: string,
  args: string[],
  options: ExternalCommandOptions,
): Promise<ExternalCommandResult> {
  return new Promise((resolve, reject) => {
    execFile(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (error) {
        const detail = redactExternalOutput(lastUsefulLine(stderr) || lastUsefulLine(stdout) || error.message);
        const wrapped = new Error(`${command} failed: ${detail}`) as Error & { code?: string };
        wrapped.code = (error as NodeJS.ErrnoException).code;
        reject(wrapped);
        return;
      }
      resolve({ stdout: stdout ?? '', stderr: stderr ?? '' });
    });
  });
}

export function redactExternalOutput(value: string): string {
  const credentialName = '(?:password|passphrase|token|secret|private[-_ ]?key)';
  const quotedOrBareValue = '(?:"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\'|[^\\s,;&]+)';
  return value
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^@\s/]+@/gi, '$1<redacted>@')
    .replace(new RegExp(`(["']?${credentialName}["']?\\s*[:=]\\s*)${quotedOrBareValue}`, 'gi'), '$1<redacted>')
    .replace(new RegExp(`(--${credentialName}\\s+)${quotedOrBareValue}`, 'gi'), '$1<redacted>')
    .replace(new RegExp(`(\\bBearer\\s+)${quotedOrBareValue}`, 'gi'), '$1<redacted>')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '<redacted>');
}

export function requirePackageFile(cwd: string, packagePath: string | undefined, extension: string): string {
  if (!packagePath?.trim()) {
    throw new Error(`A ${extension} app package is required. Run hst build first or pass --app-package.`);
  }
  const resolved = packagePath.startsWith('/')
    ? packagePath
    : path.resolve(cwd, packagePath);
  if (!resolved.toLowerCase().endsWith(extension)) {
    throw new Error(`Expected a ${extension} app package, got: ${packagePath}`);
  }
  return resolved;
}

function lastUsefulLine(value: string): string {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).at(-1) ?? '';
}
