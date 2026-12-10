import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { gatherHosannaViews, IViewInfo } from './lib/viewUtils';

export async function createView(rootFolder: string, selectedUri?: vscode.Uri) {
  // Prompt for view name
  let viewName: string | undefined;
  while (true) {
    viewName = await vscode.window.showInputBox({
      prompt: 'Enter view name (e.g. Button)',
      placeHolder: 'Button'
    });
    if (!viewName || !viewName.trim()) {
      vscode.window.showErrorMessage('View name is required.');
      return;
    }
    if (viewName.trim().toLowerCase() === 'view') {
      vscode.window.showErrorMessage('The name "View" is not allowed.');
      continue;
    }
    break;
  }

  // Gather base classes: default + discovered
  const discoveredViews = await gatherHosannaViews(rootFolder);
  const BASE_CLASSES_EXTENDED = [
    { label: 'BaseView', importPath: path.join(rootFolder, 'hosanna-ui/views/lib/BaseView'), isDefault: true, isGeneric: true },
    ...discoveredViews.map(v => ({
      label: v.viewClassName || v.viewName,
      importPath: v.path,
      isDefault: false,
      isGeneric: v.isGeneric
    }))
  ];

  // Prompt for base class
  const baseClassPick = await vscode.window.showQuickPick(
    BASE_CLASSES_EXTENDED.map(b => ({
      label: b.label,
      description: b.isDefault ? 'hosanna-ui/views/lib/BaseView' : b.importPath
    })),
    { placeHolder: 'Select base class to extend' }
  );
  if (!baseClassPick) {
    vscode.window.showErrorMessage('Base class selection is required.');
    return;
  }
  const baseClassName = baseClassPick.label;
  const baseClassInfo = BASE_CLASSES_EXTENDED.find(b => b.label === baseClassName);

  // Validate extended view
  if (!baseClassInfo) {
    vscode.window.showErrorMessage('Selected base class is not valid.');
    return;
  }

  // Determine target folder from selection
  let targetFolder: string;
  if (selectedUri && selectedUri.fsPath) {
    if (fs.lstatSync(selectedUri.fsPath).isDirectory()) {
      targetFolder = path.relative(rootFolder, selectedUri.fsPath);
    } else {
      targetFolder = path.relative(rootFolder, path.dirname(selectedUri.fsPath));
    }
  } else {
    vscode.window.showErrorMessage('No folder or file selected. Please select a folder or file in the explorer.');
    return;
  }

  // Compose file/class names
  const viewClassName = `${viewName}View`;
  const stateInterfaceName = `${viewName}State`;
  const viewFilePath = path.resolve(rootFolder, targetFolder, `${viewName}.ts`);

  // Calculate correct relative import paths for hosanna-ui
  function relImport(from: string, to: string) {
    let rel = path.relative(path.dirname(from), to).replace(/\\/g, '/');
    // Always use at least one leading dot (./ or ../)
    if (!rel.startsWith('.')) {
      rel = './' + rel;
    }
    // Remove one directory level if the file is in src/client1/test (or any src/*/*)
    // This fixes the "one off" issue for src/client1/test/...
    // But the real fix is: the relative path should be from the generated file to hosanna-ui, not from rootFolder
    return rel.replace(/\.ts$/, '');
  }

  // Find hosanna-ui root by searching upwards from the generated file's directory
  function findHosannaUiRoot(startDir: string): string | undefined {
    let dir = startDir;
    while (dir !== path.dirname(dir)) {
      const candidate = path.join(dir, 'hosanna-ui');
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        return dir; // Return the directory containing hosanna-ui
      }
      dir = path.dirname(dir);
    }
    return undefined;
  }

  const hosannaUiRoot = findHosannaUiRoot(path.resolve(rootFolder, targetFolder));
  if (!hosannaUiRoot) {
    vscode.window.showErrorMessage('Could not locate hosanna-ui directory.');
    return;
  }

  // Use @hs-src paths for hosanna-ui imports
  const decoratorsImport = '@hs-src/hosanna-ui/lib/decorators';
  const viewApiImport = '@hs-src/hosanna-ui/views/lib/view-api';

  // Base class import path
  let baseClassImportPath: string;
  if (baseClassInfo) {
    if (baseClassInfo.isDefault) {
      baseClassImportPath = '@hs-src/hosanna-ui/views/lib/BaseView';
    } else {
      // Check if the base class is within hosanna-ui directory
      if (baseClassInfo.importPath.startsWith(hosannaUiRoot + path.sep) || baseClassInfo.importPath.startsWith(hosannaUiRoot + '/')) {
        // Convert to @hs-src path
        const relativeToHosannaUi = path.relative(hosannaUiRoot, baseClassInfo.importPath).replace(/\\/g, '/');
        baseClassImportPath = `@hs-src/${relativeToHosannaUi.replace(/\.ts$/, '')}`;
      } else {
        // Use relative import for non-hosanna-ui paths
        baseClassImportPath = relImport(viewFilePath, baseClassInfo.importPath);
      }
    }
  } else {
    vscode.window.showErrorMessage('Could not resolve base class import path.');
    return;
  }

  // Use generic only if the base class is generic
  const extendsClause = baseClassInfo && baseClassInfo.isGeneric
    ? `${baseClassName}<${stateInterfaceName}>`
    : baseClassName;

  // Generate generated struct import path (remove src/ prefix if present)
  const cleanTargetFolder = targetFolder.startsWith('src/') ? targetFolder.substring(4) : targetFolder;
  const generatedStructImportPath = `@hs-generated/${cleanTargetFolder}/${viewName}-generated-struct`;

  // Generate file content
  const content = `
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ${viewName}ViewStruct, ${viewName} } from '${generatedStructImportPath}';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ${viewName}State } from '${generatedStructImportPath}';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ${baseClassName} } from '${baseClassImportPath}';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
export { ${viewName}ViewStruct, ${viewName}, ${viewClassName} };

@view('${viewName}')
export class ${viewClassName} extends ${extendsClause} {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [];
  }
}
  `;

  // Ensure output directory exists
  const outputDir = path.dirname(viewFilePath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Write file
  fs.writeFileSync(viewFilePath, content.trim());
  vscode.window.showInformationMessage(`View ${viewName} created at ${viewFilePath}`);

  // Optionally open the new file
  const doc = await vscode.workspace.openTextDocument(viewFilePath);
  vscode.window.showTextDocument(doc);
}
