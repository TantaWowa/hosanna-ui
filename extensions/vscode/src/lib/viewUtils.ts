import * as vscode from 'vscode';
import * as fs from 'fs';

export interface IViewInfo {
  path: string;
  viewName: string;
  structName: string;
  viewClassName: string;
  stateName: string;
  isGeneric: boolean;
}

export async function gatherHosannaViews(rootFolder: string): Promise<IViewInfo[]> {
  const viewInfos: IViewInfo[] = [];
  const files = await vscode.workspace.findFiles('**/*.ts', '**/node_modules/**');
  const viewRegex = /@view\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/;
  const classRegex = /export\s+class\s+(\w+)(<[^>]+>)?/;
  const stateRegex = /extends\s+\w+<(\w+)>/;

  for (const file of files) {
    const filePath = file.fsPath;
    let content: string;
    try {
      content = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }
    const viewMatch = content.match(viewRegex);
    if (viewMatch) {
      const viewName = viewMatch[1];
      const classMatch = content.match(classRegex);
      const stateMatch = content.match(stateRegex);
      // Detect if the class is generic by checking for <...> after class name
      const isGeneric = !!(classMatch && classMatch[2]);
      const viewClassName = classMatch ? classMatch[1] : '';
      const stateName = stateMatch ? stateMatch[1] : '';
      viewInfos.push({
        path: filePath,
        viewName,
        structName: 'ViewStruct',
        viewClassName,
        stateName,
        isGeneric
      });
    }
  }
  return viewInfos;
}
