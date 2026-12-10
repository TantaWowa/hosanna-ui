import * as vscode from 'vscode';

export class WelcomeProvider {
  private static readonly WELCOME_VIEWED_KEY = 'hosanna.welcome.viewed';
  private static readonly WELCOME_VERSION_KEY = 'hosanna.welcome.version';
  private static currentPanel: vscode.WebviewPanel | undefined = undefined;

  public static async showWelcomeIfNeeded(context: vscode.ExtensionContext): Promise<void> {
    const currentVersion = context.extension.packageJSON.version;
    const lastShownVersion = context.globalState.get(WelcomeProvider.WELCOME_VERSION_KEY, '');
    const showWelcomeScreen = vscode.workspace.getConfiguration('vsc-hosanna-ui').get('showWelcomeScreen', true);

    // Show welcome if:
    // 1. User hasn't disabled welcome screen, AND
    // 2. Either never shown before OR this is a new version (update)
    if (showWelcomeScreen && (lastShownVersion === '' || lastShownVersion !== currentVersion)) {
      await this.showWelcome(context);
    }
  }

  public static async showWelcome(context: vscode.ExtensionContext): Promise<void> {
    // If we have an existing panel that's still active, just reveal it
    if (WelcomeProvider.currentPanel) {
      try {
        // Check if panel is still valid
        if (WelcomeProvider.currentPanel.visible || WelcomeProvider.currentPanel.active) {
          WelcomeProvider.currentPanel.reveal(vscode.ViewColumn.One);
          return;
        }
      } catch (error) {
        // Panel is invalid, will be disposed below
        WelcomeProvider.currentPanel = undefined;
      }
    }

    // Dispose any existing invalid panel before creating a new one
    if (WelcomeProvider.currentPanel) {
      WelcomeProvider.currentPanel.dispose();
      WelcomeProvider.currentPanel = undefined;
      // Small delay to ensure disposal completes before creating new panel
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const panel = vscode.window.createWebviewPanel(
      'hosanna.welcome',
      'Welcome to Hosanna UI Extension',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'docs', 'assets')],
        retainContextWhenHidden: true
      }
    );

    WelcomeProvider.currentPanel = panel;

    const showWelcomeScreen = vscode.workspace.getConfiguration('vsc-hosanna-ui').get('showWelcomeScreen', true);
    panel.webview.html = this.getWelcomeHtml(panel.webview, context.extensionUri, !showWelcomeScreen);

    panel.webview.onDidReceiveMessage(
      async (message) => {
        switch (message.command) {
          case 'markAsViewed':
            await context.globalState.update(WelcomeProvider.WELCOME_VIEWED_KEY, true);
            await context.globalState.update(WelcomeProvider.WELCOME_VERSION_KEY, context.extension.packageJSON.version);
            return;
          case 'dontShowAgain':
            await vscode.workspace.getConfiguration('vsc-hosanna-ui').update('showWelcomeScreen', false, vscode.ConfigurationTarget.Global);
            await context.globalState.update(WelcomeProvider.WELCOME_VERSION_KEY, context.extension.packageJSON.version);
            return;
          case 'showWelcomeAgain':
            await vscode.workspace.getConfiguration('vsc-hosanna-ui').update('showWelcomeScreen', true, vscode.ConfigurationTarget.Global);
            return;
          case 'openDocumentation':
            vscode.commands.executeCommand('vsc-hosanna-ui.openDocumentation');
            panel.dispose();
            return;
          case 'openExternal':
            vscode.env.openExternal(vscode.Uri.parse(message.url));
            return;
        }
      },
      undefined,
      context.subscriptions
    );

    // Mark as viewed when panel is closed (but respect "don't show again" setting)
    panel.onDidDispose(() => {
      WelcomeProvider.currentPanel = undefined;
      context.globalState.update(WelcomeProvider.WELCOME_VIEWED_KEY, true);
      context.globalState.update(WelcomeProvider.WELCOME_VERSION_KEY, context.extension.packageJSON.version);
    }, null, context.subscriptions);
  }

  private static getWelcomeHtml(webview: vscode.Webview, extensionUri: vscode.Uri, dontShowChecked: boolean = false): string {
    const logoUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'docs', 'assets', 'logo.jpg'));
    const iconUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'docs', 'assets', 'hosanna-icon.png'));

    const nonce = getNonce();

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${webview.cspSource};">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Welcome to Hosanna UI Extension</title>
    <style>
        body {
            font-family: var(--vscode-font-family);
            font-size: var(--vscode-font-size);
            background-color: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
            line-height: 1.6;
            margin: 0;
            padding: 40px;
            max-width: 800px;
            margin: 0 auto;
        }

        .welcome-header {
            text-align: center;
            margin-bottom: 40px;
        }

        .logo {
            width: 80px;
            height: 80px;
            border-radius: 12px;
            margin-bottom: 20px;
        }

        h1 {
            color: var(--vscode-textLink-foreground);
            font-size: 2.5em;
            margin-bottom: 10px;
        }

        .tagline {
            color: var(--vscode-descriptionForeground);
            font-size: 1.2em;
            margin-bottom: 30px;
        }

        .hero-section {
            background: linear-gradient(135deg, var(--vscode-progressBar-background) 0%, var(--vscode-textLink-foreground) 100%);
            color: white;
            padding: 40px;
            border-radius: 12px;
            margin: 30px 0;
            text-align: center;
        }

        .hero-section h2 {
            font-size: 2em;
            margin-bottom: 15px;
        }

        .features-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 20px;
            margin: 30px 0;
        }

        .feature-card {
            background: var(--vscode-quickInput-background);
            border: 1px solid var(--vscode-panel-border);
            border-radius: 8px;
            padding: 20px;
            transition: transform 0.2s ease, border-color 0.2s ease;
        }

        .feature-card:hover {
            transform: translateY(-2px);
            border-color: var(--vscode-focusBorder);
        }

        .feature-card h3 {
            color: var(--vscode-textLink-foreground);
            margin-bottom: 10px;
        }

        .feature-card p {
            color: var(--vscode-descriptionForeground);
            font-size: 0.9em;
        }

        .cta-section {
            text-align: center;
            margin: 40px 0;
        }

        .cta-buttons {
            display: flex;
            gap: 15px;
            justify-content: center;
            flex-wrap: wrap;
        }

        .btn {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            padding: 12px 24px;
            border-radius: 6px;
            cursor: pointer;
            font-size: 1em;
            transition: background-color 0.2s ease;
            text-decoration: none;
            display: inline-block;
        }

        .btn:hover {
            background: var(--vscode-button-hoverBackground);
        }

        .btn-secondary {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
        }

        .btn-secondary:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }

        .dont-show-section {
            text-align: center;
            margin: 20px 0;
            padding: 15px;
            background: var(--vscode-textCodeBlock-background);
            border-radius: 6px;
        }

        .checkbox-label {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            cursor: pointer;
            font-size: 0.9em;
            color: var(--vscode-descriptionForeground);
            user-select: none;
        }

        .checkbox-label input[type="checkbox"] {
            margin: 0;
            width: 16px;
            height: 16px;
            cursor: pointer;
        }

        .footer {
            text-align: center;
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid var(--vscode-panel-border);
            color: var(--vscode-descriptionForeground);
        }

        @media (max-width: 600px) {
            body {
                padding: 20px;
            }

            .features-grid {
                grid-template-columns: 1fr;
            }

            .cta-buttons {
                flex-direction: column;
                align-items: center;
            }
        }
    </style>
