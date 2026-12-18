// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import { writeFileIfChanged } from '../lib/write-file-if-changed.js';
import { StateInterfaceGenerator } from './StateInterfaceGenerator';
import { getRelativePath } from './generation-utils';
import { OutputLocator } from './OutputLocator';
import { RuntimeEmitter } from './emitters/RuntimeEmitter';
import { TypesEmitter } from './emitters/TypesEmitter';

export enum GenerationMode {
  Runtime = 'runtime',
  Types = 'types',
  Both = 'both'
}
import { Emitter } from './emitters/Emitter';
import { ImportInfo, ImportOrigin, collectImports } from './import-utils';
import { StateTypesCollector } from './state-types-generator';

export interface IGeneratedViewMetadata {
  viewName: string;
  className: string;
  isAggregate: boolean;
  importFileName: string;
}

interface ParentStructInfo {
  baseStateInterfaceName: string;
  baseStructClassName: string;
  structImportPath: string;
  stateImportPath: string;
  sourceFilePath: string;
  parentTypeArgs?: string[];
}

export interface ViewIR {
  viewName: string;
  className: string;
  isAggregate: boolean;
  importFileName: string;
  stateFields: Array<{
    name: string;
    type: string;
    defaultValue?: any;
    sourceLocation: { line: number; column: number };
  }>;
  classDeclarationLocation: { line: number; column: number };
  parent?: ParentStructInfo;
  usedImports: Map<string, ImportInfo>;
  exportedTypes: Set<string>;
  typeParams: string[];
  sourceAbsPath: string;
}

function extractTypeReferences(typeNode: ts.TypeNode, usedInState: Set<string>, importMap: Map<string, ImportInfo>) {
  if (!typeNode) return;

  switch (typeNode.kind) {
    case ts.SyntaxKind.Identifier: {
      const typeName = (typeNode as unknown as ts.Identifier).text;
      if (importMap.has(typeName)) {
        usedInState.add(typeName);
      }
      break;
    }

    case ts.SyntaxKind.TypeReference: {
      const typeRef = typeNode as ts.TypeReferenceNode;
      if (ts.isIdentifier(typeRef.typeName)) {
        const typeName = typeRef.typeName.getText();
        if (importMap.has(typeName)) {
          usedInState.add(typeName);
        }
      }

      if (typeRef.typeArguments) {
        typeRef.typeArguments.forEach((arg) => extractTypeReferences(arg, usedInState, importMap));
      }
      break;
    }

    case ts.SyntaxKind.UnionType:
      (typeNode as ts.UnionTypeNode).types.forEach((type) =>
        extractTypeReferences(type, usedInState, importMap)
      );
      break;

    case ts.SyntaxKind.IntersectionType:
      (typeNode as ts.IntersectionTypeNode).types.forEach((type) =>
        extractTypeReferences(type, usedInState, importMap)
      );
      break;

    case ts.SyntaxKind.ArrayType:
      extractTypeReferences((typeNode as ts.ArrayTypeNode).elementType, usedInState, importMap);
      break;

    case ts.SyntaxKind.FunctionType: {
      const funcType = typeNode as ts.FunctionTypeNode;
      funcType.parameters.forEach((param) => {
        if (param.type) {
          extractTypeReferences(param.type, usedInState, importMap);
        }
      });
      if (funcType.type) {
        extractTypeReferences(funcType.type, usedInState, importMap);
      }
      break;
    }

    case ts.SyntaxKind.TypeLiteral: {
      (typeNode as ts.TypeLiteralNode).members.forEach((member) => {
        if (
          ts.isPropertySignature(member) &&
          member.type
        ) {
          extractTypeReferences(member.type, usedInState, importMap);
        }
      });
      break;
    }

    case ts.SyntaxKind.ParenthesizedType:
      extractTypeReferences((typeNode as ts.ParenthesizedTypeNode).type, usedInState, importMap);
      break;

    default: {
      if ((typeNode as any).typeName && ts.isIdentifier((typeNode as any).typeName)) {
        const name = (typeNode as any).typeName.getText();
        if (importMap.has(name)) {
          usedInState.add(name);
        }
      }
      break;
    }
  }
}

function getImports(sourceFile: ts.SourceFile) {
  const importMap = new Map<string, string>();
  let baseViewPath: string | undefined;

  ts.forEachChild(sourceFile, (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const importClause = node.importClause;
      const modulePath = (node.moduleSpecifier as ts.StringLiteral)?.text;

      if (importClause && modulePath) {
        // Handle named imports: import { Type1, Type2 } from 'module'
        if (importClause.namedBindings && ts.isNamedImports(importClause.namedBindings)) {
          importClause.namedBindings.elements.forEach((element: ts.ImportSpecifier) => {
            const importName = element.name.getText();
            importMap.set(importName, modulePath);
            if (importName === 'BaseView') {
              baseViewPath = modulePath;
            }
          });
        }

        // Handle namespace imports: import * as Name from 'module'
        if (importClause.namedBindings && ts.isNamespaceImport(importClause.namedBindings)) {
          const importName = importClause.namedBindings.name.getText();
          importMap.set(importName, modulePath);
        }

        // Handle default imports: import Name from 'module'
        if (importClause.name) {
          const importName = importClause.name.getText();
          importMap.set(importName, modulePath);
        }
      }
    }

    if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      const modulePath = (node.moduleSpecifier as ts.StringLiteral)?.text;
      if (modulePath) {
        node.exportClause.elements.forEach((element: ts.ExportSpecifier) => {
          const exportName = element.name.getText();
          importMap.set(exportName, modulePath);
        });
      }
    }

    if (ts.isEnumDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
      const exportName = node.name?.getText();
      if (exportName) {
        const relativePath = './' + path.relative(path.dirname(sourceFile.fileName), sourceFile.fileName).replace(/\\/g, '/').replace(/\.ts$/, '');
        importMap.set(exportName, relativePath);
      }
    }

    // Check interface members for types, including function types
    if (ts.isInterfaceDeclaration(node) && node.members) {
      // Note: extractTypeReferences is not called here as it's handled separately in buildViewIR
    }
  });

  if (baseViewPath) {
    importMap.set('ViewStruct', baseViewPath.replace('/BaseView', '/view-api'));
    importMap.set('ViewState', baseViewPath.replace('/BaseView', '/view-api'));
  }

  return importMap;
}

