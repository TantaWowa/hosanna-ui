import * as vscode from 'vscode';
import { loadSourceMaps, getOriginalPosition, getRokuPosition, areSourceMapsLoaded, hasSourceMapForFile } from './sourceMapUtils';

export class TranspiledCodeNavigator {
  private buildFolder: string;
  private context: vscode.ExtensionContext;
  private isSyncEnabled: boolean = false;
  private debounceTimeout: NodeJS.Timeout | null = null;
  private decorationType: vscode.TextEditorDecorationType | null = null;
  private previousEditor: vscode.TextEditor | null = null;
  private ignoreWhiteSpaceInSelections: boolean = true;
  private syncStatusBarItem: vscode.StatusBarItem;
  private activeEditorChangeListener: vscode.Disposable | null = null;
  private editorSelectionChangeListener: vscode.Disposable | null = null;

  constructor(buildFolder: string | undefined, context: vscode.ExtensionContext) {
    this.context = context;
    this.buildFolder = buildFolder || '';
    this.ignoreWhiteSpaceInSelections = vscode.workspace.getConfiguration().get('transpiledCodeNavigator.ignoreWhiteSpaceInSelections', true);
    this.syncStatusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.updateSyncStatusBar();
    this.syncStatusBarItem.show();
  }

  async loadSourceMapsIfNotLoaded(silent = false) {
    const activeFilePath = this.getActiveFilePath();
    const loadedMapsDoNotCoverActiveFile = activeFilePath ? !hasSourceMapForFile(activeFilePath) : false;

    if (!areSourceMapsLoaded() || loadedMapsDoNotCoverActiveFile) {
      await loadSourceMaps(this.buildFolder, {
        forceReload: areSourceMapsLoaded() && loadedMapsDoNotCoverActiveFile,
        silent,
        hintFilePath: activeFilePath
      });
    }
  }

  async reloadSourceMaps() {
    await loadSourceMaps(this.buildFolder, {
      forceReload: true,
      hintFilePath: this.getActiveFilePath()
    });
  }

  private getActiveFilePath(): string | undefined {
    const document = vscode.window.activeTextEditor?.document;
    return document?.uri?.fsPath || document?.fileName;
  }

