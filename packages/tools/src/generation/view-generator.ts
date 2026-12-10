import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';

function prompt(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

export async function generateView(rootFolder: string) {
  const viewName = await prompt('Enter view name (e.g. Button): ');
  const targetFolder = await prompt('Enter target folder relative to rootFolder (e.g. views/controls): ');

  const viewClassName = `${viewName}View`;
  const stateInterfaceName = `${viewName}State`;
  const viewFilePath = path.resolve(rootFolder, targetFolder, `${viewName}.ts`);

  const relativePathToLib = path.relative(path.dirname(viewFilePath), path.resolve(rootFolder, 'hosanna-ui/lib'));
  const relativePathToViewsLib = path.relative(path.dirname(viewFilePath), path.resolve(rootFolder, 'hosanna-ui/views/lib'));
  const content = `
import { layoutState, state, view } from '${relativePathToLib}/decorators';
import { BaseView } from '${relativePathToViewsLib}/BaseView';
import { ViewState, ViewStruct } from '${relativePathToViewsLib}/view-api';

@view('${viewName}')
export class ${viewClassName} extends BaseView<${stateInterfaceName}> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [];
  }
}
  `;

  const outputDir = path.dirname(viewFilePath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  fs.writeFileSync(viewFilePath, content.trim());
  console.info(`View ${viewName} created at ${viewFilePath}`);
}