function buildViewIR(fileName: string, rootProjectPath: string, sourceCode?: string): ViewIR | undefined {
  const actualSourceCode = sourceCode || fs.readFileSync(fileName).toString();
  const sourceFile = ts.createSourceFile(fileName, actualSourceCode, ts.ScriptTarget.Latest, true);
  const allImports = collectImports(sourceFile, rootProjectPath);
  const viewMetadata = getViewMetadata(sourceFile);
  if (!viewMetadata) {
    return undefined;
  }

  const { viewName: targetViewName, isAggregate: isAggregateView, className: viewClassName } = viewMetadata;
  let stateFields: Array<{ name: string; type: string; sourceLocation: { line: number; column: number } }> = [];
  let classDeclarationLocation: { line: number; column: number } = { line: 0, column: 0 };
  let parent: ParentStructInfo | undefined;
  let typeParams: string[] = [];
  const usedImports = new Map<string, ImportInfo>();
  const exportedTypes = getExportedTypes(sourceFile);

  ts.forEachChild(sourceFile, (node: ts.Node) => {
    if (!ts.isClassDeclaration(node)) {
      return;
    }
    const isView = !!getDecoratorArgument(node, 'view') || !!getDecoratorArgument(node, 'aggregateView');
    if (!isView || !viewMetadata) {
      return;
    }

    // Capture class declaration location (find the 'class' keyword position)
    // For class declarations, getStart() returns the position of the first decorator or modifier
    // We want the position of the 'class' keyword itself
    let classPos = node.getStart(sourceFile);

    // Find the class keyword by looking at the text
    const nodeText = node.getText(sourceFile);
    const classIndex = nodeText.indexOf('class ');
    if (classIndex !== -1) {
      classPos = node.getStart(sourceFile) + classIndex;
    }

    const classLocation = sourceFile.getLineAndCharacterOfPosition(classPos);
    classDeclarationLocation = { line: classLocation.line + 1, column: classLocation.character };

    // Compute generics for the view class
    const nodeTypeParams = node.typeParameters ?? [];
    typeParams = nodeTypeParams.map(tp => tp.getText(sourceFile));

    parent = resolveParentViewStructInfo(node, sourceFile, allImports, rootProjectPath, exportedTypes);

    // Collect state fields with source locations
    const viewStateMembers: any[] = [];
    StateInterfaceGenerator.generate(node, viewMetadata.viewName, sourceFile, viewStateMembers, parent?.baseStateInterfaceName);

    stateFields = viewStateMembers.map((member: ts.TypeElement) => {
      const memberName = (member.name as ts.Identifier).getText();
      const memberType = getMemberType(member as any, sourceFile);
      const sourceLocation = sourceFile.getLineAndCharacterOfPosition(member.getStart(sourceFile));

      // Extract default value from initializer if present
      let defaultValue: any = undefined;
      if (ts.isPropertyDeclaration(member) && member.initializer) {
        defaultValue = extractDefaultValue(member.initializer, sourceFile);
      }

      return {
        name: memberName,
        type: memberType,
        defaultValue,
        sourceLocation: { line: sourceLocation.line + 1, column: sourceLocation.character } // Convert to 1-based
      };
    });

    // Collect used imports based on what's actually used in state fields, not all imports from source
    const usedInState = new Set<string>();

    // Find which imported types are actually used in the state fields by parsing the AST
    viewStateMembers.forEach((member: ts.Node) => {
      if (ts.isPropertyDeclaration(member) && member.type) {
        extractTypeReferences(member.type, usedInState, allImports);
      }
    });

    // Also extract types from generic type parameter constraints
    nodeTypeParams.forEach(tp => {
      if (tp.constraint) {
        extractTypeReferences(tp.constraint, usedInState, allImports);
      }
      if (tp.default) {
        extractTypeReferences(tp.default, usedInState, allImports);
      }
    });

    // Also check parent state interface if it exists
    if (parent?.baseStateInterfaceName && allImports.has(parent.baseStateInterfaceName)) {
      usedInState.add(parent.baseStateInterfaceName);
    }

    // Add parent struct imports if they exist
    if (parent) {
      // Parent struct classes are exported from the parent generated file
      // Create ImportInfo for parent structs
      const parentStructInfo: ImportInfo = {
        typeName: parent.baseStructClassName,
        path: parent.stateImportPath,
        origin: ImportOrigin.Generated
      };
      const parentStructInternalInfo: ImportInfo = {
        typeName: `_${parent.baseStructClassName}`,
        path: parent.stateImportPath,
        origin: ImportOrigin.Generated
      };
      usedImports.set(parent.baseStructClassName, parentStructInfo);
      usedImports.set(`_${parent.baseStructClassName}`, parentStructInternalInfo);

      // Also add parent state interface import
      const parentStateInterfaceInfo: ImportInfo = {
        typeName: parent.baseStateInterfaceName,
        path: parent.stateImportPath,
        origin: ImportOrigin.Generated
      };
      usedImports.set(parent.baseStateInterfaceName, parentStateInterfaceInfo);
    }

    // Add the parent class import from the source file (regardless of whether parent is resolved)
    const heritage = node.heritageClauses?.find(h => h.token === ts.SyntaxKind.ExtendsKeyword);
    const typeRef = heritage?.types[0];
    if (typeRef && ts.isExpressionWithTypeArguments(typeRef)) {
      const parentClassName = ts.isIdentifier(typeRef.expression) ? typeRef.expression.text : undefined;
      if (parentClassName) {
        // For parent classes, use the absolute path to prevent redirection to generated files
        if (parent) {
          usedImports.set(parentClassName, {
            typeName: parentClassName,
            path: parent.sourceFilePath,
            origin: ImportOrigin.Source
          });

          // Also import parent type arguments if they exist
          if (parent.parentTypeArgs) {
            for (const typeArg of parent.parentTypeArgs) {
              // Skip if this is a locally defined type (like state interfaces)
              if (exportedTypes.has(typeArg)) continue;

              // Skip state interface types (they end with "State" and are locally defined)
              if (typeArg.endsWith('State')) continue;

              // Try to find the type in allImports to get the correct path
              const typeImport = allImports.get(typeArg);
              if (typeImport) {
                usedImports.set(typeArg, typeImport);
              } else {
                // If not found in allImports, it might be a built-in type or defined elsewhere
                // For now, we'll skip these as they're likely already available or built-in
              }
            }
          }
        } else {
          // Use existing import info if available
          const existingImport = allImports.get(parentClassName);
          if (existingImport) {
            usedImports.set(parentClassName, existingImport);
          } else {
            // Try to resolve the parent path manually
            // This handles cases where the parent is not a view class
            const heritageType = typeRef.expression;
            if (ts.isIdentifier(heritageType)) {
              // Look for the import of this type
              let parentImportPath: string | undefined;
              for (const [typeName, importInfo] of allImports) {
                if (typeName === parentClassName) {
                  parentImportPath = importInfo.path;
                  break;
                }
              }
              if (parentImportPath) {
                usedImports.set(parentClassName, {
                  typeName: parentClassName,
                  path: parentImportPath,
                  origin: ImportOrigin.Source
                });
              }
            }
          }
        }
      }
    }

    // Only include imports that are actually used
    // Exclude the current view's state interface since it's defined in the generated file
    const currentStateInterfaceName = `${targetViewName}State`;
    usedInState.forEach(typeName => {
      const importInfo = allImports.get(typeName);
      if (importInfo && typeName !== currentStateInterfaceName) {
        usedImports.set(typeName, importInfo);
      }
    });

    // Additional import collection logic would go here...
  });

  return {
    viewName: targetViewName,
    className: viewClassName,
    isAggregate: isAggregateView,
    importFileName: viewMetadata.importFileName,
    stateFields,
    classDeclarationLocation,
    parent,
    usedImports,
    exportedTypes,
    typeParams,
    sourceAbsPath: path.resolve(fileName)
  };
}