</head>
<body>
    <div class="welcome-header">
        <img src="${iconUri}" alt="Hosanna UI" class="logo">
        <h1>Welcome to Hosanna UI Extension</h1>
        <p class="tagline">Supercharge your TV app development workflow</p>
    </div>

    <div class="hero-section">
        <h2>🚀 Build TV Apps Without Learning BrightScript</h2>
        <p>Hosanna UI is a TypeScript-first framework for Roku and its web simulator. This extension brings intelligent navigation and completions to your VS Code workflow.</p>
    </div>

    <div class="features-grid">
        <div class="feature-card">
            <h3>🎯 Smart Navigation</h3>
            <p>Go-to-definition for style keys, translations, and AppRegistry values across JSON and TypeScript files.</p>
        </div>
        <div class="feature-card">
            <h3>💡 Auto-Completions</h3>
            <p>Type <code>~</code> to see available style keys, translations, and fragments with intelligent suggestions.</p>
        </div>
        <div class="feature-card">
            <h3>🔄 Source Sync</h3>
            <p>Navigate seamlessly between your TypeScript source and transpiled Roku BrightScript code.</p>
        </div>
        <div class="feature-card">
            <h3>📋 Rich Tooltips</h3>
            <p>Get detailed information about styles, components, and values on hover with formatted previews.</p>
        </div>
    </div>

    <div class="cta-section">
        <h3>Ready to get started?</h3>
        <div class="cta-buttons">
            <button class="btn" onclick="getStarted()">Get Started</button>
            <button class="btn btn-secondary" onclick="openDocs()">Extension Docs</button>
            <button class="btn btn-secondary" onclick="openHosannaDocs()">📚 Hosanna UI Docs</button>
            <button class="btn btn-secondary" onclick="openHosannaApi()">🔧 API Reference</button>
        </div>
    </div>

    <div class="dont-show-section">
        <label class="checkbox-label">
            <input type="checkbox" id="dontShowAgain" onchange="toggleDontShow()" ${dontShowChecked ? 'checked' : ''}>
            <span class="checkmark"></span>
            Don't show this welcome screen again (you can always access it via command palette or settings)
        </label>
    </div>

    <div class="footer">
        <p>Built with ❤️ by <a href="#" onclick="openWebsite()">Tantawowa</a> • Need help? <a href="#" onclick="contactSupport()">Contact us</a></p>
    </div>

    <script nonce="${nonce}">
        const vscode = acquireVsCodeApi();

        function getStarted() {
            vscode.postMessage({ command: 'markAsViewed' });
            vscode.postMessage({ command: 'openDocumentation' });
        }

        function openDocs() {
            vscode.postMessage({ command: 'markAsViewed' });
            vscode.postMessage({ command: 'openDocumentation' });
        }

        function toggleDontShow() {
            const checkbox = document.getElementById('dontShowAgain');
            if (checkbox.checked) {
                vscode.postMessage({ command: 'dontShowAgain' });
            } else {
                vscode.postMessage({ command: 'showWelcomeAgain' });
            }
        }

        function openWebsite() {
            vscode.postMessage({
                command: 'openExternal',
                url: 'https://tantawowa.github.io/hosanna-website/'
            });
        }

        function openHosannaDocs() {
            vscode.postMessage({
                command: 'openExternal',
                url: 'https://tantawowa.github.io/hosanna-website/docs/introduction'
            });
        }

        function openHosannaApi() {
            vscode.postMessage({
                command: 'openExternal',
                url: 'https://tantawowa.github.io/hosanna-website/api/modules.html'
            });
        }

        function contactSupport() {
            vscode.postMessage({
                command: 'openExternal',
                url: 'mailto:george@tantawowa.com'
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
