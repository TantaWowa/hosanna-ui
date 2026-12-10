// Minimal vscode mock sufficient for tests in this repo
import { EventEmitter } from 'events';
import { tmpdir } from 'node:os';
import { afterAll, vi } from 'vitest';

// Tests write app configuration and assets. Give each isolated test module its
// own workspace so repeated runs cannot change the source checkout or each other.
const nativeFs = await vi.importActual<typeof import('node:fs')>('node:fs');
const nativePath = await vi.importActual<typeof import('node:path')>('node:path');
const testWorkspace = nativeFs.mkdtempSync(nativePath.join(tmpdir(), 'hosanna-vscode-workspace-'));
afterAll(() => nativeFs.rmSync(testWorkspace, { recursive: true, force: true }));

export type Thenable<T> = Promise<T>;

const configurationState: Record<string, any> = {
  'vsc-hosanna-ui': {
    buildFolder: 'src/components',
    propRegex: "(title|text|name|placeholderText|placeholder|message)\\s*[:=]\\s*(\"[^\"]*\"|'[^']*'|`[^`]*`)",
    jsonFilePath: './assets/meta/style.config.json',
    jsonSection: 'translations.en',
    keyPrefix: "this.translate('{{locale.",
    keySuffix: "}}')",
    switchToJsonFile: false,
    excludeDiagnosticsGlobs: [],
  },
};

const configEmitter = new EventEmitter();

export const workspace = {
  workspaceFolders: [{
    name: 'ws',
    uri: { fsPath: testWorkspace, path: testWorkspace.replace(/\\/g, '/'), toString() { return this.path; } },
    index: 0,
  }],
  fs: {
    async readFile(uri: any) {
      const { promises: fs } = await import('fs');
      return fs.readFile(typeof uri === 'string' ? uri : (uri.fsPath || uri.path));
    },
    async writeFile(uri: any, data: Uint8Array) {
      const { promises: fs } = await import('fs');
      return fs.writeFile(typeof uri === 'string' ? uri : (uri.fsPath || uri.path), data);
    },
    async createDirectory(uri: any) {
      const { promises: fs } = await import('fs');
      return fs.mkdir(typeof uri === 'string' ? uri : (uri.fsPath || uri.path), { recursive: true });
    },
    async readDirectory(uri: any) {
      const { promises: fs } = await import('fs');
      const path = typeof uri === 'string' ? uri : (uri.fsPath || uri.path);
      const entries = await fs.readdir(path, { withFileTypes: true });
      return entries.map((d: any) => [d.name, d.isDirectory() ? FileType.Directory : FileType.File]);
    },
    async stat(uri: any) {
      const { promises: fs } = await import('fs');
      const path = typeof uri === 'string' ? uri : (uri.fsPath || uri.path);
      const stats = await fs.stat(path);
      return {
        type: stats.isDirectory() ? FileType.Directory : FileType.File,
        size: stats.size,
        mtime: stats.mtime.getTime(),
        ctime: stats.ctime.getTime(),
      };
    },
  },
  async openTextDocument(arg: any) {
    // Case 1: { content, language }
    if (arg && typeof arg === 'object' && 'content' in arg) {
      const content = String(arg.content ?? '');
      const language = String(arg.language ?? 'plaintext');
      const uri = arg.uri ?? { fsPath: '', path: '', toString() { return this.path; } };
      return createTextDocument(uri, content, language);
    }
    // Case 2: Uri or path string
    const path = typeof arg === 'string' ? arg : (arg && (arg.path || arg.fsPath));
    const uri = typeof arg === 'string' ? { path: arg, fsPath: arg, toString() { return this.path; } } : arg;
    const { promises: fs } = await import('fs');
    const buf = await fs.readFile(path);
    const content = buf.toString('utf8');
    const language = guessLanguageFromPath(String(path));
    return createTextDocument(uri, content, language);
  },
  getWorkspaceFolder(uri: any) {
    const folders = (workspace as any).workspaceFolders;
    if (!folders || folders.length === 0) return undefined;
    return folders[0];
  },
  __watchers: new Map<string, any>(),
  createFileSystemWatcher(globPattern: any) {
    const emitter = new EventEmitter();
    const key = typeof globPattern === 'string' ? globPattern : (globPattern?.path || globPattern?.fsPath || String(globPattern));
    (workspace as any).__watchers.set(key, emitter);
    return {
      onDidChange: (cb: any) => emitter.on('change', cb),
      onDidCreate: (cb: any) => emitter.on('create', cb),
      onDidDelete: (cb: any) => emitter.on('delete', cb),
      dispose() { emitter.removeAllListeners(); (workspace as any).__watchers.delete(key); },
    } as any;
  },
  __fireFsEvent(kind: 'change'|'create'|'delete', path: string) {
    const emitter = (workspace as any).__watchers.get(path);
    if (emitter) emitter.emit(kind);
  },
  getConfiguration(section?: string, _resource?: any) {
    const cfg = configurationState[section || ''] || {};
    return {
      get<T>(key: string, defaultValue?: T): T | undefined {
        // support nested keys via section prefix like vsc-hosanna-ui.jsonFilePath
        if (!section && key.includes('.')) {
          const [sect, k] = key.split('.', 2);
          return (configurationState[sect] && configurationState[sect][k]) as T ?? defaultValue;
        }
        return cfg[key] as T ?? defaultValue;
      },
      update<T>(key: string, value: T, _target?: any) {
        if (section) {
          configurationState[section] = configurationState[section] || {};
          configurationState[section][key] = value;
          configEmitter.emit('change', {
            affectsConfiguration: (q: string) => q === `${section}.${key}` || q === section,
          });
        } else {
          // key may be section.key
          const [sect, k] = key.split('.', 2);
          configurationState[sect] = configurationState[sect] || {};
          configurationState[sect][k] = value;
          configEmitter.emit('change', {
            affectsConfiguration: (q: string) => q === `${sect}.${k}` || q === sect,
          });
        }
        return Promise.resolve();
      },
    } as any;
  },
  onDidChangeConfiguration(listener: (e: { affectsConfiguration: (q: string) => boolean }) => any) {
    configEmitter.on('change', listener);
    return { dispose() { configEmitter.off('change', listener); } } as any;
  },
  asRelativePath(p: string) { return p; },
  async findFiles(pattern: string, exclude?: string) {
    // For tests, return empty array by default; tests can mock this if needed
    return [];
  },
};