// Check if a specific import already exists in the original file

function hasViewStructImport(originalContent: string, viewName: string): boolean {
  // Check if the specific view struct is already imported from anywhere
  const viewStructRegex = new RegExp(`import\\s*{[^}]*\\b${viewName}ViewStruct\\b[^}]*}`, 's');
  return viewStructRegex.test(originalContent);
}

// Check if a specific export already exists in the original file
function hasExportStatement(originalContent: string): boolean {
  const exportRegex = /export\s*{[^}]*\b\w+ViewStruct\b[^}]*}/;
  return exportRegex.test(originalContent);
}

// Parse and generate struct based on the interface
export function generateStructForFile(fileName: string, rootProjectPath: string, generatedFolder: string, options?: { mode?: GenerationMode, stateTypesCollector?: StateTypesCollector }) {
  const mode = options?.mode || GenerationMode.Both;


  // Use new emitter system for all modes
  const ir = buildViewIR(fileName, rootProjectPath);
  if (!ir) {
    return;
  }

  // Collect state type information if collector is provided
  if (options?.stateTypesCollector) {
    options.stateTypesCollector.collectViewState(ir);
  }

  // if (!isQuiet()) console.log('viewName', ir.viewName);

  const baseFileName = path.basename(fileName, '.ts');

  const locator = new OutputLocator({
    namespaces: { app: rootProjectPath, 'hosanna-ui': path.join(rootProjectPath, 'hosanna-ui') },
    out: { runtime: path.join(generatedFolder, 'runtime'), types: path.join(generatedFolder, 'types') }
  });

  const emitters: Emitter[] = mode === GenerationMode.Types ? [new TypesEmitter()] : [new RuntimeEmitter(), new TypesEmitter()];

  // Debug
  const globalVerbose = process.env.HOSANNA_VERBOSE;
  if (process.env.HOSANNA_GENERATE_DEBUG === '1' || globalVerbose === '1' || globalVerbose === 'true' || globalVerbose === 'yes') {
    fs.appendFileSync('/tmp/debug_gen.txt', `Using emitters: ${emitters.map(e => e.constructor.name).join(', ')}\n`);
  }

  for (const emitter of emitters) {
    const files = emitter.emit(ir, locator, { mode });
    for (const { path: filePath, contents } of files) {
      writeFileIfChanged(filePath, contents);
    }
  }

  // Update the original file with imports/exports
  const generatedFileName = path.join(generatedFolder, 'runtime', path.relative(rootProjectPath, fileName).replace(/\.ts$/, '-generated-struct.ts'));
  updateOriginalFile(fileName, generatedFileName, baseFileName, ir.viewName, rootProjectPath);
}


