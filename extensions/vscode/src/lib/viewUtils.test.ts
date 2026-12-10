import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as vscode from 'vscode';
import * as fs from 'fs';
import { gatherHosannaViews, IViewInfo } from './viewUtils';

// Mock external dependencies
vi.mock('vscode');
vi.mock('fs');

describe('viewUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('gatherHosannaViews', () => {
    it('returns empty array when no files found', async () => {
      (vscode.workspace.findFiles as any).mockResolvedValue([]);

      const result = await gatherHosannaViews('/root');

      expect(result).toEqual([]);
      expect(vscode.workspace.findFiles).toHaveBeenCalledWith('**/*.ts', '**/node_modules/**');
    });

    it('parses view files correctly', async () => {
      const mockUri1 = { fsPath: '/root/views/Button.ts' };
      const mockUri2 = { fsPath: '/root/views/Label.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri1, mockUri2]);

      // Mock file reading for Button.ts
      (fs.readFileSync as any)
        .mockReturnValueOnce(`
        import { BaseView } from './BaseView';

        @view('Button')
        export class ButtonView<ButtonState> extends BaseView<ButtonState> {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
        `)
        .mockReturnValueOnce(`
        import { BaseView } from './BaseView';

        @view('Label')
        export class LabelView extends BaseView {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
        `);

      const result = await gatherHosannaViews('/root');

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        path: '/root/views/Button.ts',
        viewName: 'Button',
        structName: 'ViewStruct',
        viewClassName: 'ButtonView',
        stateName: 'ButtonState',
        isGeneric: true
      });
      expect(result[1]).toEqual({
        path: '/root/views/Label.ts',
        viewName: 'Label',
        structName: 'ViewStruct',
        viewClassName: 'LabelView',
        stateName: '',
        isGeneric: false
      });
    });

    it('filters out files without @view decorator', async () => {
      const mockUri = { fsPath: '/root/views/Plain.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri]);

      // Mock file reading - no @view decorator
      (fs.readFileSync as any).mockReturnValue(`
        import { BaseView } from './BaseView';

        export class PlainView extends BaseView {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
      `);

      const result = await gatherHosannaViews('/root');

      expect(result).toEqual([]);
    });

    it('handles files that cannot be read', async () => {
      const mockUri = { fsPath: '/root/views/Broken.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri]);

      // Mock file read failure
      (fs.readFileSync as any).mockImplementation(() => {
        throw new Error('File not found');
      });

      const result = await gatherHosannaViews('/root');

      expect(result).toEqual([]);
    });

    it('correctly identifies generic and non-generic classes', async () => {
      const mockUri1 = { fsPath: '/root/views/Generic.ts' };
      const mockUri2 = { fsPath: '/root/views/NonGeneric.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri1, mockUri2]);

      (fs.readFileSync as any)
        .mockReturnValueOnce(`
        import { BaseView } from './BaseView';

        @view('Generic')
        export class GenericView<GenericState> extends BaseView<GenericState> {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
        `)
        .mockReturnValueOnce(`
        import { BaseView } from './BaseView';

        @view('NonGeneric')
        export class NonGenericView extends BaseView {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
        `);

      const result = await gatherHosannaViews('/root');

      expect(result).toHaveLength(2);
      expect(result[0].isGeneric).toBe(true);
      expect(result[0].stateName).toBe('GenericState');
      expect(result[1].isGeneric).toBe(false);
      expect(result[1].stateName).toBe('');
    });

    it('only finds first view decorator in files with multiple decorators', async () => {
      const mockUri = { fsPath: '/root/views/Multiple.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri]);

      (fs.readFileSync as any).mockReturnValue(`
        import { BaseView } from './BaseView';

        @view('First')
        export class FirstView<FirstState> extends BaseView<FirstState> {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }

        @view('Second')
        export class SecondView extends BaseView {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
      `);

      const result = await gatherHosannaViews('/root');

      expect(result).toHaveLength(1);
      expect(result[0].viewName).toBe('First');
      expect(result[0].isGeneric).toBe(true);
    });

    it('extracts correct class names', async () => {
      const mockUri = { fsPath: '/root/views/Custom.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri]);

      (fs.readFileSync as any).mockReturnValue(`
        import { BaseView } from './BaseView';

        @view('MyCustomView')
        export class MyCustomViewClass extends BaseView<CustomState> {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
      `);

      const result = await gatherHosannaViews('/root');

      expect(result).toHaveLength(1);
      expect(result[0].viewName).toBe('MyCustomView');
      expect(result[0].viewClassName).toBe('MyCustomViewClass');
      expect(result[0].stateName).toBe('CustomState');
    });

    it('handles malformed view decorators gracefully', async () => {
      const mockUri = { fsPath: '/root/views/Malformed.ts' };

      (vscode.workspace.findFiles as any).mockResolvedValue([mockUri]);

      (fs.readFileSync as any).mockReturnValue(`
        import { BaseView } from './BaseView';

        @view()
        export class EmptyView extends BaseView {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }

        @view("Unquoted")
        export class UnquotedView extends BaseView {
          protected override getViews(): ViewStruct<ViewState>[] {
            return [];
          }
        }
      `);

      const result = await gatherHosannaViews('/root');

      expect(result).toHaveLength(1);
      expect(result[0].viewName).toBe('Unquoted');
    });
  });
});
