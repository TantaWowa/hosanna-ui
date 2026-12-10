import * as vscode from 'vscode';
import * as path from 'path';

export class WhatsNewProvider implements vscode.TreeDataProvider<WhatsNewItem> {
  constructor() {}

  getTreeItem(element: WhatsNewItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: WhatsNewItem): Thenable<WhatsNewItem[]> {
    if (element) {
      return Promise.resolve([]);
    }

    return Promise.resolve([
      new WhatsNewItem(
        '🎯 Smart Style Navigation',
        'Navigate from style keys to definitions instantly',
        vscode.TreeItemCollapsibleState.None,
        'style-nav'
      ),
      new WhatsNewItem(
        '💡 Intelligent Completions',
        'Auto-complete AppRegistry values with ~ prefix',
        vscode.TreeItemCollapsibleState.None,
        'completions'
      ),
      new WhatsNewItem(
        '🔄 Source Synchronization',
        'Seamless navigation between TypeScript and Roku code',
        vscode.TreeItemCollapsibleState.None,
        'sync'
      ),
      new WhatsNewItem(
        '🔍 Asset Navigation',
        'Go-to-definition for images, fonts, and resources',
        vscode.TreeItemCollapsibleState.None,
        'assets'
      ),
      new WhatsNewItem(
        '📋 Rich Hover Information',
        'Detailed tooltips with values and examples',
        vscode.TreeItemCollapsibleState.None,
        'hover'
      ),
      new WhatsNewItem(
        '🛠️ Code Diagnostics',
        'Real-time analysis with Hosanna-specific rules',
        vscode.TreeItemCollapsibleState.None,
        'diagnostics'
      ),
      new WhatsNewItem(
        '📚 Hosanna UI Documentation',
        'Open official Hosanna UI docs and guides',
        vscode.TreeItemCollapsibleState.None,
        'hosanna-docs'
      ),
      new WhatsNewItem(
        '🔧 API Reference',
        'Browse Hosanna UI API documentation',
        vscode.TreeItemCollapsibleState.None,
        'hosanna-api'
      )
    ]);
  }
}

class WhatsNewItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly tooltip: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly featureId: string
  ) {
    super(label, collapsibleState);
    this.tooltip = tooltip;
    this.description = this.getDescription(featureId);
    this.iconPath = this.getIcon(featureId);

    // Set appropriate command based on feature type
    if (featureId === 'hosanna-docs') {
      this.command = {
        command: 'vsc-hosanna-ui.openHosannaDocs',
        title: 'Open Hosanna UI Documentation'
      };
    } else if (featureId === 'hosanna-api') {
      this.command = {
        command: 'vsc-hosanna-ui.openHosannaApi',
        title: 'Open Hosanna UI API Reference'
      };
    } else {
      this.command = {
        command: 'vsc-hosanna-ui.openDocumentation',
        title: 'Open Documentation',
        arguments: [featureId]
      };
    }
  }

  private getDescription(featureId: string): string {
    const descriptions: { [key: string]: string } = {
      'style-nav': 'JSON & TypeScript navigation',
      'completions': 'Smart auto-completion',
      'sync': 'Source/transpiled sync',
      'assets': 'Resource navigation',
      'hover': 'Rich tooltips',
      'diagnostics': 'Code analysis',
      'hosanna-docs': 'Official documentation',
      'hosanna-api': 'API reference'
    };
    return descriptions[featureId] || '';
  }

  private getIcon(featureId: string): vscode.Uri | undefined {
    // You could add custom icons here if desired
    return undefined;
  }
}