/**
 * Pure generator that works from a string source and returns the generated content
 * without touching the filesystem. Useful for unit testing.
 */
export function generateStructForSource(
  sourceCode: string,
  fileName: string,
  rootProjectPath: string,
  readFile?: (p: string) => string | undefined,
  fileExists?: (p: string) => boolean,
  options?: { mode?: GenerationMode }
): string | undefined {
  const ir = buildViewIR(fileName, rootProjectPath, sourceCode);
  if (!ir) {
    return undefined;
  }

  const mode = options?.mode || GenerationMode.Both;

  // For backward compatibility with tests, fall back to old behavior if file doesn't exist
  // or if mode is runtime (old default)
  if ((mode === GenerationMode.Runtime || (mode === GenerationMode.Both && !fs.existsSync(fileName)))) {
    // Use the old generateStructForSource logic for compatibility
    return generateStructForSourceLegacy(sourceCode, fileName, rootProjectPath, readFile, fileExists);
  }

  const locator = new OutputLocator({
    namespaces: { app: rootProjectPath, 'hosanna-ui': path.join(rootProjectPath, 'hosanna-ui') },
    out: { runtime: 'generated-src/runtime', types: 'generated-src/types' }
  });

  if (mode === GenerationMode.Types) {
    const typesEmitter = new TypesEmitter();
    const typesFiles = typesEmitter.emit(ir, locator, { mode: GenerationMode.Types });
    return typesFiles.map(f => f.contents).join('\n');
  } else {
    // both
    const runtimeEmitter = new RuntimeEmitter();
    const typesEmitter = new TypesEmitter();
    const runtimeFiles = runtimeEmitter.emit(ir, locator, { mode: GenerationMode.Both });
    const typesFiles = typesEmitter.emit(ir, locator, { mode: GenerationMode.Both });
    return [...runtimeFiles, ...typesFiles].map(f => f.contents).join('\n');
  }
}

