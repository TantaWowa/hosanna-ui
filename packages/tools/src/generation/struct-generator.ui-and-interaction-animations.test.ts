import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { generateStructForFile, GenerationMode } from './struct-generator';
import { ChangeType, handleFileChange } from './generation-utils';

const projectRoot = path.resolve(process.cwd(), 'tmp-test-project');
const srcRoot = path.join(projectRoot, 'src');

function write(filePath: string, contents: string) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, contents, 'utf8');
}

describe('struct-generator: ui-and-interaction-animations', () => {
  const fileRel = 'app/examples/ui-and-interaction-animations.ts';
  const fileAbs = path.join(srcRoot, fileRel);

  beforeEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('does not trigger extra reloads for unchanged view factories or reflection after a text edit', () => {
    const out = path.join(projectRoot, 'src-generated');
    const source = (text: string) => `@view('Banner')
export class BannerView extends BaseView<BannerState> {
  title() { return '${text}'; }
}`;
    const file = path.join(srcRoot, 'Banner.ts');
    write(file, source('before'));
    handleFileChange(file, ChangeType.Add, srcRoot, { generatedFolder: out });
    const factory = path.join(out, 'runtime/Banner-generated-struct.ts');
    const reflection = path.join(out, 'reflection/state-types.ts');
    for (const output of [factory, reflection]) fs.utimesSync(output, 1, 1);
    write(file, fs.readFileSync(file, 'utf8').replace('before', 'after'));
    handleFileChange(file, ChangeType.Change, srcRoot, { generatedFolder: out });
    for (const output of [factory, reflection]) expect(fs.statSync(output).mtimeMs).toBe(1000);
  });

  it('adds correct import/export with proper casing for UiAndInteractionAnimations', () => {
    const content = `import { view } from '../../../hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '../../../hosanna-ui/views/lib/view-api';
import { Spacer } from '../../../hosanna-ui/views/groups/Spacer';
import { BaseExampleScreenView } from '../../rigs/BaseExampleScreen';
import { VGroup } from '../../../hosanna-ui/views/groups/VGroup';
import { AnimatedRectangle, AnimatedRectangleView } from '../../rigs/animation/AnimatedRectangle';
import { Button } from '../../../hosanna-ui/views/controls/Button';

@view('UiAndInteractionAnimations')
export class UiAndInteractionAnimationsView extends BaseExampleScreenView<UiAndInteractionAnimationsState> {
  protected getViews(): ViewStruct<ViewState>[] { return []; }
}
`;

    write(fileAbs, content);

    // minimal sdk paths used by generator for relative imports
    write(path.join(srcRoot, 'hosanna-bridge-lib/AppUtils.ts'), 'export class AppUtils { static resolve<T>(_k:string){ return { get: ()=>({ setState(){} }) } as any } }');
    write(path.join(srcRoot, 'hosanna-ui/hosanna-api.ts'), 'export interface IInstancePool {}');
    write(path.join(srcRoot, 'hosanna-ui/lib/struct-decorators.ts'), 'export function hs_struct(_: string){ return (c:any)=>c; }');
    write(path.join(srcRoot, 'hosanna-ui/views/lib/view-api.ts'), 'export interface ViewState{}; export class ViewStruct<T>{ setState(_:any){} }');

    // Run generator with runtime mode
    generateStructForFile(fileAbs, srcRoot, path.join(srcRoot, 'generated'), { mode: GenerationMode.Runtime });

    const updated = fs.readFileSync(fileAbs, 'utf8');
    const expectedImport = "// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\nimport { UiAndInteractionAnimationsViewStruct, UiAndInteractionAnimations } from '@hs-generated/app/examples/ui-and-interaction-animations-generated-struct';\n// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\nimport type { UiAndInteractionAnimationsState } from '@hs-generated/app/examples/ui-and-interaction-animations-generated-struct';";
    const expectedExport = 'export { UiAndInteractionAnimationsViewStruct, UiAndInteractionAnimations };';

    // Verify the import and export were injected at the top and with correct identifiers
    expect(updated.startsWith(expectedImport + '\n' + expectedExport + '\n')).toBe(true);

    const generatedFolder = path.join(srcRoot, 'generated');
    const relativePath = path.relative(srcRoot, fileAbs);
    // With the new system, files go under runtime/ with namespace directory structure preserved
    const rel = relativePath.replace(/\.ts$/, '');
    const dir = path.dirname(rel);
    const base = path.basename(rel);
    const generatedFile = path.resolve(generatedFolder, 'runtime', dir, `${base}-generated-struct.ts`);
    expect(fs.existsSync(generatedFile)).toBe(true);
  });

  it('updates old relative imports to @hosanna-generated format', () => {
    const content = `import { UiAndInteractionAnimationsViewStruct, UiAndInteractionAnimations, UiAndInteractionAnimationsState } from './ui-and-interaction-animations-generated-struct';

import { view } from '../../../hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '../../../hosanna-ui/views/lib/view-api';

@view('UiAndInteractionAnimations')
export class UiAndInteractionAnimationsView extends ViewStruct<UiAndInteractionAnimationsState> {
  protected getViews(): ViewStruct<ViewState>[] { return []; }
}
`;

    write(fileAbs, content);

    // minimal sdk paths used by generator for relative imports
    write(path.join(srcRoot, 'hosanna-bridge-lib/AppUtils.ts'), 'export class AppUtils { static resolve<T>(_k:string){ return { get: ()=>({ setState(){} }) } as any } }');
    write(path.join(srcRoot, 'hosanna-ui/hosanna-api.ts'), 'export interface IInstancePool {}');
    write(path.join(srcRoot, 'hosanna-ui/lib/struct-decorators.ts'), 'export function hs_struct(_: string){ return (c:any)=>c; }');
    write(path.join(srcRoot, 'hosanna-ui/views/lib/view-api.ts'), 'export interface ViewState{}; export class ViewStruct<T>{ setState(_:any){} }');

    // Run generator with runtime mode
    generateStructForFile(fileAbs, srcRoot, path.join(srcRoot, 'generated'), { mode: GenerationMode.Runtime });

    const updated = fs.readFileSync(fileAbs, 'utf8');

    // The old import should be updated to use @hs-generated with split imports
    expect(updated).toContain("// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\nimport { UiAndInteractionAnimationsViewStruct, UiAndInteractionAnimations } from '@hs-generated/app/examples/ui-and-interaction-animations-generated-struct';\n// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports\nimport type { UiAndInteractionAnimationsState } from '@hs-generated/app/examples/ui-and-interaction-animations-generated-struct';");

    // The old relative import should not be present
    expect(updated).not.toContain("import { UiAndInteractionAnimationsViewStruct, UiAndInteractionAnimations, UiAndInteractionAnimationsState } from './ui-and-interaction-animations-generated-struct';");
  });
});


