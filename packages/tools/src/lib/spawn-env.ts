import path from 'path';

const SYSTEM_PATH_FALLBACKS = [
  '/opt/homebrew/bin',
  '/opt/homebrew/sbin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  '/usr/sbin',
  '/sbin',
];

function splitPath(value: string | undefined): string[] {
  return (value || '').split(path.delimiter).filter(Boolean);
}

export function withSystemPathFallback(env: NodeJS.ProcessEnv | undefined = process.env): NodeJS.ProcessEnv {
  const nextEnv: NodeJS.ProcessEnv = { ...(env || {}) };
  const pathKey = process.platform === 'win32' && nextEnv.Path && !nextEnv.PATH ? 'Path' : 'PATH';
  const currentPath = nextEnv[pathKey] || nextEnv.PATH || nextEnv.Path;
  const paths = splitPath(currentPath);

  for (const fallback of SYSTEM_PATH_FALLBACKS) {
    if (!paths.includes(fallback)) {
      paths.push(fallback);
    }
  }

  nextEnv[pathKey] = paths.join(path.delimiter);
  if (!nextEnv.PATH) {
    nextEnv.PATH = nextEnv[pathKey];
  }

  return nextEnv;
}