// Legacy implementation for backward compatibility with tests
function generateStructForSourceLegacy(
  sourceCode: string,
  fileName: string,
  rootProjectPath: string,
  readFile?: (p: string) => string | undefined,
  fileExists?: (p: string) => boolean
): string | undefined {
  const sourceFile = ts.createSourceFile(fileName, sourceCode, ts.ScriptTarget.Latest, true);
  const imports = getImports(sourceFile);
  const baseFileName = path.basename(fileName, '.ts');
  const generatedStructs: string[] = [];
  const requiredImports = new Set<string>();
  const viewMetadata = getViewMetadata(sourceFile);
  if (!viewMetadata) {
    return undefined;
  }

  const { viewName: targetViewName, isAggregate: isAggregateView, className: viewClassName } = viewMetadata;

  ts.forEachChild(sourceFile, (node: ts.Node) => {
    const viewStateMembers: any[] = [];
    if (!ts.isClassDeclaration(node)) {
      return;
    }
    const isView = !!getDecoratorArgument(node, 'view') || !!getDecoratorArgument(node, 'aggregateView');
    if (!isView || !viewMetadata) {
      return;
    }

    // Compute generics for the view class
    const typeParams = node.typeParameters ?? [];
    const typeParamDecl = typeParams.length ? `<${typeParams.map(tp => tp.getText(sourceFile)).join(', ')}>` : '';
    const typeParamNames = typeParams.map(tp => tp.name.getText());
    const typeParamUsage = typeParamNames.length ? `<${typeParamNames.join(', ')}>` : '';

    let baseStructClass = '';
    const parentInfo = resolveParentViewStructInfo(
      node,
      sourceFile,
      imports,
      rootProjectPath,
      new Set<string>(), // exportedTypes not available in legacy code
      readFile,
      fileExists
    );

    const generatedStateInterface = StateInterfaceGenerator.generate(
      node,
      viewMetadata.viewName,
      sourceFile,
      viewStateMembers,
      parentInfo?.baseStateInterfaceName
    );

    const isViewState = true;
    if (isViewState) {
      const usesGenericsInState = (node.typeParameters?.length ?? 0) > 0 && viewStateMembers.some((m: ts.TypeElement) => {
        const t = (m as ts.PropertySignature).type;
        if (!t) return false;
        const txt = t.getText(sourceFile);
        return (node.typeParameters || []).some(tp => txt.includes(tp.name.getText(sourceFile)));
      });
      const stateInterface = `${targetViewName}State${usesGenericsInState ? typeParamUsage : ''}`;
      const structClassName = getTargetStructClassName(targetViewName);
      const generatorFunctionName = targetViewName;
      const requiredImportsMap = getImports(sourceFile);
      const usedImports = new Set<string>();
      // Ensure types used in generic parameter constraints/defaults are imported (e.g., ISGNGroup)
      for (const tp of typeParams) {
        if (tp.constraint) {
          usedImports.add(getTypeName(tp.constraint));
        }
        if (tp.default) {
          usedImports.add(getTypeName(tp.default));
        }
      }

      if (parentInfo) {
        const parentTypeArgs = parentInfo.parentTypeArgs && parentInfo.parentTypeArgs.length > 0
          ? `<${parentInfo.parentTypeArgs.join(', ')}>`
          : `<${stateInterface}>`;
        baseStructClass = `_${parentInfo.baseStructClassName}${parentTypeArgs}`;
        usedImports.add(parentInfo.baseStructClassName);
        usedImports.add(`_${parentInfo.baseStructClassName}`);
        usedImports.add(parentInfo.baseStateInterfaceName);
        // Use structImportPath for struct classes, stateImportPath for state interface
        imports.set(parentInfo.baseStructClassName, parentInfo.structImportPath);
        imports.set(`_${parentInfo.baseStructClassName}`, parentInfo.structImportPath);
        imports.set(parentInfo.baseStateInterfaceName, parentInfo.stateImportPath);
      } else {
        baseStructClass = `ViewStruct<${stateInterface}>`;
      }

      const structMethods = viewStateMembers.map((member: ts.TypeElement) => {
        const memberName = (member.name as ts.Identifier).getText();
        const memberType = getMemberType(member as any, sourceFile);
        return `  ${memberName}(${memberName}: ${memberType}) {\n    this.state.${memberName} = ${memberName};\n    return this;\n  }`;
      });

      requiredImportsMap.forEach((value, key) => requiredImports.add(key));

      viewStateMembers.forEach((member: ts.TypeElement) => {
        const memberType = (member as ts.PropertySignature).type;
        if (memberType) {
          if (ts.isUnionTypeNode(memberType)) {
            memberType.types.forEach((type) => {
              const typeName = type.getText().replace(/<.*>/, '');
              if (requiredImports.has(typeName)) {
                usedImports.add(typeName);
              }
            });
          } else if (ts.isIntersectionTypeNode(memberType)) {
            memberType.types.forEach((type) => {
              const typeName = type.getText().replace(/<.*>/, '');
              if (requiredImports.has(typeName)) {
                usedImports.add(typeName);
              }
            });
          } else if (ts.isArrayTypeNode(memberType)) {
            const elementType = memberType.elementType;
            if (ts.isTypeReferenceNode(elementType)) {
              const typeName = elementType.getText().replace(/<.*>/, '');
              if (requiredImports.has(typeName)) {
                usedImports.add(typeName);
              }
            }
          } else if (ts.isTypeReferenceNode(memberType)) {
            const typeName = memberType.typeName.getText();
            if (requiredImports.has(typeName)) {
              usedImports.add(typeName);
            }
            if (memberType.typeArguments) {
              memberType.typeArguments.forEach((typeArg) => {
                const baseArgName = getTypeName(typeArg);
                if (requiredImports.has(baseArgName)) {
                  usedImports.add(baseArgName);
                }
              });
            }
          } else if (ts.isFunctionTypeNode(memberType)) {
            memberType.parameters.forEach((param) => {
              if (param.type) {
                const paramTypeName = getTypeName(param.type);
                if (requiredImports.has(paramTypeName)) {
                  usedImports.add(paramTypeName);
                }
              }
            });
            if (memberType.type) {
              const returnTypeName = getTypeName(memberType.type);
              if (requiredImports.has(returnTypeName)) {
                usedImports.add(returnTypeName);
              }
            }
          } else {
            const typeName = getTypeName(memberType);
            if (requiredImports.has(typeName)) {
              usedImports.add(typeName);
            }
          }
        }
      });

      const relativePathToAppUtils = getRelativePath(rootProjectPath, fileName, './src/hosanna-bridge-lib/AppUtils');
      const relativePathToInstancePool = getRelativePath(rootProjectPath, fileName, './src/hosanna-ui/hosanna-api');
      const relativePathToHsStruct = getRelativePath(rootProjectPath, fileName, './src/hosanna-ui/lib/struct-decorators');
      const relativePathToViewApi = getRelativePath(rootProjectPath, fileName, './src/hosanna-ui/views/lib/view-api');
      const exportedTypes = getExportedTypes(sourceFile);
      usedImports.delete('ViewStruct');
      // Prevent duplicate lone import for ViewState; it's included in the consolidated view-api import below
      usedImports.delete('ViewState');
      imports.delete('ViewState');
      usedImports.delete('AppUtils');
      usedImports.delete('Record');
      usedImports.delete('IInstancePool');
      usedImports.delete('IReusable');
      usedImports.delete('FocusChildChangeEvent');
      usedImports.delete(viewClassName);
      imports.delete(viewClassName);
      // Remove any symbols that resolve to the same module as the consolidated view-api import
      const viewApiSymbols = new Set<string>(['FocusChildChangeEvent', 'ViewStruct', 'ViewState']);
      for (const typeName of Array.from(usedImports)) {
        const mod = imports.get(typeName);
        if (mod === relativePathToViewApi) {
          viewApiSymbols.add(typeName);
          usedImports.delete(typeName);
        }
      }
      const consolidatedViewApiImports = Array.from(viewApiSymbols).join(', ');
      // Prevent self-import of the generated state interface in its own file
      const selfStateName = `${targetViewName}State`;
      usedImports.delete(selfStateName);
      imports.delete(selfStateName);
      // Remove the view class import to avoid circular dependencies, but add it back for createHosannaView
      usedImports.delete(viewClassName);
      // Remove generic type parameters from imports (e.g., T)
      const genericParams = new Set<string>((node.typeParameters || []).map(p => p.name.getText()));
      genericParams.forEach(p => usedImports.delete(p));

      // Add view class import specifically for createHosannaView method from the source file
      const viewClassImport = `import { ${viewClassName} } from './${baseFileName}';\n`;

      let generatedStruct = `\n\n/* eslint-disable */\n${Array.from(usedImports)
        .filter((type) => !exportedTypes.has(type))
        .map((type) => `import { ${type} } from '${imports.get(type)}';`)
        .join('\n')}
${viewClassImport}import { ${consolidatedViewApiImports} } from '${relativePathToViewApi}';\nimport { AppUtils } from '${relativePathToAppUtils}';\nimport { IInstancePool, IReusable } from '${relativePathToInstancePool}';\nimport { hs_struct } from '${relativePathToHsStruct}';\n\n${Array.from(exportedTypes)
          .map((type) => `import { ${type} } from './${baseFileName}';`)
          .join('\n')}\n\nexport class _${structClassName}${typeParamDecl} extends ${baseStructClass} {\n  __viewClassName = '${viewClassName}';\n  ${structMethods.join('\n')}\n  override createHosannaView(): any {\n    const view = AppUtils.resolve<IInstancePool>('instancePool').get('${viewClassName}', ${viewClassName} as unknown as new() => IReusable);\n    return view;\n  }\n}\n\n@hs_struct("${structClassName}"${isAggregateView ? ', true' : ''})\nexport class ${structClassName}${typeParamDecl} extends _${structClassName}${typeParamUsage} {\n}\n`;

      if (isAggregateView) {
        generatedStruct += `\nexport function ${generatorFunctionName}${typeParamDecl}(children: ViewStruct<ViewState>[]) {\n  const struct = AppUtils.resolve<IInstancePool>('instancePool').get<${structClassName}${typeParamUsage}>("${structClassName}", ${structClassName} as unknown as new() => IReusable);
  struct.setState({} as any);
  return struct.children(children);
}`;
      } else {
        generatedStruct += `\n\nexport function ${generatorFunctionName}${typeParamDecl}(state?: ${stateInterface}): ${structClassName}${typeParamUsage} {\n  const struct = AppUtils.resolve<IInstancePool>('instancePool').get<${structClassName}${typeParamUsage}>("${structClassName}", ${structClassName} as unknown as new() => IReusable);
  struct.setState(state as any);
  return struct;\n}\n`;
      }

      generatedStructs.push(generatedStruct);
      generatedStructs.push(generatedStateInterface);
    }
  });

  if (generatedStructs.length > 0) {
    return generatedStructs.join('\n');
  }
  return undefined;
}

