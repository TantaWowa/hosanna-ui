import * as fs from 'fs';
import * as path from 'path';
import { watch } from 'chokidar';
import { findAllTSFiles } from '../lib/hosanna-tools-utils.js';
import { generateStructForFile, containsHosannaView, GenerationMode } from './struct-generator.js';
import { collectCommandHandlerMaps, generateCommandHandlerMaps, fileHasCommandCateogry, mapContainsHandlerForFile } from './command-handler-generator';
import { StateTypesCollector } from './state-types-generator';
import { generateNodeLibraryMocks } from './node-library-generator';
import { loadEffectiveRegistry } from '../updater/symlink-registry';
import { generateSolidProject, removeObsoleteScreens } from './solid/project';

export enum ChangeType {
  Add = 'add',
  Change = 'change',
  Unlink = 'unlink'
}

export function isQuiet(): boolean {
  const v = process.env.HOSANNA_GENERATE_QUIET;
  return v === '1' || v === 'true' || v === 'yes';
}

function screenConfig(rootFolder: string) {
  const project = path.dirname(path.resolve(rootFolder));
  const { solidEntry, solidExtensions } = loadEffectiveRegistry(project);
  return { project, solidEntry, solidExtensions };
}

export function watchGeneration(rootFolder: string, options: { mode?: GenerationMode, generatedFolder: string, fileFilter?: string }) {
  const { solidEntry: entry } = screenConfig(rootFolder);
  const roots = entry && path.relative(rootFolder, entry).startsWith('..' + path.sep)
    ? [rootFolder, path.dirname(entry)] : rootFolder;
  const project = path.dirname(path.resolve(rootFolder));
  const watcher = watch(roots, {
    persistent: true,
    ignoreInitial: true,
    // A parent of the project may itself be hidden, e.g. a .codex worktree.
    ignored: file => /(^|[/\\])(\.|(?:node_modules|dist|coverage)(?:[/\\]|$))|\.d\.ts$/.test(path.relative(project, file)),
  });
  const change = debounceHandler(handleFileChange);
  for (const type of Object.values(ChangeType)) {
    watcher.on(type, file => change(file, type, rootFolder, options));
  }
  return watcher;
}

export function generateAll(rootFolder: string, generatedFolder: string, options?: { mode?: GenerationMode, fileFilter?: string }) {
  const config = screenConfig(rootFolder);
  // Check the authored screen against this generation's enum, before writing
  // any output. The first run cannot depend on an earlier generated file.
  const commands = config.solidExtensions?.includes('@tantawowa/hosanna-solid') ? collectCommandHandlerMaps(rootFolder) : undefined;
  if (config.solidEntry) generateSolidProject(config.solidEntry, generatedFolder, 'screen', { ...config, commandEnums: commands?.enumsContent });
  else removeObsoleteScreens(generatedFolder, [], rootFolder);
  if (!isQuiet()) console.info('Generating structs...');
  let structFiles = findAllTSFiles(rootFolder)
    .filter(f =>
      f.endsWith('.ts') &&
      !f.endsWith('.d.ts') &&
      containsHosannaView(f)     // only TS files with @view/@aggregateView
    );

  // Apply file filter if provided
  if (options?.fileFilter) {
    const filterRegex = new RegExp(options.fileFilter);
    const rootFolderResolved = path.resolve(rootFolder);
    structFiles = structFiles.filter(file => {
      const relativePath = path.relative(rootFolderResolved, file);
      return filterRegex.test(relativePath);
    });
    if (!isQuiet()) console.info(`Applying file filter: ${options.fileFilter} (${structFiles.length} files match)`);
  }

  if (!isQuiet() && structFiles.length > 0) {
    console.info(`Generating structs for ${structFiles.length} files...`);
  }

  const stateTypesCollector = new StateTypesCollector();
  structFiles.forEach((file, index) => {
    if (!isQuiet() && (index + 1) % 10 === 0) {
      console.info(`Generated ${index + 1} of ${structFiles.length} structs...`);
    }
    generateStructForFile(file, rootFolder, generatedFolder, { ...options, stateTypesCollector });
  });

  if (stateTypesCollector.getViewCount() > 0) {
    stateTypesCollector.mergeParentStateFields();
    try {
      if (!fs.existsSync(generatedFolder)) {
        fs.mkdirSync(generatedFolder, { recursive: true });
      }
      stateTypesCollector.generateReflectionFile(generatedFolder);
      if (!isQuiet()) {
        console.info(`Generated state types reflection file with ${stateTypesCollector.getViewCount()} views`);
      }
    } catch {
      // If we can't create the directory (e.g., in tests with fake paths), skip reflection file generation
    }
  }

  if (!isQuiet()) console.info('Generating command handlers...');
  generateCommandHandlerMaps(rootFolder, generatedFolder, commands ? { ...options, commands } : options);
  if (!isQuiet()) console.info('Generating node library mocks...');
  generateNodeLibraryMocks(rootFolder, generatedFolder);
  if (!isQuiet()) console.info('Generate command completed.');
}

