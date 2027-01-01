// extension.ts
import * as vscode from 'vscode';
import { cancelFileWatcher, cleanupSourceMaps, createSourceNodes } from './sourceMapUtils';
import { StyleSupport } from './styleSupport';
import { StyleCompletionProvider } from './StyleCompletionProvider';
import { AppConfigCompletionProvider } from './AppConfigCompletionProvider';
import { StyleDefinitionProvider } from './StyleDefinitionProvider';
import { TypeScriptStyleDefinitionProvider } from './TypeScriptStyleDefinitionProvider';
import { registerHoverProvider } from './hoverProvider';
import { HosannaDiagnostics } from './HosannaDiagnostics'; // New import
import { TranspiledCodeNavigator } from './transpiledCodeNavigator';
import { createView } from './CodeGenerator';
import { GeneratedStructDefinitionProvider } from './GeneratedStructDefinitionProvider';
import { ViewFileDefinitionProvider } from './ViewFileDefinitionProvider';
import { AssetDefinitionProvider } from './AssetDefinitionProvider';
import { JsonPropertyDefinitionProvider } from './JsonPropertyDefinitionProvider';
import { JsonPropertySymbolProvider } from './JsonPropertySymbolProvider';
import { WhatsNewProvider } from './webview/WhatsNewProvider';
import { WelcomeProvider } from './webview/WelcomeProvider';
import { JsonFilter } from './JsonFilter';
import { goToSymbolInJson } from './JsonSymbolNavigation';
import { jsonParseCache } from './lib/jsonParseCache';
import { registerPreviewDebugger } from './previewDebug';
import { EnvironmentPreflight } from './EnvironmentPreflight';

let stopPreview: (() => Promise<void>) | undefined;