function isInterfaceViewState(heritageClauses: ts.NodeArray<ts.HeritageClause>, sourceFile: ts.SourceFile, imports: Map<string, string>): boolean {
  const parents = []; //!Do we need this???
  for (const clause of heritageClauses) {
    for (const t of clause.types) {
      if (t.expression.getText().match(/(.*)ViewState/)) {
        return true;
      }
    }
  }


  for (const clause of heritageClauses) {
    for (const t of clause.types) {
      const typeName = t.expression.getText();
      parents.push(typeName); //!Do we need this???
      if (isParentInterfaceViewState(typeName, sourceFile, imports)) {
        return true;
      }
    }
  }

  // console.info(`Could not ascertain ViewState interface for ${sourceFile.fileName}: After checking parents ${parents.join(', ')}`);
  return false;
}

function isParentInterfaceViewState(name: string, sourceFile: ts.SourceFile, imports: Map<string, string>, readFile?: (p: string) => string | undefined, fileExists?: (p: string) => boolean): boolean {
  const importPath = imports.get(name);
  if (!importPath) return false;

  const resolvedPath = path.resolve(path.dirname(sourceFile.fileName), importPath + '.ts');
  const exists = fileExists ? fileExists(resolvedPath) : fs.existsSync(resolvedPath);
  if (!exists) return false;

  const fileContent = readFile ? (readFile(resolvedPath) ?? '') : fs.readFileSync(resolvedPath, 'utf-8');
  const parentSourceFile = ts.createSourceFile(resolvedPath, fileContent, ts.ScriptTarget.Latest, true);

  let parentInterface: ts.InterfaceDeclaration | undefined;
  ts.forEachChild(parentSourceFile, (node) => {
    if (ts.isInterfaceDeclaration(node) && node.name.getText() === name) {
      parentInterface = node;
    }
  });

  if (!parentInterface) return false;

  const heritageClauses = parentInterface.heritageClauses;
  if (!heritageClauses) return false;

  return isInterfaceViewState(heritageClauses, parentSourceFile, getImports(parentSourceFile));
}


