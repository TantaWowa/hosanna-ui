import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { spawnSync } from 'child_process';
import { isUtf8 } from 'buffer';
import { withSystemPathFallback } from '../lib/spawn-env';
import { assertMutableProjectFilesAreNotSymlinks } from '../lib/project-file-safety';
import { syncProjectSymlinks, formatSyncSummary } from './symlink-manager';
import { getCombinedRegistryFolders } from './symlink-registry';
import { rollbackActiveProjectInstallTransactions } from './project-install-transaction';

export { installSdk, migrateSdk, resolveInstalledFramework, type InstallSdkOptions, type MigrateSdkOptions, type InstalledFramework } from './npm-framework';

/** Preserve the app's source paths for the installed npm framework. */
export function ensureHosannaSymlinks(repoDir: string, projectRoot: string = process.cwd()): void {
  const result = syncProjectSymlinks(projectRoot, repoDir, { replaceNonSymlinks: false });
  if (result.blockedNonSymlinks.length > 0) {
    throw new Error(`Framework source paths contain app-owned files: ${result.blockedNonSymlinks.join(', ')}. Move them before installing the SDK.`);
  }
  console.info(formatSyncSummary(result));
}

export function prepareGitIgnore(projectRoot: string = process.cwd()) {
  assertMutableProjectFilesAreNotSymlinks(projectRoot, ['.gitignore']);
  const gitIgnorePath = path.join(projectRoot, '.gitignore');
  const requiredEntries = [
    // Match both a real embedded/downloaded directory and the shared-mode
    // symlink. A trailing slash alone does not match a symlink in Git.
    '/hosanna-ui',
    '/hosanna-ui.before-npm',
    // Union of all registry folders (built-in + any hosanna.json override) so
    // switching framework versions never leaves un-ignored paths
    ...getCombinedRegistryFolders(projectRoot),
    '# hosanna sources',
    'source_*.brs',
    'source_*.brs.map',
    'hs_bridge*.brs',
    'hs_bridge*.brs.map',
    'platforms/roku/src/assets',
    'platforms/roku/.vscode/launch.json',
    'platforms/roku/src/components',
    'coverage',
    'hosanna_ui'
  ];

  let gitIgnoreContent = '';
  if (fs.existsSync(gitIgnorePath)) {
    gitIgnoreContent = fs.readFileSync(gitIgnorePath, 'utf8');
  }

  const gitIgnoreLines = new Set(gitIgnoreContent.split(/\r?\n/).map(line => line.trim()));
  const missingEntries = requiredEntries.filter(entry => !gitIgnoreLines.has(entry));

  if (missingEntries.length > 0) {
    console.info('Updating .gitignore with required entries...');
    const separator = gitIgnoreContent.length > 0 && !gitIgnoreContent.endsWith('\n') ? '\n' : '';
    fs.writeFileSync(gitIgnorePath, `${gitIgnoreContent}${separator}${missingEntries.join('\n')}\n`, 'utf8');
    console.info('.gitignore updated successfully.');
  } else {
    console.info('.gitignore already contains all required entries.');
  }
}


function promptUser(question: string, defaultValue = ''): Promise<string> {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => prompt.question(`${question} [${defaultValue}]: `, answer => {
    prompt.close();
    resolve(answer.trim() || defaultValue);
  }));
}