export const commands = {
  _registered: new Map<string, Function>(),
  async executeCommand<T>(_cmd: string, _arg?: any): Promise<T> {
    // For our tests, only document symbols are requested; return simple structure when passed a mock doc
    if (_cmd === 'vscode.executeDocumentSymbolProvider' && _arg && _arg._mockSymbols) {
      return _arg._mockSymbols as unknown as T;
    }
    return undefined as unknown as T;
  },
  registerCommand(id: string, handler: Function) {
    (commands as any)._registered.set(id, handler);
    return { dispose() { (commands as any)._registered.delete(id); } } as any;
  },
};

export const window = {
  showInformationMessage: (..._args: any[]) => void 0,
  showWarningMessage: (..._args: any[]) => Promise.resolve(undefined),
  showErrorMessage: (..._args: any[]) => void 0,
  showInputBox: (..._args: any[]) => Promise.resolve(''),
  showQuickPick: (..._args: any[]) => Promise.resolve(null),
  showTextDocument: (..._args: any[]) => Promise.resolve(undefined),
  createStatusBarItem: () => ({
    text: '',
    tooltip: '',
    command: undefined,
    name: '',
    show() {},
    hide() {},
    dispose() {},
  }),
};

export const languages = {
  _hoverProvider: undefined as any,
  registerHoverProvider(_selector: any, provider: any) {
    (languages as any)._hoverProvider = provider;
    return { dispose() { (languages as any)._hoverProvider = undefined; } } as any;
  },

  createDiagnosticCollection(_name: string) {
    const store = new Map<string, any[]>();
    return {
      set(uri: any, diags: any[]) { store.set(String(uri), diags); },
      delete(uri: any) { store.delete(String(uri)); },
      dispose() { store.clear(); },
    } as any;
  },
  registerDefinitionProvider() { return { dispose() {} }; },
  registerCompletionItemProvider() { return { dispose() {} }; },
  setLanguageConfiguration() { return { dispose() {} } as any; },
} as any;

export class Position {
  constructor(public line: number, public character: number) {}
}

export class Range {
  constructor(public start: Position | number, public startChar: number | Position, public endLine?: number, public endChar?: number) {
    if (start instanceof Position && startChar instanceof Position) {
      this.start = start;
      (this as any).end = startChar;
    } else if (start instanceof Position && typeof startChar === 'number' && typeof endLine === 'number' && typeof endChar === 'number') {
      this.start = start;
      (this as any).end = new Position(endLine, endChar);
    } else if (typeof start === 'number' && typeof startChar === 'number' && typeof endLine === 'number' && typeof endChar === 'number') {
      this.start = new Position(start, startChar);
      (this as any).end = new Position(endLine, endChar);
    }
  }
}