// Generate structs only for the explicitly provided files
export function generateStructsForFiles(files: string[], rootFolder: string, generatedFolder: string, options?: { mode?: GenerationMode }): number {
  if (!files || files.length === 0) {
    if (!isQuiet()) console.info('No files provided. Nothing to generate.');
    return 0;
  }

  let generatedCount = 0;
  const resolvedRoot = path.resolve(rootFolder);
  const resolvedGenerated = path.resolve(generatedFolder);

  files
    .map(f => path.resolve(f))
    .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    .forEach(file => {
      if (containsHosannaView(file)) {
        if (!isQuiet()) console.info(`Generating struct for: ${file}`);
        generateStructForFile(file, resolvedRoot, resolvedGenerated, options);
        generatedCount++;
      } else {
        if (!isQuiet()) console.info(`Skipping ${file} (no @view/@aggregateView found)`);
      }
    });

  return generatedCount;
}

export async function cleanGeneratedFiles(rootFolder: string): Promise<void> {
  const quiet = isQuiet();
  if (!quiet) console.info(`Cleaning generated files in ${rootFolder}...`);

  const generatedFiles = findAllTSFiles(rootFolder).filter(file => file.includes('-generated-'));
  if (generatedFiles.length === 0) {
    if (!quiet) console.info('No generated files found to clean.');
  } else {
    for (const file of generatedFiles) {
      if (!quiet) console.info(`Deleting generated file: ${file}`);
      fs.unlinkSync(file);
    }
  }

  if (!quiet) console.info('Clean completed.');
}

export async function cleanGeneratedFolder(generatedFolder: string, rootFolder?: string): Promise<void> {
  const quiet = isQuiet();
  if (!quiet) console.info(`Cleaning generated folder ${generatedFolder}...`);

  // Clean generated files from root folder if provided
  if (rootFolder) {
    if (!quiet) console.info(`Cleaning generated files from root folder ${rootFolder}...`);
    const generatedFiles = findAllTSFiles(rootFolder).filter(file =>
      file.includes('-generated-') ||
      file.endsWith('AsyncManager-generated-map.ts') ||
      file.endsWith('AsyncManagerCommands.ts')
    );

    // Also check for legacy files without extension
    const legacyMapFile = path.join(rootFolder, 'AsyncManager-generated-map');
    if (fs.existsSync(legacyMapFile)) {
      generatedFiles.push(legacyMapFile);
    }

    for (const file of generatedFiles) {
      if (!quiet) console.info(`Deleting generated file: ${file}`);
      fs.unlinkSync(file);
    }
  }

  if (!fs.existsSync(generatedFolder)) {
    if (!quiet) console.info('Generated folder does not exist, nothing to clean.');
    return;
  }

  // Get all files and directories in the generated folder
  const items = fs.readdirSync(generatedFolder);

  if (items.length === 0) {
    if (!quiet) console.info('Generated folder is already empty.');
    return;
  }

  for (const item of items) {
    const itemPath = path.join(generatedFolder, item);
    const stat = fs.statSync(itemPath);

    if (stat.isDirectory()) {
      if (!quiet) console.info(`Deleting directory: ${itemPath}`);
      fs.rmSync(itemPath, { recursive: true, force: true });
    } else {
      if (!quiet) console.info(`Deleting file: ${itemPath}`);
      fs.unlinkSync(itemPath);
    }
  }

  // Delete the generated folder itself if it's now empty
  try {
    const remainingItems = fs.readdirSync(generatedFolder);
    if (remainingItems.length === 0) {
      fs.rmdirSync(generatedFolder);
    }
  } catch {
    // Ignore errors when trying to remove directory
  }

  if (!quiet) console.info('Clean-generated completed.');
}