function runCommand(command: string, args: string[], options: { cwd?: string } = {}): void {
  const result = spawnSync(command, args, { ...options, stdio: 'inherit', env: withSystemPathFallback(process.env) });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with status ${result.status}.`);
}

const interruptKey = Symbol.for('@tantawowa/hosanna-tools.sdk-install-sigint-handler');
const globals = globalThis as unknown as Record<symbol, boolean>;
if (!globals[interruptKey]) {
  process.on('SIGINT', () => {
    for (const error of rollbackActiveProjectInstallTransactions()) console.error(error.message);
    process.exit(130);
  });
  globals[interruptKey] = true;
}

export interface CreateTemplateAppOptions {
  directory?: string;
  template?: 'app' | 'app-mvvm' | 'game' | 'library' | 'component-library';
  install?: boolean;
  git?: boolean;
}

function templateAppName(directory: string): string {
  return path.basename(directory).normalize('NFKD').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 214).replace(/-+$/g, '') || 'hosanna-app';
}

function copyStarter(source: string, destination: string, replacements: Record<string, string>): void {
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const name = entry.name === '_gitignore' ? '.gitignore' : entry.name;
    const target = path.join(destination, name);
    const original = path.join(source, entry.name);
    if (entry.isDirectory()) {
      fs.mkdirSync(target);
      copyStarter(original, target, replacements);
    } else if (entry.isFile()) {
      const bytes = fs.readFileSync(original);
      const content = isUtf8(bytes)
        ? bytes.toString('utf8').replace(/__APP_NAME__|__APP_DISPLAY_NAME__|__TOOLS_VERSION__|__FRAMEWORK_VERSION__/g, placeholder => replacements[placeholder])
        : bytes;
      fs.writeFileSync(target, content, { flag: 'wx', mode: fs.statSync(original).mode });
    } else {
      throw new Error(`Bundled starter contains an unsupported file: ${original}`);
    }
  }
}

function quoteShell(value: string): string {
  return "'" + value.replace(/'/g, "'\"'\"'") + "'";
}

/** Create a standalone Roku/browser app from the starter shipped in this npm package. */
export async function createTemplateApp(options: CreateTemplateAppOptions = {}): Promise<void> {
  const template = options.template ?? 'app';
  if (!['app', 'app-mvvm', 'game', 'library', 'component-library'].includes(template)) {
    throw new Error(`Unknown template: ${template}. Choose app, app-mvvm, game, library, or component-library.`);
  }
  let directory = options.directory;
  if (directory === undefined) {
    if (!process.stdin.isTTY) {
      throw new Error('Choose a new app directory: hst template:create my-hosanna-app. Add --no-install to create files without installing dependencies.');
    }
    directory = await promptUser('New app directory', 'hosanna-app');
  }
  if (!directory.trim()) throw new Error('The app directory cannot be empty. Use hst template:create my-hosanna-app.');
  const projectRoot = path.resolve(directory);
  if (fs.lstatSync(projectRoot, { throwIfNoEntry: false })) {
    throw new Error(`Directory already exists: ${projectRoot}. Choose a new directory; existing files are never overwritten.`);
  }

  const packageRoot = path.resolve(__dirname, '../..');
  const starterRoot = path.join(packageRoot, 'templates', template);
  if (!fs.existsSync(path.join(starterRoot, 'package.json'))) {
    throw new Error(`The installed Hosanna Tools package is missing its ${template} starter. Reinstall @tantawowa/hosanna-tools and retry.`);
  }
  const toolsPackage = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as { version: string };
  const appName = templateAppName(projectRoot);
  fs.mkdirSync(path.dirname(projectRoot), { recursive: true });
  // This non-recursive mkdir also refuses a destination created after the check.
  fs.mkdirSync(projectRoot);
  copyStarter(starterRoot, projectRoot, {
    __APP_NAME__: appName,
    __APP_DISPLAY_NAME__: appName.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
    __TOOLS_VERSION__: toolsPackage.version,
    __FRAMEWORK_VERSION__: '2.6.0',
  });
  console.info(`Created ${appName} at ${projectRoot}`);

  if (options.git !== false) {
    runCommand('git', ['init'], { cwd: projectRoot });
  }
  if (options.install !== false) {
    runCommand('npm', ['install', '--no-audit', '--no-fund'], { cwd: projectRoot });
    runCommand('npm', ['run', 'setup'], { cwd: projectRoot });
  }

  console.info('\nStart development:');
  console.info(`  cd ${quoteShell(projectRoot)}`);
  if (options.install === false) {
    console.info('  npm install');
    console.info('  npm run setup');
  }
  if (template === 'component-library') console.info('  npm test');
  else console.info(template === 'library' ? '  npm run build' : '  npm run dev');
  console.info('\nOpen the app in VS Code:');
  console.info('  code app.code-workspace');
  console.info('\nFollow README.md for the starter workflow and any required Roku compiler or device setup.');
}