export class Uri {
  constructor(public path: string) {}
  static joinPath(base: any, ...paths: string[]) {
    const basePath = typeof base === 'string' ? base : (base.path || base.fsPath || '');
    const p = [basePath, ...paths].join('/').replace(/\/+/g, '/');
    return new Uri(p);
  }
  static file(p: string) {
    // Normalize the path
    const normalized = p.replace(/\/+/g, '/').replace(/\/$/, '');
    return new Uri(normalized);
  }
  static parse(p: string) { return new Uri(p); }
  get fsPath() {
    // Return normalized path
    return this.path.replace(/\/+/g, '/').replace(/\/$/, '');
  }
  toString() { return this.path; }
}

export class RelativePattern {
  constructor(public base: any, public pattern: string) {}
}

export class Location {
  constructor(public uri: Uri, public range: Range) {}
}

export class TextLine { constructor(public text: string) {} }

export class SnippetString { constructor(public value: string) {} }

export class MarkdownString {
  public value = '';
  public isTrusted = false;
  appendMarkdown(md: string) { this.value += md; }
}

export class Hover {
  public contents: any[];
  constructor(content: any, public range?: any) {
    this.contents = Array.isArray(content) ? content : [content];
  }
}

export enum CompletionTriggerKind { Invoke = 0 }
export enum CompletionItemKind { Property = 10 }
export enum FileType { File = 1, Directory = 2 }
export enum StatusBarAlignment { Left = 1, Right = 2 }

export enum SymbolKind {
  Object = 18,
  Array = 17,
  String = 14,
  Number = 15,
  Boolean = 16,
  Property = 6,
}
export enum ConfigurationTarget { Global = 1, Workspace = 2, WorkspaceFolder = 3 }

export class CompletionItem {
  public insertText?: SnippetString;
  public detail?: string;
  public range?: any;
  constructor(public label: string | any, public kind?: CompletionItemKind) {}
}

export interface DocumentSymbol {
  name: string;
  selectionRange: Range;
  children?: DocumentSymbol[];
}

/** Constructable DocumentSymbol for provider tests (e.g. JsonPropertySymbolProvider) */
export class DocumentSymbol {
  constructor(
    public name: string,
    public detail: string,
    public kind: SymbolKind,
    public range: Range,
    public selectionRange: Range
  ) {}
}

function createTextDocument(uri: any, content: string, language: string) {
  const lines = content.split(/\r?\n/);
  return {
    uri,
    languageId: language,
    getText(range?: any) {
      if (!range) return content;
      try {
        const start = (this as any).offsetAt(range.start);
        const end = (this as any).offsetAt(range.end);
        return content.slice(start, end);
      } catch {
        return content;
      }
    },
    positionAt(offset: number) {
      let acc = 0;
      for (let i = 0; i < lines.length; i++) {
        const lineLen = lines[i].length + (i < lines.length - 1 ? 1 : 0);
        if (acc + lineLen > offset) return new Position(i, offset - acc);
        acc += lineLen;
      }
      return new Position(lines.length - 1, lines[lines.length - 1].length);
    },
    offsetAt(pos: Position) {
      let acc = 0;
      for (let i = 0; i < pos.line; i++) acc += (lines[i]?.length ?? 0) + 1;
      return acc + Math.min(pos.character, (lines[pos.line]?.length ?? 0));
    },
    lineAt(line: number) { return new TextLine(lines[line] ?? ''); },
    // Implement a simple regex-based range lookup used by providers
    getWordRangeAtPosition(pos: Position, re: RegExp) {
      try {
        const offset = (this as any).offsetAt(pos);
        // Ensure global flag for iterative search
        const pattern = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(content)) !== null) {
          const start = match.index;
          const end = start + match[0].length;
          if (offset >= start && offset <= end) {
            const startPos = (this as any).positionAt(start);
            const endPos = (this as any).positionAt(end);
            return new Range(startPos as any, (startPos as any).character, (endPos as any).line, (endPos as any).character);
          }
          // Prevent zero-length infinite loops
          if (pattern.lastIndex === match.index) pattern.lastIndex++;
        }
      } catch {
        // ignore
      }
      return undefined;
    },
  } as any;
}

export const CancellationTokenSource = class { token = {}; } as any;

function guessLanguageFromPath(p: string): string {
  if (p.endsWith('.json')) return 'json';
  if (p.endsWith('.ts')) return 'typescript';
  if (p.endsWith('.tsx')) return 'typescriptreact';
  if (p.endsWith('.js')) return 'javascript';
  return 'plaintext';
}

export const DiagnosticSeverity = { Error: 0, Warning: 1 } as any;
export class Diagnostic { constructor(public range: any, public message: string, public severity: any) {}; code?: number }
