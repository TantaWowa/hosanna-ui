function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '/' && glob[i + 1] === '*' && glob[i + 2] === '*' && i + 3 === glob.length) {
      re += '(?:/.*)?';
      i += 2;
    } else if (ch === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i++;
      } else {
        re += '[^/]*';
      }
    } else if ('.+?^${}()|[]\\'.includes(ch)) {
      re += `\\${ch}`;
    } else {
      re += ch;
    }
  }
  return new RegExp(`^${re}$`);
}

export function matchFiles(files, includes, excludes, forceIncludes = []) {
  const includePatterns = includes.map(globToRegex);
  const excludePatterns = (excludes || []).map(globToRegex);
  const forcedPatterns = forceIncludes.map(globToRegex);
  return files.filter((file) => forcedPatterns.some((pattern) => pattern.test(file)) ||
    (includePatterns.some((pattern) => pattern.test(file)) &&
      !excludePatterns.some((pattern) => pattern.test(file))));
}

export function collectSourceArtifacts(manifest) {
  const source = manifest?.fullSource;
  if (!source?.artifact || !Array.isArray(source.include) || !Array.isArray(source.exclude)) {
    throw new Error('distribution/manifest.json must define one source SDK allowlist');
  }
  return new Map([[source.artifact, {
    include: source.include,
    exclude: source.exclude,
    forceInclude: source.forceInclude || [],
    supported: true,
  }]]);
}