export function handleFileChange(filePath: string, changeType: ChangeType, rootFolder: string, options?: { mode?: GenerationMode, generatedFolder?: string, fileFilter?: string }) {
  const generatedFolder = options?.generatedFolder || path.resolve(process.cwd(), 'src-generated');
  const config = screenConfig(rootFolder);
  const entry = config.solidEntry;
  if (entry && /\.tsx?$/.test(filePath) && path.resolve(filePath).startsWith(path.dirname(entry) + path.sep) &&
    !path.resolve(filePath).startsWith(path.resolve(generatedFolder) + path.sep)) {
    try {
      // Handler edits regenerate the enum below. Editing a screen alone should
      // not rebuild the app's command map and TypeScript program on every save.
      let commandEnums: string | undefined;
      if (config.solidExtensions?.includes('@tantawowa/hosanna-solid')) {
        const file = path.join(generatedFolder, 'async/AsyncManagerCommands.ts');
        commandEnums = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : collectCommandHandlerMaps(rootFolder).enumsContent;
      }
      generateSolidProject(entry, generatedFolder, 'screen', { ...config, commandEnums });
    } catch (error) {
      // Keep the last successful output while the author fixes an incomplete edit.
      console.error(error instanceof Error ? error.message : error);
    }
    if (path.relative(rootFolder, filePath).startsWith('..' + path.sep)) return;
  }

  if (filePath.endsWith('.ts') && !filePath.endsWith('.d.ts')) {
    if (changeType === ChangeType.Unlink) {
      // Calculate the relative path from rootFolder to the source file
      const relativePath = path.relative(rootFolder, filePath);
      // Check both old location (without runtime/) and new location (with runtime/)
      const generatedFilePathOld = path.resolve(generatedFolder, relativePath.replace(/\.ts$/, '-generated-struct.ts'));
      const generatedFilePathNew = path.resolve(generatedFolder, 'runtime', relativePath.replace(/\.ts$/, '-generated-struct.ts'));
      if (fs.existsSync(generatedFilePathOld)) {
        console.info(`Detected deletion of ${filePath}. Deleting generated struct file...`);
        fs.unlinkSync(generatedFilePathOld);
      } else if (fs.existsSync(generatedFilePathNew)) {
        console.info(`Detected deletion of ${filePath}. Deleting generated struct file...`);
        fs.unlinkSync(generatedFilePathNew);
      }
      if (mapContainsHandlerForFile(filePath, generatedFolder)) {
        console.info(`Detected handler map deletion in ${filePath}. Regenerating command handlers...`);
        generateCommandHandlerMaps(rootFolder, generatedFolder, options);
      }

      // Regenerate state types for remaining view files
      const stateTypesCollector = new StateTypesCollector();
      const allViewFiles = findAllTSFiles(rootFolder)
        .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts') && f !== filePath && containsHosannaView(f));

      for (const viewFile of allViewFiles) {
        generateStructForFile(viewFile, rootFolder, generatedFolder, { ...options, stateTypesCollector });
      }

      if (allViewFiles.length > 0) {
        stateTypesCollector.mergeParentStateFields();
        // Ensure generatedFolder exists before generating reflection file
        try {
          if (!fs.existsSync(generatedFolder)) {
            fs.mkdirSync(generatedFolder, { recursive: true });
          }
          stateTypesCollector.generateReflectionFile(generatedFolder);
        } catch {
          // If we can't create the directory (e.g., in tests with fake paths), skip reflection file generation
          // This is acceptable for unit tests that don't need actual file system operations
        }
      }
    } else {
      if (containsHosannaView(filePath)) {
        console.info(`Detected view change in ${filePath}. Generating struct...`);

        // Regenerate state types for all view files
        const stateTypesCollector = new StateTypesCollector();

        // Process the changed file first
        generateStructForFile(filePath, rootFolder, generatedFolder, { ...options, stateTypesCollector });

        // Then process other view files (if rootFolder exists and is readable)
        try {
          const allViewFiles = findAllTSFiles(rootFolder)
            .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts') && containsHosannaView(f) && f !== filePath);

          for (const viewFile of allViewFiles) {
            generateStructForFile(viewFile, rootFolder, generatedFolder, { ...options, stateTypesCollector });
          }
        } catch {
          // If rootFolder doesn't exist or isn't readable, just process the changed file
        }

        stateTypesCollector.mergeParentStateFields();
        // Ensure generatedFolder exists before generating reflection file
        try {
          if (!fs.existsSync(generatedFolder)) {
            fs.mkdirSync(generatedFolder, { recursive: true });
          }
          stateTypesCollector.generateReflectionFile(generatedFolder);
        } catch {
          // If we can't create the directory (e.g., in tests with fake paths), skip reflection file generation
          // This is acceptable for unit tests that don't need actual file system operations
        }
      } else if (fileHasCommandCateogry(filePath) || mapContainsHandlerForFile(filePath, generatedFolder)) {
        console.info(`Detected command category change in ${filePath}. Generating command handlers...`);
        generateCommandHandlerMaps(rootFolder, generatedFolder, options);
      }
    }
  }
}

