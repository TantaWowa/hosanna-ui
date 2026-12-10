"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CancellationTokenSource = exports.CompletionItem = exports.CompletionItemKind = exports.CompletionTriggerKind = exports.SnippetString = exports.TextLine = exports.Location = exports.Uri = exports.Range = exports.Position = exports.languages = exports.window = exports.commands = exports.workspace = void 0;
// Minimal vscode mock sufficient for tests in this repo
const events_1 = require("events");
exports.workspace = {
    workspaceFolders: [{
            name: 'ws',
            uri: { fsPath: process.cwd(), path: process.cwd().replace(/\\/g, '/'), toString() { return this.path; } },
            index: 0,
        }],
    fs: {
        async readFile(uri) {
            const { promises: fs } = await import('fs');
            return fs.readFile(typeof uri === 'string' ? uri : (uri.fsPath || uri.path));
        },
        async writeFile(uri, data) {
            const { promises: fs } = await import('fs');
            return fs.writeFile(typeof uri === 'string' ? uri : (uri.fsPath || uri.path), data);
        },
        async createDirectory(uri) {
            const { promises: fs } = await import('fs');
            return fs.mkdir(typeof uri === 'string' ? uri : (uri.fsPath || uri.path), { recursive: true });
        },
    },
    async openTextDocument(arg) {
        const content = typeof arg === 'object' && 'content' in arg ? String(arg.content) : '';
        const language = typeof arg === 'object' && 'language' in arg ? String(arg.language) : 'plaintext';
        const uri = typeof arg === 'object' && 'uri' in arg ? arg.uri : { fsPath: '', path: '', toString() { return this.path; } };
        return createTextDocument(uri, content, language);
    },
    getWorkspaceFolder(uri) {
        const folders = exports.workspace.workspaceFolders;
        if (!folders || folders.length === 0)
            return undefined;
        return folders[0];
    },
    createFileSystemWatcher() {
        const emitter = new events_1.EventEmitter();
        return {
            onDidChange: (cb) => emitter.on('change', cb),
            onDidCreate: (cb) => emitter.on('create', cb),
            onDidDelete: (cb) => emitter.on('delete', cb),
            dispose() { emitter.removeAllListeners(); },
        };
    },
};
exports.commands = {
    async executeCommand(_cmd, _arg) {
        // For our tests, only document symbols are requested; return simple structure when passed a mock doc
        if (_cmd === 'vscode.executeDocumentSymbolProvider' && _arg && _arg._mockSymbols) {
            return _arg._mockSymbols;
        }
        return undefined;
    },
};
exports.window = {
    showInformationMessage: (..._args) => void 0,
};
exports.languages = {};
class Position {
    line;
    character;
    constructor(line, character) {
        this.line = line;
        this.character = character;
    }
}
exports.Position = Position;
class Range {
    start;
    startChar;
    endLine;
    endChar;
    constructor(start, startChar, endLine, endChar) {
        this.start = start;
        this.startChar = startChar;
        this.endLine = endLine;
        this.endChar = endChar;
        if (start instanceof Position && typeof startChar === 'number' && typeof endLine === 'number' && typeof endChar === 'number') {
            this.start = start;
            this.end = new Position(endLine, endChar);
        }
        else if (typeof start === 'number' && typeof startChar === 'number' && typeof endLine === 'number' && typeof endChar === 'number') {
            this.start = new Position(start, startChar);
            this.end = new Position(endLine, endChar);
        }
    }
}
exports.Range = Range;
class Uri {
    path;
    constructor(path) {
        this.path = path;
    }
    static joinPath(base, ...paths) {
        const p = [typeof base === 'string' ? base : base.path, ...paths].join('/');
        return new Uri(p);
    }
    get fsPath() { return this.path; }
    toString() { return this.path; }
}
exports.Uri = Uri;
class Location {
    uri;
    range;
    constructor(uri, range) {
        this.uri = uri;
        this.range = range;
    }
}
exports.Location = Location;
class TextLine {
    text;
    constructor(text) {
        this.text = text;
    }
}
exports.TextLine = TextLine;
class SnippetString {
    value;
    constructor(value) {
        this.value = value;
    }
}
exports.SnippetString = SnippetString;
var CompletionTriggerKind;
(function (CompletionTriggerKind) {
    CompletionTriggerKind[CompletionTriggerKind["Invoke"] = 0] = "Invoke";
})(CompletionTriggerKind = exports.CompletionTriggerKind || (exports.CompletionTriggerKind = {}));
var CompletionItemKind;
(function (CompletionItemKind) {
    CompletionItemKind[CompletionItemKind["Property"] = 10] = "Property";
})(CompletionItemKind = exports.CompletionItemKind || (exports.CompletionItemKind = {}));
class CompletionItem {
    label;
    kind;
    insertText;
    detail;
    range;
    constructor(label, kind) {
        this.label = label;
        this.kind = kind;
    }
}
exports.CompletionItem = CompletionItem;
function createTextDocument(uri, content, language) {
    const lines = content.split(/\r?\n/);
    return {
        uri,
        languageId: language,
        getText() { return content; },
        positionAt(offset) {
            let acc = 0;
            for (let i = 0; i < lines.length; i++) {
                const lineLen = lines[i].length + (i < lines.length - 1 ? 1 : 0);
                if (acc + lineLen > offset)
                    return new Position(i, offset - acc);
                acc += lineLen;
            }
            return new Position(lines.length - 1, lines[lines.length - 1].length);
        },
        lineAt(line) { return new TextLine(lines[line] ?? ''); },
        getWordRangeAtPosition(_pos, _re) { return undefined; },
    };
}
exports.CancellationTokenSource = class {
    token = {};
};
//# sourceMappingURL=vitest.vscode.mock.js.map