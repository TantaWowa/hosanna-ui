/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { findAllTSFiles } from '../lib/hosanna-tools-utils.js';
import { getHosannaSrcAlias } from './generation-utils';
import { GenerationMode } from './struct-generator';

let _rootProjectPath = '';
let filePathToCategoryMap: Record<string, string> = {};

// Function to find tsconfig.json by traversing up the directory tree
function findTSConfig(startPath: string): string {
  let currentDir = startPath;

  while (currentDir !== path.parse(currentDir).root) {
    const tsconfigPath = path.join(currentDir, 'tsconfig.json');
    if (fs.existsSync(tsconfigPath)) {
      return tsconfigPath;
    }
    currentDir = path.dirname(currentDir);
  }

  throw new Error("Could not find a valid 'tsconfig.json'.");
}

// Load the project's tsconfig.json settings
function loadTSConfig() {
  const configPath = findTSConfig(process.cwd()); // Traverse up to find tsconfig.json
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error("Error reading 'tsconfig.json'.");
  }

  const parsedCommandLine = ts.parseJsonConfigFileContent(configFile.config, ts.sys, path.dirname(configPath));
  return parsedCommandLine;
}

// Generate command handler maps based on decorators in .ts files
export function collectCommandHandlerMaps(rootProjectPath: string) {
  _rootProjectPath = rootProjectPath;
  const parsedConfig = loadTSConfig(); // Moved here
  filePathToCategoryMap = {}; // Reset map on each call

  // First, find all .ts files
  const allFiles = findAllTSFiles(rootProjectPath);

  // Pre-filter files that contain @commandCategory decorators using regex (much faster)
  const filesWithDecorators = allFiles.filter(file => fileHasCommandCateogry(file));

  console.info(`Found ${filesWithDecorators.length} files with command decorators out of ${allFiles.length} total .ts files`);

  // Only create TypeScript program for files that actually have decorators
  const program = ts.createProgram(filesWithDecorators, parsedConfig.options);
  const handlerMap: Record<string, string> = {};
  const functionMap: Record<string, Record<string, string>> = {};
  const imports: Set<string> = new Set();

  filesWithDecorators.forEach(file => {
    const sourceFile = program.getSourceFile(file);

    if (sourceFile) {
      const visit = (node: ts.Node) => {
        if (ts.isClassDeclaration(node) && node.name) {
          // console.info('found class', node.name.text, 'in file', file);
          const categoryDecorator = getDecoratorArgument(node, 'commandCategory');
          if (categoryDecorator) {
            handlerMap[categoryDecorator] = node.name.text;
            filePathToCategoryMap[file] = categoryDecorator;
            const importPath = getHosannaSrcAlias(_rootProjectPath, file).replace(/\.ts$/, '');
            imports.add(`import { ${node.name.text} } from '${importPath}';`);
          }
          for (const member of node.members) {
            if (ts.isMethodDeclaration(member)) {
              const commandDecorator = getDecoratorArgument(member, 'command');
              if (commandDecorator) {
                if (!functionMap[categoryDecorator]) {
                  functionMap[categoryDecorator] = {};
                }
                functionMap[categoryDecorator][commandDecorator] = (member.name as ts.Identifier).text;
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(sourceFile);
    }
  });

  return buildOutputs(imports, handlerMap, functionMap);
}

export function generateCommandHandlerMaps(rootProjectPath: string, generatedFolder: string,
  options?: { mode?: GenerationMode; commands?: ReturnType<typeof collectCommandHandlerMaps> }) {
  const { outputContent, enumsContent } = options?.commands ?? collectCommandHandlerMaps(rootProjectPath);
  // Generate files in async folder (shared between runtime and types)
  const asyncFolder = path.join(generatedFolder, 'async');

  // Ensure output directory exists
  if (!fs.existsSync(asyncFolder)) {
    fs.mkdirSync(asyncFolder, { recursive: true });
  }

  const mapOutputPath = path.resolve(asyncFolder, 'AsyncManager-generated-map.ts');
  const enumsOutputPath = path.resolve(asyncFolder, 'AsyncManagerCommands.ts');

  fs.writeFileSync(mapOutputPath, outputContent);
  fs.writeFileSync(enumsOutputPath, enumsContent);

  console.info(`Generated command handler maps in ${mapOutputPath}`);
  console.info(`Generated command handler enums in ${enumsOutputPath}`);
}

function generateEnumsContent(functionMap: Record<string, Record<string, string>>): string {
  let enumsContent = '\n';

  for (const [category, commands] of Object.entries(functionMap)) {
    // enumsContent += `export enum ${category}Commands {\n`;
    enumsContent += `export enum ${category} {\n`;
    for (const command of Object.keys(commands)) {
      enumsContent += `  ${command} = '${category}.${command}',\n`;
    }
    enumsContent += '}\n\n';
  }

  return enumsContent;
}

export function mapContainsHandlerForFile(filePath: string, generatedFolder?: string) {
  const categoryName = filePathToCategoryMap[filePath];
  if (!categoryName) return false;

  // If generatedFolder is provided, look there; otherwise try the old location for backwards compatibility
  let outputFilePath;
  if (generatedFolder) {
    outputFilePath = path.resolve(generatedFolder, 'async', 'AsyncManager-generated-map.ts');
  } else {
    outputFilePath = path.resolve(__dirname, '../src/AsyncManager-generated-map.ts');
  }

  if (!fs.existsSync(outputFilePath)) return false;
  const outputContent = fs.readFileSync(outputFilePath, 'utf-8');
  return outputContent.includes(`"${categoryName}": `);
}

export function fileHasCommandCateogry(filePath: string): boolean {
  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const categoryRegex = new RegExp(`@commandCategory\\(`);
  return categoryRegex.test(fileContent);
}

function getDecoratorArgument(node: ts.Node, decoratorName: string) {
  const decorator = (node as any)?.modifiers?.find((modifier: any) => {
    return (
      ts.isDecorator(modifier) &&
      ts.isCallExpression(modifier.expression) &&
      (modifier.expression.expression as any).text === decoratorName
    );
  });

  if (decorator && ts.isCallExpression(decorator.expression)) {
    const decoratorExpression = decorator.expression;
    return (decoratorExpression.arguments[0] as any)?.text || null;
  }
  return null;
}

/**
 * Pure generator that accepts a set of in-memory TS sources and returns the
 * generated outputs without writing to disk. Useful for unit tests.
 */
export function generateCommandHandlerFromSources(
  sources: { fileName: string; contents: string }[],
  rootProjectPath: string,
  outputFilePath: string
) {
  _rootProjectPath = rootProjectPath;
  filePathToCategoryMap = {};

  const handlerMap: Record<string, string> = {};
  const functionMap: Record<string, Record<string, string>> = {};
  const imports: Set<string> = new Set();

  for (const { fileName, contents } of sources) {
    const sourceFile = ts.createSourceFile(fileName, contents, ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node) => {
      if (ts.isClassDeclaration(node) && node.name) {
        const categoryDecorator = getDecoratorArgument(node, 'commandCategory');
        if (categoryDecorator) {
          handlerMap[categoryDecorator] = node.name.text;
          filePathToCategoryMap[fileName] = categoryDecorator;
          const srcRoot = path.resolve(_rootProjectPath, 'src');
          const relativeToRoot = path.relative(_rootProjectPath, fileName).replace(/\.ts$/, '');
          // If the file is under src/, use @hs-src/, otherwise use @hs-src/ with the relative path
          const relativeToSrc = path.relative(srcRoot, fileName);
          const importPath = relativeToSrc.startsWith('..') ? `@hs-src/${relativeToRoot}` : `@hs-src/${relativeToSrc.replace(/\.ts$/, '')}`;
          imports.add(`import { ${node.name.text} } from '${importPath}';`);
        }
        for (const member of node.members) {
          if (ts.isMethodDeclaration(member)) {
            const commandDecorator = getDecoratorArgument(member, 'command');
            if (commandDecorator) {
              if (!functionMap[categoryDecorator]) {
                functionMap[categoryDecorator] = {};
              }
              functionMap[categoryDecorator][commandDecorator] = (member.name as ts.Identifier).text;
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  const { outputContent, enumsContent } = buildOutputs(imports, handlerMap, functionMap);
  return {
    mapContent: outputContent,
    enumsContent,
    handlerMap,
    functionMap,
  };
}

function buildOutputs(
  imports: Set<string>,
  handlerMap: Record<string, string>,
  functionMap: Record<string, Record<string, string>>
) {
  const importsContent = Array.from(imports).join('\n');
  const handlerMapContent = Object.entries(handlerMap)
    .map(([key, value]) => `"${key}": ${value}`)
    .join(',\n  ');
  const outputContent = `${importsContent}

const handlerMap = {
  ${handlerMapContent}
};
const functionMap = ${JSON.stringify(functionMap, null, 2)};

export function __hosanna_integrateGeneratedInfo() {
  hs_SetAsyncManagerGeneratedInfo({
    handlerMap: handlerMap,
    functionMap: functionMap
  })
}
  `;

  const enumsContent = generateEnumsContent(functionMap);
  return { outputContent, enumsContent };
}