export async function activate(context: vscode.ExtensionContext) {
  try {
    console.log('Congratulations, your extension "vsc-hosanna-ui" is now active!');
  const styleSupport = new StyleSupport();

  const disposable = vscode.commands.registerCommand('vsc-hosanna-ui.helloWorld', () => {
    vscode.window.showInformationMessage('Hello World from vsc-hosanna-ui!');
  });

  const buildFolder = vscode.workspace.getConfiguration('vsc-hosanna-ui').get('buildFolder') as string;
  const navigator = new TranspiledCodeNavigator(buildFolder, context);
  stopPreview = registerPreviewDebugger(context);
  await navigator.loadSourceMapsIfNotLoaded(true);

  const navigateToRokuCode = vscode.commands.registerCommand('vsc-hosanna-ui.navigateToRokuCode', () => {
    navigator.navigateToRokuCode();
  });

  const navigateToSourceCode = vscode.commands.registerCommand('vsc-hosanna-ui.navigateToSourceCode', () => {
    navigator.navigateToSourceCode();
  });

  const toggleTranspiledCodeSync = vscode.commands.registerCommand('vsc-hosanna-ui.toggleTranspiledCodeSync', () => {
    navigator.toggleTranspiledCodeSync();
  });

  const toggleIgnoreWhiteSpaceInSelections = vscode.commands.registerCommand('vsc-hosanna-ui.toggleIgnoreWhiteSpaceInSelections', () => {
    navigator.toggleIgnoreWhiteSpaceInSelections();
  });

  const reloadSourceMaps = vscode.commands.registerCommand('vsc-hosanna-ui.reloadSourceMaps', async () => {
    await navigator.reloadSourceMaps();
  });

  const environmentPreflight = new EnvironmentPreflight();
  const runEnvironmentPreflight = vscode.commands.registerCommand('vsc-hosanna-ui.runEnvironmentPreflight', async () => {
    await environmentPreflight.refresh({ forceNotify: true, showHealthyMessage: true });
  });


  const processJsonStyleFiles = vscode.commands.registerCommand('vsc-hosanna-ui.processJsonStyleFiles', () => {
    styleSupport.reloadStyleMaps();
    vscode.window.showInformationMessage('Style maps reloaded successfully.');
  });

  const createComponent = vscode.commands.registerCommand('vsc-hosanna-ui.createView', async (uri?: vscode.Uri) => {
    let rootFolder: string | undefined;
    if (uri) {
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
      if (workspaceFolder) {
        rootFolder = workspaceFolder.uri.fsPath;
      }
    }
    if (!rootFolder) {
      const active = vscode.window.activeTextEditor?.document.uri;
      if (active) {
        const workspaceFolder = vscode.workspace.getWorkspaceFolder(active);
        if (workspaceFolder) {
          rootFolder = workspaceFolder.uri.fsPath;
        }
      }
    }
    if (!rootFolder && vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0) {
      rootFolder = vscode.workspace.workspaceFolders[0].uri.fsPath;
    }
    if (!rootFolder) {
      vscode.window.showErrorMessage('No workspace folder found.');
      return;
    }
    await createView(rootFolder, uri);
  });

  // Documentation and welcome commands
  const openDocumentation = vscode.commands.registerCommand('vsc-hosanna-ui.openDocumentation', () => {
    // Open the documentation as a webview panel instead of a sidebar view
    const panel = vscode.window.createWebviewPanel(
      'hosanna.documentation',
      'Hosanna UI Documentation',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [context.extensionUri]
      }
    );

    // Create the HTML content for the documentation panel

    // Get the HTML content
    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-12345'; img-src vscode-webview-resource: https:;">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Hosanna UI Documentation</title>
    <style>
        body { font-family: var(--vscode-font-family); padding: 20px; }
        .header { text-align: center; margin-bottom: 30px; }
        h1 { color: var(--vscode-textLink-foreground); }
        .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; margin: 20px 0; }
        .feature-card { background: var(--vscode-quickInput-background); border: 1px solid var(--vscode-panel-border); border-radius: 8px; padding: 20px; }
        .feature-card h3 { color: var(--vscode-textLink-foreground); }
        .footer { text-align: center; margin-top: 40px; padding-top: 20px; border-top: 1px solid var(--vscode-panel-border); }
        .links-section { text-align: center; margin: 30px 0; }
        .link-buttons { display: flex; gap: 15px; justify-content: center; flex-wrap: wrap; }
        .link-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 10px 16px; border-radius: 6px; cursor: pointer; font-size: 0.95em; transition: background-color 0.2s ease; text-decoration: none; display: inline-block; position: relative; z-index: 10; }
        .link-btn:hover { background: var(--vscode-button-hoverBackground); }

        .getting-started { margin: 30px 0; }
        .getting-started h3 { color: var(--vscode-textLink-foreground); margin-top: 25px; margin-bottom: 15px; }
        .getting-started p { margin-bottom: 15px; }
        .getting-started ul { margin-left: 20px; margin-bottom: 15px; }
        .getting-started li { margin-bottom: 8px; }

        .commands-list { margin: 20px 0; }
        .command-item { display: flex; justify-content: space-between; align-items: center; background: var(--vscode-textCodeBlock-background); padding: 12px 16px; border-radius: 6px; border: 1px solid var(--vscode-panel-border); margin-bottom: 8px; }
        .command-item code { font-family: var(--vscode-editor-font-family); font-weight: 500; background: none; padding: 0; color: var(--vscode-textPreformat-foreground); }
        .command-item span { color: var(--vscode-descriptionForeground); font-size: 0.9em; }
    </style>
</head>
<body>
    <div class="header">
        <h1>Hosanna UI Extension Documentation</h1>
        <p>Enhanced VS Code experience for Hosanna UI development</p>
    </div>

    <div class="links-section">
        <div class="link-buttons">
            <button class="link-btn" onclick="openHosannaDocs()">📚 Hosanna UI Docs</button>
            <button class="link-btn" onclick="openHosannaApi()">🔧 API Reference</button>
        </div>
    </div>

    <div class="getting-started">
        <h2>🚀 Getting Started</h2>

        <h3>📋 Available Commands</h3>
        <div class="commands-list">
            <div class="command-item">
                <code>vsc-hosanna-ui.debugInSimulator</code>
                <span>Build a file, staged channel or ZIP with HST and launch Edge</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.debugPreview</code>
                <span>Start Edge with the local URL from hst preview --debug</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.reloadPreview</code>
                <span>Rebind original breakpoints after rebuilding a local preview</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.openPreviewSource</code>
                <span>Open another original file from the running preview</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.navigateToRokuCode</code>
                <span>Navigate from TypeScript to transpiled Roku code</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.navigateToSourceCode</code>
                <span>Navigate from Roku code back to TypeScript source</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.toggleTranspiledCodeSync</code>
                <span>Toggle synchronized navigation between files</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.reloadSourceMaps</code>
                <span>Reload source maps (use after build to refresh mappings)</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.processJsonStyleFiles</code>
                <span>Reload and refresh style maps</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.createView</code>
                <span>Scaffold a new Hosanna view file</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.openDocumentation</code>
                <span>Open this documentation panel</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.showWelcome</code>
                <span>Show the welcome screen</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.openHosannaDocs</code>
                <span>Open Hosanna UI documentation</span>
            </div>
            <div class="command-item">
                <code>vsc-hosanna-ui.openHosannaApi</code>
                <span>Open Hosanna UI API reference</span>
            </div>
        </div>

        <h3>🔄 Source Mapping & Synchronization</h3>
        <p>The extension provides seamless navigation between your TypeScript source code and transpiled Roku BrightScript. When you have both files open:</p>
        <ul>
            <li><strong>F12 / Go to Definition</strong> on function calls or classes in Roku code jumps to TypeScript source</li>
            <li><strong>Navigate to Roku Code</strong> command jumps from TypeScript to corresponding Roku code</li>
            <li><strong>Synchronized Navigation</strong> can be toggled on/off in the bottom right status bar</li>
        </ul>
        <p><strong>To toggle synchronization:</strong> Look for the "🔄" icon in the bottom right corner of VS Code and click it to enable/disable synchronized navigation between source and transpiled files.</p>

        <h3>🎯 Using Style Navigation</h3>
        <p>Navigate from style references to their definitions:</p>
        <ul>
            <li>In JSON: <code>"styleKey": "~text.primary"</code> - Ctrl+click or F12 on <code>~text.primary</code></li>
            <li>In TypeScript: <code>styles.textPrimary</code> - Ctrl+click or F12 on the property</li>
            <li>Auto-completion: Type <code>~</code> in JSON strings for available styles</li>
        </ul>

        <h3>📚 Documentation & Resources</h3>
        <p>Access Hosanna UI resources:</p>
        <ul>
            <li><strong>Hosanna UI Docs</strong>: Complete framework documentation and guides</li>
            <li><strong>API Reference</strong>: Detailed API documentation for all components and functions</li>
        </ul>
    </div>

    <div class="features">
        <div class="feature-card">
            <h3>🎯 Smart Style Navigation</h3>
            <p>Go-to-definition for style keys in JSON and TypeScript files.</p>
        </div>
        <div class="feature-card">
            <h3>💡 Intelligent Completions</h3>
            <p>Auto-complete AppRegistry values with ~ prefix.</p>
        </div>
        <div class="feature-card">
            <h3>🔄 Source Synchronization</h3>
            <p>Navigate between TypeScript and Roku code.</p>
        </div>
        <div class="feature-card">
            <h3>🔍 Asset Navigation</h3>
            <p>Go-to-definition for images, fonts, and resources.</p>
        </div>
        <div class="feature-card">
            <h3>📋 Rich Hover Information</h3>
            <p>Detailed tooltips with values and examples.</p>
        </div>
        <div class="feature-card">
            <h3>🛠️ Code Diagnostics</h3>
            <p>Real-time analysis with Hosanna-specific rules.</p>
        </div>
    </div>

    <div class="footer">
        <p>Built with ❤️ by Tantawowa</p>
    </div>

    <script nonce="12345">
        const vscode = acquireVsCodeApi();

        function openHosannaDocs() {
            console.log('openHosannaDocs called');
            vscode.postMessage({
                command: 'openHosannaDocs'
            });
        }

        function openHosannaApi() {
            console.log('openHosannaApi called');
            vscode.postMessage({
                command: 'openHosannaApi'
            });
        }
    </script>
</body>
</html>`;

    panel.webview.html = htmlContent;

    panel.webview.onDidReceiveMessage(
      async (message) => {
        console.log('Received message:', message);
        switch (message.command) {
          case 'openHosannaDocs':
            console.log('Executing openHosannaDocs command');
            vscode.commands.executeCommand('vsc-hosanna-ui.openHosannaDocs');
            return;
          case 'openHosannaApi':
            console.log('Executing openHosannaApi command');
            vscode.commands.executeCommand('vsc-hosanna-ui.openHosannaApi');
            return;
          case 'openExternal':
            vscode.env.openExternal(vscode.Uri.parse(message.url));
            return;
        }
      },
      undefined,
      context.subscriptions
    );
  });

  const showWelcome = vscode.commands.registerCommand('vsc-hosanna-ui.showWelcome', () => {
    WelcomeProvider.showWelcome(context);
  });

  const openHosannaDocs = vscode.commands.registerCommand('vsc-hosanna-ui.openHosannaDocs', () => {
    vscode.env.openExternal(vscode.Uri.parse('https://tantawowa.github.io/hosanna-website/docs/introduction'));
  });

  const openHosannaApi = vscode.commands.registerCommand('vsc-hosanna-ui.openHosannaApi', () => {
    vscode.env.openExternal(vscode.Uri.parse('https://tantawowa.github.io/hosanna-website/api/modules.html'));
  });

  // JSON Filter command
  const jsonFilter = new JsonFilter();
  const filterJsonCommand = vscode.commands.registerCommand('vsc-hosanna-ui.filterJson', () => {
    jsonFilter.activate();
  });
  const goToSymbolInJsonCommand = vscode.commands.registerCommand('vsc-hosanna-ui.goToSymbolInJson', goToSymbolInJson);

  // Clear filter decorations when switching editors
  const editorChangeDisposable = vscode.window.onDidChangeActiveTextEditor((editor) => {
    // Clear filter when switching away from filtered editor
    if (editor && editor.document.languageId !== 'json' && editor.document.languageId !== 'jsonc') {
      jsonFilter.deactivate();
    }
  });

  const jsonDefinitionProvider = new StyleDefinitionProvider(styleSupport);
  const jsonPropertyDefinitionProvider = new JsonPropertyDefinitionProvider();
  const tsDefinitionProvider = new TypeScriptStyleDefinitionProvider(styleSupport);
  const styleCompletionProvider = new StyleCompletionProvider(styleSupport);
  const appConfigCompletionProvider = new AppConfigCompletionProvider();
  const jsonDefinitionDisposable = vscode.languages.registerDefinitionProvider({ language: 'json' }, jsonDefinitionProvider);
  const jsoncDefinitionDisposable = vscode.languages.registerDefinitionProvider({ language: 'jsonc' }, jsonDefinitionProvider);
  const jsonPropertyDefinitionDisposable = vscode.languages.registerDefinitionProvider({ language: 'json' }, jsonPropertyDefinitionProvider);
  const jsoncPropertyDefinitionDisposable = vscode.languages.registerDefinitionProvider({ language: 'jsonc' }, jsonPropertyDefinitionProvider);
  const jsonPropertySymbolProvider = new JsonPropertySymbolProvider();
  const jsonPropertySymbolDisposable = vscode.languages.registerDocumentSymbolProvider({ language: 'json' }, jsonPropertySymbolProvider);
  const jsoncPropertySymbolDisposable = vscode.languages.registerDocumentSymbolProvider({ language: 'jsonc' }, jsonPropertySymbolProvider);
  const tsDefinitionDisposable = vscode.languages.registerDefinitionProvider({ language: 'typescript' }, tsDefinitionProvider);
  const tsxDefinitionDisposable = vscode.languages.registerDefinitionProvider({ language: 'typescriptreact' }, tsDefinitionProvider);
  const assetDefinitionDisposable = vscode.languages.registerDefinitionProvider(
    [{ language: 'typescript' }, { language: 'typescriptreact' }, { language: 'javascript' }, { language: 'javascriptreact' }, { language: 'json' }, { language: 'jsonc' }],
    new AssetDefinitionProvider()
  );
  const jsonCompletionDisposable = vscode.languages.registerCompletionItemProvider({ language: 'json' }, styleCompletionProvider, '~', '"', '.', '/', ':');
  const jsoncCompletionDisposable = vscode.languages.registerCompletionItemProvider({ language: 'jsonc' }, styleCompletionProvider, '~', '"', '.', '/', ':');
  const appConfigJsonCompletionDisposable = vscode.languages.registerCompletionItemProvider({ language: 'json' }, appConfigCompletionProvider, '"', ':', ',');
  const appConfigJsoncCompletionDisposable = vscode.languages.registerCompletionItemProvider({ language: 'jsonc' }, appConfigCompletionProvider, '"', ':', ',');
  const tsCompletionDisposable = vscode.languages.registerCompletionItemProvider({ language: 'typescript' }, styleCompletionProvider, '~', '"', '.', "'", '/', ':');
  const tsxCompletionDisposable = vscode.languages.registerCompletionItemProvider({ language: 'typescriptreact' }, styleCompletionProvider, '~', '"', '.', "'", '/', ':');

  const styleWordPattern = /["'](?:[^"']+\.)+[^"']+["']|(?:\w*StyleKey)\s*\(\s*["'][^"']+["']\s*\)/;
  const tsWordPatternDisposable = vscode.languages.setLanguageConfiguration('typescript', { wordPattern: styleWordPattern });
  const tsxWordPatternDisposable = vscode.languages.setLanguageConfiguration('typescriptreact', { wordPattern: styleWordPattern });
  const jsonWordPatternDisposable = vscode.languages.setLanguageConfiguration('json', { wordPattern: styleWordPattern });
  const jsoncWordPatternDisposable = vscode.languages.setLanguageConfiguration('jsonc', { wordPattern: styleWordPattern });

  const workspaceFoldersDisposable = vscode.workspace.onDidChangeWorkspaceFolders(async (event) => {
    for (const folder of event.added) {
      await styleSupport.initializeStyleMap(folder);
    }
    for (const folder of event.removed) {
      styleSupport.cleanupStyleMap(folder);
    }
    await environmentPreflight.refresh({ forceNotify: true });
  });

  const triggerJsonParse = (document: vscode.TextDocument) => {
    if (!document.isClosed) {
      jsonParseCache.triggerBackgroundParse(document);
    }
  };

  // Trigger background parsing when JSON files are opened
  // This ensures "Go to Symbol" works immediately without requiring an edit first
  const jsonParseOpenDisposable = vscode.workspace.onDidOpenTextDocument((document) => {
    if (document.languageId === 'json' || document.languageId === 'jsonc') {
      setTimeout(() => triggerJsonParse(document), 0);
    }
  });

  // Trigger background parsing for JSON files when they change
  const jsonParseTriggerDisposable = vscode.workspace.onDidChangeTextDocument((e) => {
    if (e.document.languageId === 'json' || e.document.languageId === 'jsonc') {
      setTimeout(() => triggerJsonParse(e.document), 0);
    }
  });

  // Clean up cache when documents are closed to prevent resource leaks
  const documentCloseDisposable = vscode.workspace.onDidCloseTextDocument((document) => {
    if (document.languageId === 'json' || document.languageId === 'jsonc') {
      // Clean up cache, timers, and pending parses for closed document
      jsonParseCache.clear(document);
    }
  });

  // Add HosannaDiagnostics
  const diagnostics = new HosannaDiagnostics();
  const diagnosticsDisposable = vscode.workspace.onDidChangeTextDocument((e) => {
    // Make diagnostics async and debounced to avoid blocking on save
    // Use setTimeout to debounce and make it non-blocking
    setTimeout(() => {
      if (!e.document.isClosed) {
        diagnostics.analyzeDocument(e.document);
      }
    }, 100); // 100ms debounce
  });
  // Run on the active editor when the extension starts
  if (vscode.window.activeTextEditor) {
    // Make initial analysis async too
    setTimeout(() => {
      if (vscode.window.activeTextEditor && !vscode.window.activeTextEditor.document.isClosed) {
        diagnostics.analyzeDocument(vscode.window.activeTextEditor.document);
      }
    }, 100);
  }

  // Register definition provider for generated files (broader patterns)
  const generatedStructDefProvider = vscode.languages.registerDefinitionProvider(
    { pattern: '**/*-generated*.ts' },
    new GeneratedStructDefinitionProvider()
  );
  const generatedPrefixDefProvider = vscode.languages.registerDefinitionProvider(
    { pattern: '**/generated-*.ts' },
    new GeneratedStructDefinitionProvider()
  );
  if (generatedStructDefProvider) { context.subscriptions.push(generatedStructDefProvider); }
  if (generatedPrefixDefProvider) { context.subscriptions.push(generatedPrefixDefProvider); }

  // Register definition provider for real view files (not generated)
  const viewFileDefProvider = vscode.languages.registerDefinitionProvider(
    { language: 'typescript', scheme: 'file' },
    new ViewFileDefinitionProvider()
  );
  if (viewFileDefProvider) { context.subscriptions.push(viewFileDefProvider); }

  // Register the "What's New" tree data provider
  const whatsNewProvider = new WhatsNewProvider();
  const whatsNewTreeProvider = vscode.window.registerTreeDataProvider('hosanna.whatsNew', whatsNewProvider);
  if (whatsNewTreeProvider) { context.subscriptions.push(whatsNewTreeProvider); }

  // Watch for configuration changes that affect the style JSON file path and reload
  const configChangeDisposable = vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('vsc-hosanna-ui.jsonFilePath')) {
      styleSupport.reloadStyleMaps();
      vscode.window.showInformationMessage('Style JSON path changed. Reloaded style maps.');
    }
  });

  // Initially load style maps
  await styleSupport.loadStyleMaps();
  await environmentPreflight.refresh();

  // Show welcome screen if user hasn't seen it before (respects showWelcomeScreen setting)
  WelcomeProvider.showWelcomeIfNeeded(context);

  const allSubscriptions = [
    disposable,
    navigateToRokuCode,
    navigateToSourceCode,
    toggleTranspiledCodeSync,
    toggleIgnoreWhiteSpaceInSelections,
    reloadSourceMaps,
    runEnvironmentPreflight,
    jsonDefinitionDisposable,
    jsoncDefinitionDisposable,
    jsonPropertyDefinitionDisposable,
    jsoncPropertyDefinitionDisposable,
    jsonPropertySymbolDisposable,
    jsoncPropertySymbolDisposable,
    tsDefinitionDisposable,
    tsxDefinitionDisposable,
    jsonCompletionDisposable,
    jsoncCompletionDisposable,
    appConfigJsonCompletionDisposable,
    appConfigJsoncCompletionDisposable,
    tsCompletionDisposable,
    tsxCompletionDisposable,
    assetDefinitionDisposable,
    tsWordPatternDisposable,
    tsxWordPatternDisposable,
    jsonWordPatternDisposable,
    jsoncWordPatternDisposable,
    workspaceFoldersDisposable,
    processJsonStyleFiles,
    diagnosticsDisposable,
    jsonParseOpenDisposable,
    jsonParseTriggerDisposable,
    documentCloseDisposable,
    createComponent,
    openDocumentation,
    showWelcome,
    openHosannaDocs,
    openHosannaApi,
    configChangeDisposable,
    filterJsonCommand,
    goToSymbolInJsonCommand,
    editorChangeDisposable,
    { dispose: () => environmentPreflight.dispose() },
    { dispose: () => diagnostics.dispose() },
    { dispose: () => jsonFilter.dispose() }
  ];

  // Filter out undefined values and ensure all have dispose method
  const validSubscriptions = allSubscriptions.filter(sub => {
    if (sub === undefined || sub === null) {
      return false;
    }
    if (typeof sub !== 'object' || typeof sub.dispose !== 'function') {
      return false;
    }
    return true;
  });

  context.subscriptions.push(...validSubscriptions);

  registerHoverProvider(context);

  //Disabled for now, as most folks using this don't have transpiler access yet, and it still has perf issues
  // Note: loadStyleMaps() was already called above, don't call it again
  // await styleSupport.loadStyleMaps();
  // navigator.toggleTranspiledCodeSync();
  } catch (error) {
    // Re-throw to let VS Code handle it
    throw error;
  }
}

export function deactivate() {
  cleanupSourceMaps();
  cancelFileWatcher();
  return stopPreview?.();
}
