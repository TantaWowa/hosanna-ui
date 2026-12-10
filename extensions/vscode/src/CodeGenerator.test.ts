import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { createView } from './CodeGenerator';
import { gatherHosannaViews } from './lib/viewUtils';

// Mock modules
vi.mock('vscode');
vi.mock('fs');
vi.mock('path');
vi.mock('./lib/viewUtils');

describe('CodeGenerator - createView', () => {
  const mockRootFolder = '/test/workspace';
  const mockUri = { fsPath: '/test/workspace/src/components' };

  beforeEach(() => {
    vi.clearAllMocks();

    // Default path mocks
    (path.relative as any).mockImplementation((from: string, to: string) => {
      if (from === mockRootFolder && to === '/test/workspace/src/components') {
        return 'src/components';
      }
      // Simple mock implementation for relative paths
      if (to.startsWith(from)) {
        return to.substring(from.length + 1); // +1 for the separator
      }
      return to;
    });

    (path.resolve as any).mockImplementation((...args: string[]) => {
      return args.join('/');
    });

    (path.dirname as any).mockImplementation((p: string) => {
      return p.split('/').slice(0, -1).join('/');
    });

    (path.join as any).mockImplementation((...args: string[]) => {
      return args.join('/');
    });

    // Default fs mocks
    (fs.lstatSync as any).mockReturnValue({
      isDirectory: () => true,
    });
    (fs.statSync as any).mockReturnValue({
      isDirectory: () => true,
    });

    (fs.existsSync as any).mockReturnValue(true);
    (fs.mkdirSync as any).mockImplementation(() => {});
    (fs.writeFileSync as any).mockImplementation(() => {});
    (fs.readFileSync as any).mockReturnValue('');

    // Default vscode mocks
    (vscode.workspace.findFiles as any).mockResolvedValue([]);
    (vscode.workspace.openTextDocument as any).mockResolvedValue({});

    // Mock gatherHosannaViews to return empty array by default
    (gatherHosannaViews as any).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('view name input validation', () => {
    it('shows error when view name is empty', async () => {
      (vscode.window.showInputBox as any).mockResolvedValueOnce('');
      (vscode.window.showErrorMessage as any).mockResolvedValueOnce(undefined);

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showInputBox).toHaveBeenCalledWith({
        prompt: 'Enter view name (e.g. Button)',
        placeHolder: 'Button'
      });
      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('View name is required.');
    });

    it('shows error when view name is "view"', async () => {
      (vscode.window.showInputBox as any)
        .mockResolvedValueOnce('view')
        .mockResolvedValueOnce(''); // Second call returns empty to exit

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('The name "View" is not allowed.');
    });

    it('continues when valid view name is provided', async () => {
      (vscode.window.showInputBox as any).mockResolvedValueOnce('MyButton');
      (vscode.window.showQuickPick as any).mockResolvedValueOnce(null); // Cancel base class selection

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showInputBox).toHaveBeenCalledWith({
        prompt: 'Enter view name (e.g. Button)',
        placeHolder: 'Button'
      });
      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('Base class selection is required.');
    });
  });

  describe('base class selection', () => {
    beforeEach(() => {
      (vscode.window.showInputBox as any).mockResolvedValue('MyButton');
    });

    it('shows error when base class selection is cancelled', async () => {
      (vscode.window.showQuickPick as any).mockResolvedValueOnce(null);

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('Base class selection is required.');
    });

    it('provides default BaseView option when no discovered views', async () => {
      (vscode.window.showQuickPick as any).mockResolvedValueOnce({
        label: 'BaseView',
        description: 'hosanna-ui/views/lib/BaseView'
      });

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showQuickPick).toHaveBeenCalledWith([
        {
          label: 'BaseView',
          description: 'hosanna-ui/views/lib/BaseView'
        }
      ], {
        placeHolder: 'Select base class to extend'
      });
    });

    it('includes discovered views in base class options', async () => {
      (gatherHosannaViews as any).mockResolvedValue([
        {
          path: '/test/workspace/src/views/CustomView.ts',
          viewName: 'CustomView',
          structName: 'ViewStruct',
          viewClassName: 'CustomView',
          stateName: 'CustomState',
          isGeneric: true
        }
      ]);

      (vscode.window.showQuickPick as any).mockResolvedValueOnce({
        label: 'CustomView',
        description: '/test/workspace/src/views/CustomView.ts'
      });

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showQuickPick).toHaveBeenCalledWith([
        {
          label: 'BaseView',
          description: 'hosanna-ui/views/lib/BaseView'
        },
        {
          label: 'CustomView',
          description: '/test/workspace/src/views/CustomView.ts'
        }
      ], {
        placeHolder: 'Select base class to extend'
      });
    });
  });

  describe('target folder determination', () => {
    beforeEach(() => {
      (vscode.window.showInputBox as any).mockResolvedValue('MyButton');
      (vscode.window.showQuickPick as any).mockResolvedValue({
        label: 'BaseView',
        description: 'hosanna-ui/views/lib/BaseView'
      });
    });

    it('uses directory path when selectedUri is a directory', async () => {
      (fs.lstatSync as any).mockReturnValue({
        isDirectory: () => true
      });

      await createView(mockRootFolder, mockUri as any);

      expect(path.relative).toHaveBeenCalledWith(mockRootFolder, mockUri.fsPath);
    });

    it('uses parent directory when selectedUri is a file', async () => {
      (fs.lstatSync as any).mockReturnValue({
        isDirectory: () => false
      });

      await createView(mockRootFolder, mockUri as any);

      expect(path.dirname).toHaveBeenCalledWith(mockUri.fsPath);
      expect(path.relative).toHaveBeenCalledWith(mockRootFolder, path.dirname(mockUri.fsPath));
    });

    it('shows error when no folder or file is selected', async () => {
      await createView(mockRootFolder, undefined);

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('No folder or file selected. Please select a folder or file in the explorer.');
    });
  });

  describe('hosanna-ui root detection', () => {
    beforeEach(() => {
      (vscode.window.showInputBox as any).mockResolvedValue('MyButton');
      (vscode.window.showQuickPick as any).mockResolvedValue({
        label: 'BaseView',
        description: 'hosanna-ui/views/lib/BaseView'
      });
    });

    it('finds hosanna-ui directory in workspace', async () => {
      (fs.existsSync as any).mockImplementation((path: string) => {
        return path.includes('hosanna-ui');
      });

      await createView(mockRootFolder, mockUri as any);

      // Should have searched for hosanna-ui directory
      expect(fs.existsSync).toHaveBeenCalledWith(expect.stringContaining('hosanna-ui'));
    });

    it('shows error when hosanna-ui directory is not found', async () => {
      (fs.existsSync as any).mockReturnValue(false);

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('Could not locate hosanna-ui directory.');
    });
  });

  describe('file generation', () => {
    beforeEach(() => {
      (vscode.window.showInputBox as any).mockResolvedValue('MyButton');
      (vscode.window.showQuickPick as any).mockResolvedValue({
        label: 'BaseView',
        description: 'hosanna-ui/views/lib/BaseView'
      });
      (fs.existsSync as any).mockImplementation((path: string) => {
        return path.includes('hosanna-ui');
      });
    });

    it('generates correct file content with generated struct imports', async () => {
      const expectedContent = `
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MyButtonViewStruct, MyButton } from '@hs-generated/components/MyButton-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { MyButtonState } from '@hs-generated/components/MyButton-generated-struct';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
export { MyButtonViewStruct, MyButton, MyButtonView };

@view('MyButton')
export class MyButtonView extends BaseView<MyButtonState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [];
  }
}
`;

      await createView(mockRootFolder, mockUri as any);

      expect(fs.writeFileSync).toHaveBeenCalledWith(
        '/test/workspace/src/components/MyButton.ts',
        expectedContent.trim()
      );
    });

    it('creates output directory if it does not exist', async () => {
      (fs.existsSync as any).mockImplementation((path: string) => {
        // hosanna-ui exists, but output directory doesn't
        return path.includes('hosanna-ui') && !path.includes('/test/workspace/src/components');
      });

      await createView(mockRootFolder, mockUri as any);

      expect(fs.mkdirSync).toHaveBeenCalledWith('/test/workspace/src/components', { recursive: true });
    });

    it('generates correct content for generic base classes', async () => {
      (gatherHosannaViews as any).mockResolvedValue([
        {
          path: '/test/workspace/src/views/CustomView.ts',
          viewName: 'CustomView',
          structName: 'ViewStruct',
          viewClassName: 'CustomView',
          stateName: 'CustomState',
          isGeneric: true
        }
      ]);

      (vscode.window.showQuickPick as any).mockResolvedValueOnce({
        label: 'CustomView',
        description: '/test/workspace/src/views/CustomView.ts'
      });

      await createView(mockRootFolder, mockUri as any);

      const writeCall = (fs.writeFileSync as any).mock.calls[0];
      const generatedContent = writeCall[1];

      expect(generatedContent).toContain('extends CustomView<MyButtonState>');
    });

    it('generates correct content for non-generic base classes', async () => {
      (gatherHosannaViews as any).mockResolvedValue([
        {
          path: '/test/workspace/src/views/CustomView.ts',
          viewName: 'CustomView',
          structName: 'ViewStruct',
          viewClassName: 'CustomView',
          stateName: 'CustomState',
          isGeneric: false
        }
      ]);

      (vscode.window.showQuickPick as any).mockResolvedValueOnce({
        label: 'CustomView',
        description: '/test/workspace/src/views/CustomView.ts'
      });

      await createView(mockRootFolder, mockUri as any);

      const writeCall = (fs.writeFileSync as any).mock.calls[0];
      const generatedContent = writeCall[1];

      expect(generatedContent).toContain('extends CustomView');
      expect(generatedContent).not.toContain('extends CustomView<MyButtonState>');
    });

    it('uses @hs-src alias for base classes within hosanna-ui directory', async () => {
      (fs.existsSync as any).mockImplementation((path: string) => {
        return path === '/test/workspace/hosanna-ui';
      });

      (gatherHosannaViews as any).mockResolvedValue([
        {
          path: '/test/workspace/hosanna-ui/views/dialogs/DialogView.ts',
          viewName: 'DialogView',
          structName: 'ViewStruct',
          viewClassName: 'DialogView',
          stateName: 'DialogState',
          isGeneric: false
        }
      ]);

      (vscode.window.showQuickPick as any).mockResolvedValueOnce({
        label: 'DialogView',
        description: '/test/workspace/hosanna-ui/views/dialogs/DialogView.ts'
      });

      await createView(mockRootFolder, mockUri as any);

      const writeCall = (fs.writeFileSync as any).mock.calls[0];
      const generatedContent = writeCall[1];

      expect(generatedContent).toContain(`import { DialogView } from '@hs-src/hosanna-ui/views/dialogs/DialogView';`);
      expect(generatedContent).toContain('extends DialogView');
    });

    it('shows success message and opens the created file', async () => {
      const mockDoc = { uri: { fsPath: '/test/workspace/src/components/MyButton.ts' } };
      (vscode.workspace.openTextDocument as any).mockResolvedValue(mockDoc);

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith('View MyButton created at /test/workspace/src/components/MyButton.ts');
      expect(vscode.workspace.openTextDocument).toHaveBeenCalledWith('/test/workspace/src/components/MyButton.ts');
      expect(vscode.window.showTextDocument).toHaveBeenCalledWith(mockDoc);
    });
  });

  describe('error handling', () => {
    it('handles invalid base class info gracefully', async () => {
      (vscode.window.showInputBox as any).mockResolvedValue('MyButton');
      (vscode.window.showQuickPick as any).mockResolvedValue({
        label: 'InvalidBase',
        description: 'some/path'
      });

      // Mock the BASE_CLASSES_EXTENDED.find to return undefined
      (gatherHosannaViews as any).mockResolvedValue([]);

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('Selected base class is not valid.');
    });

    it('handles missing base class import path gracefully', async () => {
      (vscode.window.showInputBox as any).mockResolvedValue('MyButton');
      (vscode.window.showQuickPick as any).mockResolvedValue({
        label: 'BaseView',
        description: 'hosanna-ui/views/lib/BaseView',
        isDefault: true
      });

      (fs.existsSync as any).mockReturnValue(false); // No hosanna-ui directory

      await createView(mockRootFolder, mockUri as any);

      expect(vscode.window.showErrorMessage).toHaveBeenCalledWith('Could not locate hosanna-ui directory.');
    });
  });
});
