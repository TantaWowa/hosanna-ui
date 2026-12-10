import * as path from 'path';
import * as fs from 'fs';
import * as ts from 'typescript';

export enum ImportOrigin {
  Source = 'source',
  Generated = 'generated'
}

export interface ImportInfo {
  typeName: string;
  path: string;
  origin: ImportOrigin;
}

export function collectImports(sourceFile: ts.SourceFile, rootProjectPath: string): Map<string, ImportInfo> {
  const imports = new Map<string, ImportInfo>();

  ts.forEachChild(sourceFile, (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const importClause = node.importClause;
      const modulePath = (node.moduleSpecifier as ts.StringLiteral)?.text;

      if (importClause && modulePath) {
        // Handle named imports: import { Type1, Type2 } from 'module'
        if (importClause.namedBindings && ts.isNamedImports(importClause.namedBindings)) {
          importClause.namedBindings.elements.forEach((element: ts.ImportSpecifier) => {
            const importName = element.name.getText();
            const origin = classifyImportOrigin(modulePath, rootProjectPath);
            imports.set(importName, {
              typeName: importName,
              path: modulePath,
              origin
            });
          });
        }

        // Handle namespace imports: import * as Name from 'module'
        if (importClause.namedBindings && ts.isNamespaceImport(importClause.namedBindings)) {
          const importName = importClause.namedBindings.name.getText();
          const origin = classifyImportOrigin(modulePath, rootProjectPath);
          imports.set(importName, {
            typeName: importName,
            path: modulePath,
            origin
          });
        }

        // Handle default imports: import Name from 'module'
        if (importClause.name) {
          const importName = importClause.name.getText();
          const origin = classifyImportOrigin(modulePath, rootProjectPath);
          imports.set(importName, {
            typeName: importName,
            path: modulePath,
            origin
          });
        }
      }
    }

    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      const modulePath = (node.moduleSpecifier as ts.StringLiteral)?.text;
      if (modulePath) {
        node.exportClause.elements.forEach((element: ts.ExportSpecifier) => {
          const exportName = element.name.getText();
          const origin = classifyImportOrigin(modulePath, rootProjectPath);
          imports.set(exportName, {
            typeName: exportName,
            path: modulePath,
            origin
          });
        });
      }
    }

    if (ts.isEnumDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      const exportName = node.name?.getText();
      if (exportName) {
        // For locally defined types, use the absolute path of the source file
        imports.set(exportName, {
          typeName: exportName,
          path: sourceFile.fileName,
          origin: ImportOrigin.Source
        });
      }
    }
  });

  return imports;
}

function classifyImportOrigin(modulePath: string, rootProjectPath: string): ImportOrigin {
  // If it's a relative path, check if it points to a generated file
  if (modulePath.startsWith('.')) {
    // Check if the path contains '-generated-' which indicates a generated file
    if (modulePath.includes('-generated-')) {
      return ImportOrigin.Generated;
    }
    return ImportOrigin.Source;
  }

  // For absolute paths or node_modules, assume source
  return modulePath.startsWith('@hs-generated') ? ImportOrigin.Generated : ImportOrigin.Source;
}

// Simple in-memory cache for file existence checks used during generation
const __existsCache = new Map<string, boolean>();