// Ensure the original file imports the generated file and exports the generated structs, only if they are missing
function updateOriginalFile(originalFileName: string, generatedFileName: string, baseFileName: string, targetViewName: string, rootProjectPath: string) {
  const originalContent = fs.readFileSync(originalFileName).toString();

  // Calculate the @hs-generated import path
  let importStatement: string;
  let importPath: string;
  try {
    // Determine if rootProjectPath ends with '/src' (test case) or is the actual project root
    const srcRoot = rootProjectPath.endsWith('/src') ? rootProjectPath : path.join(rootProjectPath, 'src');
    const relPath = path.relative(srcRoot, originalFileName).replace(/\.ts$/, '');
    // Keep the full relative path for @hs-generated imports
    importPath = `@hs-generated/${relPath}-generated-struct`;

    // Import statements to be added if missing - with eslint ignore for programmatic use
    importStatement = `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\n` +
      `import { ${targetViewName}ViewStruct, ${targetViewName} } from '${importPath}';\n` +
      `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\n` +
      `import type { ${targetViewName}State } from '${importPath}';\n`;
  } catch {
    // Fallback to old import format if path calculation fails
    importPath = `./${path.basename(generatedFileName, '.ts')}`;
    importStatement = `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\n` +
      `import { ${targetViewName}ViewStruct, ${targetViewName} } from '${importPath}';\n` +
      `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\n` +
      `import type { ${targetViewName}State } from '${importPath}';\n`;
  }

  // Export statement to be added if missing
  const exportStatement = `export { ${targetViewName}ViewStruct, ${targetViewName} };\n`;

  let updatedContent = originalContent;

  // Add export only if it doesn't already exist
  if (!hasExportStatement(originalContent)) {
    updatedContent = exportStatement + updatedContent;
  }

  // Replace old relative imports with new @hs-generated imports
  const oldImportRegex = new RegExp(`import\\s*{[^}]*\\b\\w+ViewStruct\\b[^}]*}\\s*from\\s*['"]\\./${path.basename(generatedFileName, '.ts')}['"];`, 'g');
  updatedContent = updatedContent.replace(oldImportRegex, (match) => {
    // Replace the old import with the new split format
    return `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\n` +
      `import { ${targetViewName}ViewStruct, ${targetViewName} } from '${importPath}';\n` +
      `// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\n` +
      `import type { ${targetViewName}State } from '${importPath}';`;
  });

  // Keep @hs-generated imports as they are now (with full paths including namespaces)

  // Add import at the top if the specific view struct is not already imported
  if (!hasViewStructImport(updatedContent, targetViewName)) {
    updatedContent = importStatement + updatedContent;
  }


  // Update the original file only if changes were made
  if (updatedContent !== originalContent) {
    fs.writeFileSync(originalFileName, updatedContent);
  }
}

export function getViewMetadata(sourceFile: ts.SourceFile): IGeneratedViewMetadata | undefined {
  let metadata: IGeneratedViewMetadata | undefined;

  ts.forEachChild(sourceFile, (node) => {
    if (ts.isClassDeclaration(node)) {
      const className = node.name?.getText() ?? 'UnknownClass';

      // Check for @view
      const viewDecoratorArg = getDecoratorArgument(node, 'view');
      if (viewDecoratorArg) {
        if (!metadata) {
          metadata = {
            viewName: viewDecoratorArg,
            className,
            isAggregate: false,
            importFileName: './' + path.basename(sourceFile.fileName, '.ts'), // <-- Add this
          };
        } else {
          throw new Error(`Multiple @view/@aggregateView decorators found in ${sourceFile.fileName}. Only one is allowed.`);
        }
      }

      // Check for @aggregateView
      const aggregateViewDecoratorArg = getDecoratorArgument(node, 'aggregateView');
      if (aggregateViewDecoratorArg) {
        if (!metadata) {
          metadata = {
            viewName: aggregateViewDecoratorArg,
            className,
            isAggregate: true,
            importFileName: './' + path.basename(sourceFile.fileName, '.ts'), // <-- Add this
          };
        } else {
          throw new Error(`Multiple @view/@aggregateView decorators found in ${sourceFile.fileName}. Only one is allowed.`);
        }
      }
    }
  });

  return metadata;
}

function getDecoratorArgument(node: ts.Node, decoratorName: string): string | null {
  const decorator = (node as any)?.modifiers?.find((modifier: any) => {
    return (
      ts.isDecorator(modifier) &&
      ts.isCallExpression(modifier?.expression) && (modifier?.expression?.expression as any)?.text === decoratorName);
  });

  if (decorator && ts.isCallExpression(decorator?.expression)) {
    const decoratorExpression = decorator.expression;
    return (decoratorExpression.arguments[0] as any)?.text || null;
  }
  return null;
}

function getExportedTypes(sourceFile: ts.SourceFile): Set<string> {
  const exportTypes = new Set<string>();

  ts.forEachChild(sourceFile, (node: ts.Node) => {
    if ((ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) && node.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)) {
      const exportName = node.name.getText();
      exportTypes.add(exportName);
    }
  });

  return exportTypes;
}

