export type FrameworkScriptMigration = {
  scripts: Record<string, unknown>;
  changed: string[];
};

const GENERATE = 'hst generate --rootFolder ./src';
const CLEAN = 'hst clean --rootFolder ./src';
const KNOWN_SCRIPTS = new Map([
  ['hst install', 'hst sdk:install'],
  ['hst update', 'npm update @tantawowa/hosanna-ui && hst sdk:install'],
  ['hst framework:update', 'npm update @tantawowa/hosanna-ui && hst sdk:install'],
  [GENERATE, 'hst generate:all --rootFolder ./src'],
  [`${GENERATE} --watch`, 'hst generate:all --rootFolder ./src --watch'],
  [CLEAN, 'hst generate:clean --rootFolder ./src'],
  [`cd hosanna-ui && ${GENERATE} && cd .. && ${GENERATE}`, 'hst generate:all --rootFolder ./src'],
  [`cd hosanna-ui && ${GENERATE} && cd .. && ${GENERATE} --watch`, 'hst generate:all --rootFolder ./src --watch'],
  [`cd hosanna-ui && ${CLEAN} && cd .. && ${CLEAN}`, 'hst generate:clean --rootFolder ./src'],
]);

/** Rewrite only known legacy commands; unknown shell programs need app review. */
export function planFrameworkScriptMigration(value: unknown): FrameworkScriptMigration {
  if (value === undefined) return { scripts: {}, changed: [] };
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('package.json scripts must be an object.');
  const scripts = { ...value } as Record<string, unknown>;
  const changed: string[] = [];
  const unsupported: string[] = [];
  for (const [name, value] of Object.entries(scripts)) {
    if (typeof value !== 'string') throw new Error(`package.json script ${name} must be a string.`);
    const normalized = value.trim().replace(/\s+/g, ' ').replace(/\bnpx hst\b/g, 'hst')
      .replace(/\bnode (?:\.\/)?node_modules\/@tantawowa\/hosanna-tools\/dist\/cli\.js\b/g, 'hst');
    const removedCommand = /\bhst\s+(?:(?:install|update|generate|clean)(?=\s|$|[;&|])|framework:(?:update|sync|doctor)\b|config\s+source\b)/.test(normalized);
    const writesSdk = /hosanna-ui/.test(normalized) && /(?:\bhst\s+(?:generate(?::all|:clean|:structs)?|clean)\b|\bnpm(?:\s+--prefix\s+\S+)?\s+run\s+(?:generate|clean)\b)/.test(normalized);
    const removedSourceOption = /\bhst\s+config\s+set\b.*--(?:git-url|sdk-version|branch)\b/.test(normalized) || /\bhst\s+sdk:install\b.*--force\b/.test(normalized);
    if (!removedCommand && !writesSdk && !removedSourceOption) continue;
    const prefix = normalized.startsWith('npm run generate:build-info && ') ? 'npm run generate:build-info && ' : '';
    const command = normalized.slice(prefix.length)
      .replace(/\bhst generate:all\b/g, 'hst generate')
      .replace(/\bhst generate:clean\b/g, 'hst clean');
    const replacement = KNOWN_SCRIPTS.get(command);
    if (replacement) {
      if (`${prefix}${replacement}` !== value) {
        scripts[name] = `${prefix}${replacement}`;
        changed.push(name);
      }
      continue;
    }
    unsupported.push(name);
  }
  if (unsupported.length > 0) {
    throw new Error(`Update package.json scripts before SDK migration: ${unsupported.join(', ')}. Replace framework installation/update with npm plus hst sdk:install, generate only from the app src into app src-generated, and remove obsolete source-selection commands. No files were changed.`);
  }
  return { scripts, changed };
}