export function renderImports(
  usedImports: Map<string, ImportInfo>,
  rootProjectPath: string,
  sourceAbsPath: string,
  exportedTypes: Set<string>
): string[] {
  const importLines: string[] = [];
  const importsByModule = new Map<string, ImportInfo[]>();

  // Group imports by module
  for (const [typeName, importInfo] of usedImports) {
    if (exportedTypes.has(typeName)) {
      continue;
    }

    let moduleKey = getModuleKey(importInfo, rootProjectPath, sourceAbsPath);

    // Special handling for absolute paths to source files (locally defined types)
    if (importInfo.path.startsWith(rootProjectPath) && importInfo.path.endsWith('.ts')) {
      const relativeToSrc = path.relative(rootProjectPath, importInfo.path).replace(/\.ts$/, '');
      moduleKey = `@hs-src/${relativeToSrc}`;
    }

    // Special handling for imports from generated struct files in RuntimeEmitter context
    // This applies when importing from generated files (locally-defined types have origin = Source)
    // Check both importInfo.path and moduleKey since getModuleKey may have converted the path
    if ((importInfo.path.includes('-generated-struct') || moduleKey.includes('-generated-struct')) && importInfo.origin !== ImportOrigin.Generated) {
      // Use moduleKey if it contains -generated-struct, otherwise use importInfo.path
      const generatedStructPath = moduleKey.includes('-generated-struct') ? moduleKey : importInfo.path;
      let sourceFilePath = '';

      if (path.isAbsolute(generatedStructPath)) {
        // Convert absolute generated struct path to source file path
        sourceFilePath = generatedStructPath.replace('/src-generated/runtime', '/src').replace('-generated-struct', '').replace(/\.ts$/, '') + '.ts';
      } else {
        // Convert relative generated struct path to absolute, then to source file path
        const absGeneratedPath = path.resolve(path.dirname(sourceAbsPath), generatedStructPath);
        sourceFilePath = absGeneratedPath.replace('/src-generated/runtime', '/src').replace('-generated-struct', '').replace(/\.ts$/, '') + '.ts';
      }

      // Only import generated types from generated struct files
      // Generated types are: _[Name]Struct, [Name]Struct, [Name] (function), [Name]State
      const sourceFileName = path.basename(sourceFilePath, '.ts');
      const viewName = sourceFileName; // e.g., 'NativeVoiceTextEditBox'
      const generatedTypeNames = new Set([
        `${viewName}State`,
        `${viewName}ViewStruct`,
        `_${viewName}ViewStruct`,
        viewName
      ]);

      if (!generatedTypeNames.has(importInfo.typeName)) {
        // This is not a generated type, import from source file instead
        const relativeToSrc = path.relative(rootProjectPath, sourceFilePath);
        const hsSrcPath = relativeToSrc.startsWith('src/') ? relativeToSrc.substring(4) : relativeToSrc;
        moduleKey = `@hs-src/${hsSrcPath}`;
      } else {
        // This IS a generated type, ensure moduleKey is a relative path to the generated struct file
        // Determine the absolute path to the generated struct file
        const absGeneratedStructPath = path.isAbsolute(generatedStructPath)
          ? generatedStructPath
          : path.resolve(path.dirname(sourceAbsPath), generatedStructPath);

        // Convert absolute path to relative path from sourceAbsPath
        const relativeToGenerated = path
          .relative(path.dirname(sourceAbsPath), absGeneratedStructPath)
          .replace(/\.ts$/, '');
        moduleKey = relativeToGenerated.startsWith('.') ? relativeToGenerated : './' + relativeToGenerated;
      }
    }
    if (!importsByModule.has(moduleKey)) {
      importsByModule.set(moduleKey, []);
    }
    importsByModule.get(moduleKey)!.push(importInfo);
  }

  // Generate import statements
  for (const [modulePath, importInfos] of importsByModule) {
    const names = importInfos.map(info => info.typeName).sort();
    importLines.push(`import { ${names.join(', ')} } from '${modulePath}';`);
  }

  return importLines;
}

