import * as vscode from 'vscode';
import * as path from 'path';

export class DocumentationProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'hosanna.documentation';

  private _view?: vscode.WebviewView;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri]
    };

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(
      async (message) => {
        switch (message.command) {
          case 'openExternal':
            vscode.env.openExternal(vscode.Uri.parse(message.url));
            return;
          case 'runCommand':
            vscode.commands.executeCommand(message.commandName);
            return;
        }
      },
      undefined,
      []
    );
  }

  private _getHtmlForWebview(webview: vscode.Webview): string {
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'src', 'webview', 'styles.css'));
    const logoUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'docs', 'assets', 'logo.jpg'));
    const iconUri = webview.asWebviewUri(vscode.Uri.joinPath(this._extensionUri, 'docs', 'assets', 'hosanna-icon.png'));

    const nonce = getNonce();

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${webview.cspSource} https:;">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link href="${styleUri}" rel="stylesheet">
    <title>Hosanna UI Extension</title>
</head>
<body>
    <div class="container">
        <header class="header">
            <div class="logo-section">
                <img src="${iconUri}" alt="Hosanna UI" class="logo">
                <h1>Hosanna UI Extension</h1>
            </div>
            <p class="subtitle">Enhanced VS Code experience for Hosanna UI development</p>
        </header>

        <section class="overview">
            <h2>🚀 What is Hosanna UI?</h2>
            <p>Build Roku applications in <strong>TypeScript</strong> with Hosanna UI. Run the same application on a Roku or in the web simulator.</p>
            <p>This VS Code extension supercharges your Hosanna development with intelligent navigation, completions, and synchronization features.</p>
        </section>

        <section class="features">
            <h2>✨ Key Features</h2>

            <div class="feature-grid">
                <div class="feature-card">
                    <h3>🎯 Smart Style Navigation</h3>
                    <p>Go-to-definition for style keys in JSON and TypeScript files. Navigate from <code>"styleKey": "~text.primary"</code> directly to the style definition in your <code>style.config.json</code>.</p>
                    <p><em>Works with: JSON, TypeScript, TypeScript React</em></p>
                </div>

                <div class="feature-card">
                    <h3>💡 Intelligent Completions</h3>
                    <p>Auto-complete style keys, translations, and AppRegistry values. Type <code>~</code> in JSON strings or <code>"</code> in TypeScript to see available completions.</p>
                    <p><em>Supports: Styles, translations, fragments, and custom JSON settings</em></p>
                </div>

                <div class="feature-card">
                    <h3>🔄 Source Synchronization</h3>
                    <p>Navigate seamlessly between your TypeScript source code and transpiled Roku BrightScript. Keep both views in sync while developing.</p>
                    <p><em>Commands: Navigate to Roku Code, Navigate to Source Code</em></p>
                </div>

                <div class="feature-card">
                    <h3>🔍 Asset Navigation</h3>
                    <p>Go-to-definition for asset references across all file types. Find images, fonts, and other resources instantly.</p>
                    <p><em>Works with: Images, fonts, and custom asset types</em></p>
                </div>

                <div class="feature-card">
                    <h3>📋 Hover Information</h3>
                    <p>Get detailed information about styles, translations, and components on hover. See values, types, and usage examples.</p>
                    <p><em>Rich tooltips with formatting and links</em></p>
                </div>

                <div class="feature-card">
                    <h3>🛠️ Code Diagnostics</h3>
                    <p>Real-time analysis of your Hosanna code with helpful warnings and suggestions for best practices.</p>
                    <p><em>Custom linting rules for Hosanna-specific patterns</em></p>
                </div>
            </div>
        </section>

        <section class="getting-started">
            <h2>🚀 Getting Started</h2>
            <ol>
                <li><strong>Install the extension</strong> from the VS Code Marketplace</li>
                <li><strong>Open a Hosanna project</strong> with <code>style.config.json</code> and TypeScript files</li>
                <li><strong>Configure settings</strong> if needed (see VS Code Settings for vsc-hosanna-ui)</li>
                <li><strong>Start coding!</strong> Use <code>~</code> for style completions and F12 for navigation</li>
            </ol>
        </section>

        <section class="commands">
            <h2>⌨️ Available Commands</h2>
            <div class="command-list">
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
                    <span>Toggle synchronized view between source and transpiled files</span>
                </div>
                <div class="command-item">
                    <code>vsc-hosanna-ui.processJsonStyleFiles</code>
                    <span>Reload and refresh style maps</span>
                </div>
                <div class="command-item">
                    <code>vsc-hosanna-ui.createView</code>
                    <span>Scaffold a new Hosanna view file</span>
                </div>
            </div>
        </section>

        <section class="support">
            <h2>🆘 Need Help?</h2>
            <div class="support-links">
                <button class="link-button" onclick="openExternal('https://tantawowa.github.io/hosanna-website/docs/introduction')">📚 Hosanna UI Documentation</button>
                <button class="link-button" onclick="openExternal('https://github.com/tantawowa/vsc-hosanna-ui')">🐛 Report Issues</button>
                <button class="link-button" onclick="openExternal('mailto:george@tantawowa.com')">💬 Contact Support</button>
            </div>
        </section>

        <footer class="footer">
            <p>Built with ❤️ by <a href="#" onclick="openExternal('https://tantawowa.com')">Tantawowa</a></p>
        </footer>
    </div>

    <script nonce="${nonce}">
        const vscode = acquireVsCodeApi();

        function openExternal(url) {
            vscode.postMessage({
                command: 'openExternal',
                url: url
            });
        }

        function runCommand(commandName) {
            vscode.postMessage({
                command: 'runCommand',
                commandName: commandName
            });
        }
    </script>
</body>
</html>`;
  }
}

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