export function containsHosannaView(filePath: string): boolean {
  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const viewRegex = /^\s*@(view|aggregateView)\(['"].*['"]\)/m;
  return viewRegex.test(fileContent);
}

function getTargetStructClassName(targetViewName: string) {
  if (!targetViewName) {
    return 'ViewStruct';
  }
  if (targetViewName.endsWith('State')) {
    targetViewName = targetViewName.replace('State', 'ViewStruct');
  }

  return `${targetViewName}ViewStruct`;
}

function getTypeName(typeNode: ts.TypeNode): string {
  if (ts.isTypeReferenceNode(typeNode)) {
    return typeNode.typeName.getText().replace(/<.*>/, '');
  } else if (ts.isIdentifier(typeNode)) {
    return typeNode.text;
  } else {
    return typeNode.getText().replace(/<.*>/, '');
  }
}

function getMemberType(member: ts.PropertySignature | ts.PropertyDeclaration, sourceFile: ts.SourceFile): string {
  if (member.type) {
    return member.type.getFullText(sourceFile).trim();
  }
  const initializer = (member as any).initializer as ts.Expression | undefined;
  if (!initializer) return 'any';
  switch (initializer.kind) {
    case ts.SyntaxKind.StringLiteral:
      return 'string';
    case ts.SyntaxKind.NumericLiteral:
      return 'number';
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
      return 'boolean';
    case ts.SyntaxKind.ArrayLiteralExpression:
      return 'any[]';
    case ts.SyntaxKind.ObjectLiteralExpression:
      return 'Record<string, any>';
    default:
      return 'any';
  }
}

/**
 * Extracts the default value from a TypeScript initializer expression.
 * Returns the JavaScript value or undefined if not extractable.
 */
function extractDefaultValue(initializer: ts.Expression, sourceFile: ts.SourceFile): any {
  switch (initializer.kind) {
    case ts.SyntaxKind.StringLiteral:
      return (initializer as ts.StringLiteral).text;
    case ts.SyntaxKind.NumericLiteral:
      return parseFloat((initializer as ts.NumericLiteral).text);
    case ts.SyntaxKind.TrueKeyword:
      return true;
    case ts.SyntaxKind.FalseKeyword:
      return false;
    case ts.SyntaxKind.NullKeyword:
      return null;
    case ts.SyntaxKind.UndefinedKeyword:
      return undefined;
    case ts.SyntaxKind.ArrayLiteralExpression:
      return [];
    case ts.SyntaxKind.ObjectLiteralExpression:
      return {};
    default:
      // For complex expressions, try to get the text representation
      // This handles cases like function calls, template strings, etc.
      // const text = initializer.getText(sourceFile);
      // Return undefined for complex expressions that can't be serialized
      return undefined;
  }
}


interface ParentStructInfo {
  baseStateInterfaceName: string;
  baseStructClassName: string;
  structImportPath: string; // Path to import struct classes (from source file)
  stateImportPath: string;  // Path to import state interface (from generated file)
  sourceFilePath: string;   // Absolute path to the parent source file
}

/**
 * Attempts to find the parent view's struct class and state interface,
 * and resolves the relative path for import.
 */
function resolveParentViewStructInfo(
  classNode: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
  imports: Map<string, string> | Map<string, ImportInfo>,
  rootProjectPath: string,
  exportedTypes: Set<string>,
  readFile?: (p: string) => string | undefined,
  fileExists?: (p: string) => boolean
): ParentStructInfo | undefined {
  // Recursively resolve the inheritance chain to find the correct base state interface
  function findBaseStateInterface(
    currentClassNode: ts.ClassDeclaration,
    currentSourceFile: ts.SourceFile,
    visitedFiles: Set<string> = new Set()
  ): ParentStructInfo | undefined {
    // Prevent infinite loops in case of circular inheritance
    if (visitedFiles.has(currentSourceFile.fileName)) {
      return undefined;
    }
    visitedFiles.add(currentSourceFile.fileName);

    const heritage = currentClassNode.heritageClauses?.find(h => h.token === ts.SyntaxKind.ExtendsKeyword);
    const typeRef = heritage?.types[0];
    if (!typeRef || !ts.isExpressionWithTypeArguments(typeRef)) return undefined;

    const expr = typeRef.expression;
    const parentName = ts.isIdentifier(expr) ? expr.text : undefined;
    if (!parentName) return undefined;

    // Check if parent exists in imports
    if (!imports.has(parentName)) {
      return undefined;
    }

    // Extract the concrete type arguments from the parent class instantiation
    const parentTypeArgs = typeRef.typeArguments?.map(arg => arg.getText(sourceFile)) || [];

    // Look up the file the parent view was defined in
    const importValue = imports.get(parentName)!;
    const importPath = typeof importValue === 'string' ? importValue : importValue.path;
    let resolvedPath: string;
    if (importPath.startsWith('@hs-src/')) {
      // Resolve @hs-src alias: @hs-src/path -> rootProjectPath/path.ts
      const relativePath = importPath.substring('@hs-src/'.length);
      resolvedPath = path.resolve(rootProjectPath, relativePath + '.ts');
    } else {
      // Handle relative imports as before
      resolvedPath = path.resolve(path.dirname(currentSourceFile.fileName), importPath + '.ts');
    }
    const exists = fileExists ? fileExists(resolvedPath) : fs.existsSync(resolvedPath);
    if (!exists) {
      return undefined;
    }

    const parentContent = readFile ? (readFile(resolvedPath) ?? '') : fs.readFileSync(resolvedPath, 'utf-8');
    const parentSourceFile = ts.createSourceFile(resolvedPath, parentContent, ts.ScriptTarget.Latest, true);
    const parentMetadata = getViewMetadata(parentSourceFile);

    if (!parentMetadata) return undefined;

    // Check if this parent class has its own parent (recursively)
    const parentClassNode = parentSourceFile.statements.find(s => ts.isClassDeclaration(s) && s.name?.text === parentName) as ts.ClassDeclaration;
    if (parentClassNode) {
      const grandParentInfo = findBaseStateInterface(parentClassNode, parentSourceFile, visitedFiles);
      if (grandParentInfo) {
        // Return the grandparent info - we want the root base state interface
        return grandParentInfo;
      }
    }

    // If no grandparent or it's not a view, use this parent as the base
    const baseViewName = parentMetadata.viewName;
    const baseStructClassName = `${baseViewName}ViewStruct`;
    const baseStateInterfaceName = `${baseViewName}State`;

    // Path to the parent source file (for struct classes)
    let structImportPath = getRelativePath(rootProjectPath, sourceFile.fileName, resolvedPath);
    if (!structImportPath.startsWith('.')) {
      structImportPath = './' + structImportPath;
    }

    // Path to the parent generated file (for state interface)
    let stateImportPath = getRelativePath(rootProjectPath, sourceFile.fileName, resolvedPath.replace(/\.ts$/, '-generated-struct'));
    if (!stateImportPath.startsWith('.')) {
      stateImportPath = './' + stateImportPath;
    }

    return {
      baseStateInterfaceName,
      baseStructClassName,
      structImportPath,
      stateImportPath,
      sourceFilePath: resolvedPath,
      parentTypeArgs,
    };
  }

  return findBaseStateInterface(classNode, sourceFile);
}