  async navigateToSource(filePath: string, startLine: number, startColumn: number, endLine: number, endColumn: number, setFocus: boolean = true, preferredColumn: vscode.ViewColumn = vscode.ViewColumn.Two) {
    const openEditor = vscode.window.visibleTextEditors.find(editor => editor.document.uri.fsPath === filePath);
    let editor: vscode.TextEditor;

    if (openEditor) {
      editor = openEditor;
      await vscode.window.showTextDocument(editor.document, {
        viewColumn: editor.viewColumn,
        preserveFocus: !setFocus,
        preview: false
      });
    } else {
      const document = await vscode.workspace.openTextDocument(filePath);
      const viewColumn = filePath.endsWith('.brs') ? vscode.ViewColumn.One : vscode.ViewColumn.Two;
      editor = await vscode.window.showTextDocument(document, {
        viewColumn: viewColumn,
        preserveFocus: !setFocus,
        preview: false
      });
    }

    const startPosition = new vscode.Position(startLine, startColumn);
    const endPosition = new vscode.Position(endLine, endColumn);

    if (this.ignoreWhiteSpaceInSelections) {
      const document = editor.document;
      const startLineText = document.lineAt(startLine).text;
      const endLineText = document.lineAt(endLine).text;

      startColumn = startLineText.search(/\S|$/);
      endColumn = endLineText.search(/\S|$/);
    }

    editor.selection = new vscode.Selection(startPosition, endPosition);
    editor.revealRange(new vscode.Range(startPosition, endPosition), vscode.TextEditorRevealType.Default);

    // Remove previous decoration if any
    if (this.previousEditor && this.decorationType) {
      this.previousEditor.setDecorations(this.decorationType, []);
    }

    // Add line indicator decoration
    this.decorationType = vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: 'rgba(162, 27, 149, 0.61)'
    });
    editor.setDecorations(this.decorationType, [new vscode.Range(startPosition, endPosition)]);

    this.previousEditor = editor;

    await this.fixEditorGroups(vscode.window.activeTextEditor, editor);
  }

  async fixEditorGroups(sourceEditor: vscode.TextEditor | undefined, targetEditor: vscode.TextEditor) {
    const editorGroups = vscode.window.tabGroups.all;
    if (editorGroups.length < 2) {
      const viewColumn = targetEditor.document.fileName.endsWith('.brs') ? vscode.ViewColumn.One : vscode.ViewColumn.Two;
      await vscode.commands.executeCommand('vscode.open', targetEditor.document.uri, { viewColumn: viewColumn });
    } else {
      const sourceGroup = editorGroups.find(group => group.activeTab?.input instanceof vscode.TabInputText && group.activeTab.input.uri.toString() === sourceEditor?.document.uri.toString());
      const targetGroup = editorGroups.find(group => group.activeTab?.input instanceof vscode.TabInputText && group.activeTab.input.uri.toString() === targetEditor.document.uri.toString());
      if (sourceGroup && targetGroup && sourceGroup !== targetGroup) {
        // Do nothing if the source and target are already in different groups
      } else if (sourceGroup && !targetGroup) {
        const viewColumn = targetEditor.document.fileName.endsWith('.brs') ? vscode.ViewColumn.One : vscode.ViewColumn.Two;
        await vscode.commands.executeCommand('vscode.open', targetEditor.document.uri, { viewColumn: viewColumn });
      }
    }
  }

  async navigateToSourceCode(setFocus: boolean = true, preferredColumn: vscode.ViewColumn = vscode.ViewColumn.Two) {
    await this.loadSourceMapsIfNotLoaded();

    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      vscode.window.showErrorMessage('No active editor found.');
      return;
    }

    const currentFilePath = activeEditor.document.fileName;
    const selection = activeEditor.selection;
    let start = selection.start;
    let end = selection.end;

    if (this.ignoreWhiteSpaceInSelections) {
      const startLineText = activeEditor.document.lineAt(start.line).text;
      const endLineText = activeEditor.document.lineAt(end.line).text;

      start = new vscode.Position(start.line, startLineText.search(/\S|$/));
      end = new vscode.Position(end.line, endLineText.search(/\S|$/));
    }

    try {
      console.log(`Navigating from ${currentFilePath} [${start.line}, ${start.character}] to [${end.line}, ${end.character}]`);

      const originalStartPosition = await getOriginalPosition(currentFilePath, start.line, start.character);
      const originalEndPosition = await getOriginalPosition(currentFilePath, end.line, end.character);

      console.log('Original Start Position:', originalStartPosition);
      console.log('Original End Position:', originalEndPosition);

      if (!originalStartPosition || !originalStartPosition.source || !originalEndPosition || !originalEndPosition.source) {
        vscode.window.showErrorMessage('Original source not found in the source map.');
        return;
      }

      const sourceFilePath = originalStartPosition.source;
      const sourceStartLine = originalStartPosition.originalLine ? originalStartPosition.originalLine - 1 : 0;
      const sourceStartColumn = originalStartPosition.originalColumn || 0;
      const sourceEndLine = originalEndPosition.originalLine ? originalEndPosition.originalLine - 1 : 0;
      const sourceEndColumn = originalEndPosition.originalColumn || 0;

      console.log(`Navigating to ${sourceFilePath} [${sourceStartLine}, ${sourceStartColumn}] to [${sourceEndLine}, ${sourceEndColumn}]`);

      await this.navigateToSource(sourceFilePath, sourceStartLine, sourceStartColumn, sourceEndLine, sourceEndColumn, setFocus);
    } catch (error: any) {
      vscode.window.showErrorMessage('Error navigating to source code: ' + error.message);
    }
  }

  async navigateToTranspiledCode(setFocus: boolean = true) {
    await this.loadSourceMapsIfNotLoaded();

    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      vscode.window.showErrorMessage('No active editor found.');
      return;
    }

    const currentFilePath = activeEditor.document.fileName;
    const selection = activeEditor.selection;
    let start = selection.start;
    let end = selection.end;

    if (this.ignoreWhiteSpaceInSelections) {
      const startLineText = activeEditor.document.lineAt(start.line).text;
      const endLineText = activeEditor.document.lineAt(end.line).text;

      start = new vscode.Position(start.line, startLineText.search(/\S|$/));
      end = new vscode.Position(end.line, endLineText.search(/\S|$/));
    }

    try {
      const rokuStartPosition = await getRokuPosition(currentFilePath, start.line, start.character);
      const rokuEndPosition = await getRokuPosition(currentFilePath, end.line, end.character);
      if (!rokuStartPosition || !rokuStartPosition.source || !rokuEndPosition || !rokuEndPosition.source) {
        vscode.window.showErrorMessage('Roku position not found in the source map.');
        return;
      }

      const transpiledFilePath = rokuStartPosition.source;
      const transpiledStartLine = rokuStartPosition.originalLine ? rokuStartPosition.originalLine - 1 : 0;
      const transpiledStartColumn = rokuStartPosition.originalColumn || 0;
      const transpiledEndLine = rokuEndPosition.originalLine ? rokuEndPosition.originalLine - 1 : 0;
      const transpiledEndColumn = rokuEndPosition.originalColumn || 0;

      // await this.navigateToSource(currentFilePath, start.line, start.character, end.line, end.character, setFocus, vscode.ViewColumn.One);
      await this.navigateToSource(transpiledFilePath, transpiledStartLine, transpiledStartColumn, transpiledEndLine, transpiledEndColumn, setFocus, vscode.ViewColumn.Two);
    } catch (error: any) {
      vscode.window.showErrorMessage('Error navigating to transpiled code: ' + error.message);
    }
  }

  async navigateToRokuCode() {
    // Implementation for navigating to Roku code
    vscode.window.showInformationMessage('Navigating to Roku code...');
    await this.navigateToTranspiledCode();
  }

  toggleTranspiledCodeSync() {
    this.isSyncEnabled = !this.isSyncEnabled;
    vscode.window.showInformationMessage(`Transpiled code sync ${this.isSyncEnabled ? 'enabled' : 'disabled'}.`);
    this.updateSyncStatusBar();

    if (this.isSyncEnabled) {
      this.activeEditorChangeListener = vscode.window.onDidChangeActiveTextEditor(this.handleActiveEditorChange, this, this.context.subscriptions);
      this.editorSelectionChangeListener = vscode.window.onDidChangeTextEditorSelection(this.handleEditorChange, this, this.context.subscriptions);
    } else {
      this.debounceTimeout && clearTimeout(this.debounceTimeout);
      if (this.previousEditor && this.decorationType) {
        this.previousEditor.setDecorations(this.decorationType, []);
      }
      this.activeEditorChangeListener?.dispose();
      this.editorSelectionChangeListener?.dispose();
    }
  }

  toggleIgnoreWhiteSpaceInSelections() {
    this.ignoreWhiteSpaceInSelections = !this.ignoreWhiteSpaceInSelections;
    vscode.workspace.getConfiguration().update('transpiledCodeNavigator.ignoreWhiteSpaceInSelections', this.ignoreWhiteSpaceInSelections, vscode.ConfigurationTarget.Global);
    vscode.window.showInformationMessage(`Ignore white space in selections ${this.ignoreWhiteSpaceInSelections ? 'enabled' : 'disabled'}.`);
  }

  private updateSyncStatusBar() {
    this.syncStatusBarItem.text = `Source Map Sync: ${this.isSyncEnabled ? 'On' : 'Off'}`;
    this.syncStatusBarItem.tooltip = `Click to ${this.isSyncEnabled ? 'disable' : 'enable'} source map sync`;
    this.syncStatusBarItem.command = 'vsc-hosanna-ui.toggleTranspiledCodeSync';
  }

  private handleActiveEditorChange(editor: vscode.TextEditor | undefined) {
    if (!editor || !editor.document) {
      return;
    }

    if (this.debounceTimeout) {
      clearTimeout(this.debounceTimeout);
    }

    this.debounceTimeout = setTimeout(async () => {
      if (!editor.document.isDirty && editor === vscode.window.activeTextEditor) {
        const filePath = editor.document.fileName;
        if (filePath.endsWith('.brs')) {
          await this.navigateToSourceCode(false);
        } else {
          await this.navigateToTranspiledCode(false);
        }
      }
    }, 300);
  }

  private handleEditorChange(event: vscode.TextEditorSelectionChangeEvent) {
    const editor = event.textEditor;
    if (!editor || !editor.document) {
      return;
    }

    if (this.debounceTimeout) {
      clearTimeout(this.debounceTimeout);
    }

    this.debounceTimeout = setTimeout(async () => {
      if (!editor.document.isDirty && editor === vscode.window.activeTextEditor) {
        const filePath = editor.document.fileName;
        if (filePath.endsWith('.brs')) {
          await this.navigateToSourceCode(false);
        } else if (filePath.endsWith('.ts')) {
          // Do not navigate when the file is a TypeScript file
          await this.navigateToTranspiledCode(false);
        }
      }
    }, 300);
  }
}
