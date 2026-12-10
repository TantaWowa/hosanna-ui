# Release Secrets Configuration

This document explains the secrets required for the automated release workflow.

## Required Secrets

Add these secrets to your GitHub repository settings under "Secrets and variables" > "Actions".

### Core Secrets

- **`XAI_API_KEY`** (Required)
  - Used for generating changelog entries from git commits using AI
  - Get from: https://console.x.ai/
  - Required permissions: Can make API calls to XAI models
  - Used by: All release workflows for changelog generation

### VS Code Marketplace Publishing

- **`VSCE_PAT`** (Optional)
  - Personal Access Token for publishing to Microsoft VS Code Marketplace
  - Get from: https://dev.azure.com/[your-org]/_usersSettings/tokens
  - Required permissions: Marketplace (Publish)
  - If not set, VS Code Marketplace publishing will be skipped during "Release Finish"
  - Used by: Release Finish workflow (when `submit-to-stores=true`)

## Setting Up Secrets

1. Go to your GitHub repository
2. Click "Settings" tab
3. In the left sidebar, click "Secrets and variables" > "Actions"
4. Click "New repository secret"
5. Add each secret with its name and value

## Testing the Workflows

The release workflows can be triggered manually from the "Actions" tab:

### Release Start

1. Go to "Actions" tab in your repository
2. Select "Release Start" workflow
3. Click "Run workflow"
4. Provide inputs:
   - `version`: Version bump type (`major`, `minor`, `patch`) or specific version (e.g., `1.2.1`)
   - `source-branch`: Branch to create release from (default: `main`)
5. Click "Run workflow"

This will create a release branch, bump to the first RC version, and create a draft release.

### Release Bump

1. Go to "Actions" tab in your repository
2. Select "Release Bump" workflow
3. Click "Run workflow"
4. Provide input:
   - `release-branch`: The release branch to bump (e.g., `release/1.1.0`)
5. Click "Run workflow"

This will automatically bump the version and create a new draft release.

### Release Finish

1. Go to "Actions" tab in your repository
2. Select "Release Finish" workflow
3. Click "Run workflow"
4. Provide inputs:
   - `release-branch`: The release branch to finalize (e.g., `release/1.1.0`)
   - `submit-to-stores`: If `true`, publish to VS Code Marketplace (default: `false`)
   - `sync-to-main`: If `true`, automatically trigger "Update Main" workflow (default: `false`)
5. Click "Run workflow"

This will finalize the release, optionally publish to VS Code Marketplace, and can trigger sync to main.

### Update Main

1. Go to "Actions" tab in your repository
2. Select "Update Main" workflow
3. Click "Run workflow"
4. Provide inputs:
   - `version`: The version number to sync (e.g., `1.1.0`)
   - `merge-code`: If `true`, merge release code changes into main (for hotfixes). Default: `false` (version-only update)
5. Click "Run workflow"

This will sync the release to main, updating the version to `{version}-latest`.

## Workflow Inputs

### Release Finish Inputs

- **`submit-to-stores`** (boolean, default: `false`)
  - If `true`, publishes the extension to VS Code Marketplace
  - Requires `VSCE_PAT` secret to be set
  - If `VSCE_PAT` is not set, publishing will be skipped even if `submit-to-stores=true`

- **`sync-to-main`** (boolean, default: `false`)
  - If `true`, automatically triggers "Update Main" workflow after finishing
  - The update-main workflow will run with `merge-code=false` (version-only update)
  - If `false`, you can manually run "Update Main" workflow later

### Update Main Inputs

- **`merge-code`** (boolean, default: `false`)
  - If `false` (default): Only updates the version number on main. Use this for normal releases where code changes are already in main.
  - If `true`: Merges code changes from the release tag into main. Use this for hotfixes or release-specific changes that aren't in main yet.

## Embedded Documentation

The extension includes embedded documentation that users can access via:

- **Welcome Screen**: Automatically shown on first extension activation (with option to hide until next update)
- **Documentation Panel**: Opened via `vsc-hosanna-ui.openDocumentation` command (opens as a webview panel)
- **What's New View**: Sidebar view in VS Code Explorer showing key features with clickable items

### Welcome Screen Behavior

The welcome screen will show automatically when:
- User first installs the extension
- Extension is updated to a new version
- User hasn't checked "Don't show this again"

Users can permanently hide the welcome screen by checking the "Don't show this again" checkbox. The screen will only reappear when the extension is updated to a new version.

### Available Commands

The extension provides the following commands (accessible via Command Palette):

- `vsc-hosanna-ui.navigateToRokuCode` - Navigate from TypeScript to transpiled Roku code
- `vsc-hosanna-ui.navigateToSourceCode` - Navigate from Roku code back to TypeScript source
- `vsc-hosanna-ui.toggleTranspiledCodeSync` - Toggle synchronized view between source and transpiled files
- `vsc-hosanna-ui.processJsonStyleFiles` - Reload and refresh style maps
- `vsc-hosanna-ui.createView` - Scaffold a new Hosanna view file
- `vsc-hosanna-ui.openDocumentation` - Open extension documentation panel
- `vsc-hosanna-ui.showWelcome` - Show the welcome screen
- `vsc-hosanna-ui.openHosannaDocs` - Open Hosanna UI documentation ([docs](https://tantawowa.github.io/hosanna-website/docs/introduction))
- `vsc-hosanna-ui.openHosannaApi` - Open Hosanna UI API reference ([api](https://tantawowa.github.io/hosanna-website/api/modules.html))