export function debounceHandler(handler: (filePath: string, changeType: ChangeType, rootFolder: string, options?: { mode?: GenerationMode, generatedFolder?: string, fileFilter?: string }) => void) {
  return (filePath: string, changeType: ChangeType, rootFolder: string, options?: { mode?: GenerationMode, generatedFolder?: string, fileFilter?: string }) => {
    let debounceTimeout: ReturnType<typeof setTimeout> | undefined;
    const DEBOUNCE_DELAY = 3000; // 3 seconds

    if (debounceTimeout) {
      clearTimeout(debounceTimeout);
    }
    debounceTimeout = setTimeout(() => {
      handler(filePath, changeType, rootFolder, options);
      debounceTimeout = undefined;
    }, DEBOUNCE_DELAY);
  };
}

export function getRelativePath(rootProjectPath: string, fileName: string, targetPath: string): string {
  const hosannaPath = path.resolve(rootProjectPath, '../hosanna-ui');
  targetPath = targetPath.replace(`${hosannaPath}/`, '');
  targetPath = targetPath.replace(/^\.?\/?src\//, '');
  fileName = fileName.replace(`${hosannaPath}/`, '');
  const absoluteTargetPath = path.resolve(rootProjectPath, targetPath);
  const fromDir = path.dirname(fileName);
  const relative = path.relative(fromDir, absoluteTargetPath);
  return relative.replace(/\\/g, '/');
}

export function getHosannaSrcAlias(rootProjectPath: string, targetPath: string): string {
  // Resolve the target path relative to rootProjectPath
  const absoluteTargetPath = path.resolve(rootProjectPath, targetPath);

  // Get the path relative to rootProjectPath
  const relativeToRoot = path.relative(rootProjectPath, absoluteTargetPath);

  // Remove leading 'src/' if present and create the alias
  const aliasPath = relativeToRoot.replace(/^src\//, '');

  return `@hs-src/${aliasPath}`;
}