function getModuleKey(importInfo: ImportInfo, rootProjectPath: string, sourceAbsPath: string): string {
  // If the path is already an alias (starts with '@'), use it as-is
  if (importInfo.path.startsWith('@')) {
    return importInfo.path;
  }

  if (importInfo.path.startsWith('.')) {
    // If the importer is a generated file, convert relative imports using the alias
    if (sourceAbsPath.includes('src-generated')) {
      // For Generated imports, use the path as is
      if (importInfo.origin === ImportOrigin.Generated) {
        return importInfo.path;
      }
      // For generated files, resolve the import relative to the corresponding source file
      let sourceFilePath = sourceAbsPath;
      if (sourceAbsPath.includes('/src-generated/runtime/')) {
        sourceFilePath = sourceAbsPath
          .replace('/src-generated/runtime/', '/src/')
          .replace('-generated-struct.ts', '.ts');
      } else if (sourceAbsPath.includes('/src-generated/types/')) {
        sourceFilePath = sourceAbsPath
          .replace('/src-generated/types/', '/src/')
          .replace('-generated-struct.d.ts', '.ts');
      }
      const resolvedPath = path.resolve(path.dirname(sourceFilePath), importInfo.path);
      const relativeToSrc = path.relative(rootProjectPath, resolvedPath).replace(/\.ts$/, '');

      // Check if this is a locally defined type (resolved to the same file)
      if (resolvedPath + '.ts' === sourceFilePath) {
        // Import from the source file
        return `@hs-src/${relativeToSrc}`;
      }

      // Check if there's a generated struct for this path
      const generatedStructPath = path.join(
        rootProjectPath.replace('/src', '/src-generated/runtime'),
        relativeToSrc + '-generated-struct.ts'
      );
      let exists = __existsCache.get(generatedStructPath);
      if (exists === undefined) {
        exists = fs.existsSync(generatedStructPath);
        __existsCache.set(generatedStructPath, exists);
      }

      if (exists) {
        // Only import generated types (state + struct + factory) from generated struct files.
        const viewName = path.basename(relativeToSrc);
        const generatedTypeNames = new Set<string>([
          `${viewName}State`,
          `${viewName}ViewStruct`,
          `_${viewName}ViewStruct`,
          viewName
        ]);

        if (generatedTypeNames.has(importInfo.typeName)) {
          // Import generated symbols from the generated struct
          const relativeToGenerated = path
            .relative(path.dirname(sourceAbsPath), generatedStructPath)
            .replace(/\.ts$/, '');
          return relativeToGenerated.startsWith('.') ? relativeToGenerated : './' + relativeToGenerated;
        }

        // For non-generated symbols (e.g. custom event interfaces), always import from the source file
        const hsSrcPath = relativeToSrc.startsWith('src/') ? relativeToSrc.substring(4) : relativeToSrc;
        return `@hs-src/${hsSrcPath}`;
      } else {
        // Import from the source file
        const hsSrcPath = relativeToSrc.startsWith('src/') ? relativeToSrc.substring(4) : relativeToSrc;
        return `@hs-src/${hsSrcPath}`;
      }
    }

    const resolvedPath = path.resolve(path.dirname(sourceAbsPath), importInfo.path);
    const sourcePathWithoutExt = sourceAbsPath.replace(/\.ts$/, '');
    // If this import resolves to the same file as the source file, keep it relative
    if (resolvedPath === sourcePathWithoutExt) {
      return importInfo.path;
    }
  }

  if (importInfo.origin === ImportOrigin.Generated) {
    // For generated imports, use @hs-generated
    if (importInfo.path.startsWith('.')) {
      const resolvedPath = path.resolve(path.dirname(sourceAbsPath), importInfo.path);
      const relativeToRoot = path.relative(rootProjectPath, resolvedPath);
      return `@hs-generated/${relativeToRoot}`;
    } else if (importInfo.path.startsWith(rootProjectPath)) {
      // Absolute path to source file, convert to generated struct path
      const runtimeRoot = rootProjectPath.replace('/src', '/src-generated/runtime');
      const generatedStructPath = importInfo.path.replace(rootProjectPath, runtimeRoot).replace(/\.ts$/, '-generated-struct.ts');
      const rel = path.relative(runtimeRoot, generatedStructPath);
      return `@hs-generated/${rel}`;
    }
    return importInfo.path;
  } else {
    // For source imports, use @hs-src
    if (importInfo.path.startsWith('.')) {
      const resolvedPath = path.resolve(path.dirname(sourceAbsPath), importInfo.path);
      const relativeToRoot = path.relative(rootProjectPath, resolvedPath);
      return `@hs-src/${relativeToRoot}`;
    }
    return importInfo.path;
  }
}
