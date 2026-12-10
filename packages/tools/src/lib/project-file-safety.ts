import fs from 'fs';
import path from 'path';

export const PROJECT_INSTALL_MUTABLE_FILES = [
  '.gitignore',
  'hosanna.json',
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
] as const;

/**
 * Hosanna rewrites these paths during install and repair. A normal write can
 * dereference a symlink and mutate a target outside the transaction snapshot,
 * so reject that topology before any project mutation starts.
 */
export function assertMutableProjectFilesAreNotSymlinks(
  projectRoot: string,
  relativePaths: readonly string[] = PROJECT_INSTALL_MUTABLE_FILES,
): void {
  const symlinkedPaths = relativePaths
    .map(relativePath => path.join(projectRoot, relativePath))
    .filter(filePath => fs.lstatSync(filePath, { throwIfNoEntry: false })?.isSymbolicLink());
  if (symlinkedPaths.length === 0) return;

  throw new Error(
    `Refusing to mutate symlinked project file(s): ${symlinkedPaths.join(', ')}. ` +
    'Hosanna cannot safely roll back writes to targets outside the project. ' +
    'Replace each symlink with a regular project file and retry.',
  );
}
