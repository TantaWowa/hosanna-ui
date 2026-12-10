import * as chokidar from 'chokidar';
import {
  cleanAppConfigCompiler,
  compileAppConfig,
  type CleanAppConfigCompilerResult,
  type CompileAppConfigOptions,
  type CompileAppConfigResult,
} from './app-config-compiler.js';

export interface AppConfigCompileCliArgs extends CompileAppConfigOptions {
  watch?: boolean;
}

export async function runAppConfigCompileCommand(
  args: AppConfigCompileCliArgs,
  writeStdout: (text: string) => void = text => process.stdout.write(text),
): Promise<CompileAppConfigResult> {
  let result = await compileAppConfig(args);
  writeStdout(formatResult(result));
  if (!args.watch) return result;

  let watcher = chokidar.watch(result.dependencyFiles, { ignoreInitial: true });
  let compiling = false;
  let queued = false;
  const recompile = async () => {
    if (compiling) {
      queued = true;
      return;
    }
    compiling = true;
    try {
      result = await compileAppConfig(args);
      writeStdout(formatResult(result));
      await watcher.close();
      watcher = chokidar.watch(result.dependencyFiles, { ignoreInitial: true });
      watcher.on('all', recompile);
    } catch (error) {
      writeStdout(`AppConfig compilation failed: ${error instanceof Error ? error.message : String(error)}\n`);
    } finally {
      compiling = false;
      if (queued) {
        queued = false;
        void recompile();
      }
    }
  };
  watcher.on('all', recompile);
  return result;
}

export function runAppConfigCleanCommand(
  args: CompileAppConfigOptions,
  writeStdout: (text: string) => void = text => process.stdout.write(text),
): CleanAppConfigCompilerResult {
  const result = cleanAppConfigCompiler(args);
  writeStdout(`${result.removed.length > 0 ? `Removed:\n${result.removed.map(file => `  ${file}`).join('\n')}` : 'No AppConfig compiler outputs found.'}\n`);
  return result;
}

function formatResult(result: CompileAppConfigResult): string {
  return [
    `Compiled AppConfig: ${result.outputFile}`,
    `Asset bundle: ${result.bundleManifestFile}`,
    `Bundle version: ${result.bundle.version}`,
    `Static bundles: ${result.staticBundles.length}`,
    `Shapes: ${result.renderedShapeAssetCount} rendered, ${result.reusedShapeAssetCount} reused`,
    `Files: ${result.writtenFiles.length} written, ${result.unchangedFiles.length} unchanged, ${result.removedFiles.length} removed`,
    '',
  ].join('\n');
}
