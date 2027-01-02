Below is an updated version of your README, incorporating the commands you provided, reflecting the current functionality, and addressing the style map issue you described earlier. I've also refined the content for clarity and professionalism while keeping the structure intact.

---

# vsc-hosanna-ui README

## Development in the monorepo

This project lives in `extensions/vscode` in `TantaWowa/hosanna-ui`. Run
its npm commands from this directory, or use `npm --prefix extensions/vscode`
from the repository root. Shared agent guidance lives in the repository root
[AGENTS.md](../../AGENTS.md).



## IMPORTANT!!!!!!
1. Ensure you have increased the open file limit on your machine.

on mac - add this to your ~/.zprofile file and ~/.zhrc file:

```
ulimit -n 262144
```

NOTE - there is something more permanent to do, with launchtl; but I don't remember what it is right now.

This is to avoid too many open files errors.

2. In the find window of the debug console, put some random text to filter out, the output as too many log lines will show and grind your machine to a halt. We will fix this shortly

## Overview

The `vsc-hosanna-ui` extension enhances your Visual Studio Code experience by providing advanced navigation and synchronization tools for JSON and TypeScript development. Key features include:

- **JSON Navigation**: Navigate style links and style key references within JSON files.
- **TypeScript Navigation**: Locate style links and style key references in TypeScript files.
- **Source Synchronization**: Keep transpiled Roku sources in sync with their TypeScript counterparts.

These tools are designed to streamline your workflow, improve code navigation, and maintain consistency across your project.

## Debug a BrightScript preview

Install desktop VS Code, its built-in JavaScript debugger, Microsoft Edge,
and matching builds of the Hosanna UI extension, Hosanna Tools and SDK from
`brs-support`. The native Roku project itself needs no Hosanna dependencies.
The extension looks for the npm `hst` on PATH. If VS Code cannot find it,
set **Preview Tools Path** in User Settings to the absolute folder containing
the Tools `package.json` and `dist/`, such as a built checkout's
`packages/tools`. Development extension hosts try that sibling build first.

1. Open a trusted local folder and select a saved `.brs` file. Set a
   breakpoint in the gutter before an executable statement.
2. Press **F5** or select **Debug in Simulator** in the Run and Debug
   start view. HST builds the app with local maps. VS Code starts Edge in
   a disposable profile. A fresh folder needs no `launch.json`, terminal
   command or URL.
3. At a pause, inspect arguments and locals in **Variables**. For a
   SceneGraph callback, try `m.top.id` and a component field in **Watch**.
   Use VS Code’s usual Step Into, Step Over, Step Out and Continue controls.

F5 uses the enclosing staged channel for BrightScript under `source/` or
`components/` and XML under `components/`. Open the folder containing
`manifest` and `source/`, or a parent folder. A standalone `.brs` runs
by itself. Existing launch configurations retain priority. If VS Code
offers multiple BrightScript debuggers, choose **Hosanna UI: Debug in
Simulator**. Other languages keep their usual debugger.

Select a frame in **Call Stack**. In the **Watch** list, enter
BrightScript for a paused `.brs` file or inline XML script. Try
`m.top.id`, `Type(m.top)` or `kEy = "right" and press` in a key handler.
Names ignore case and `=` compares values. Field access, array indexes,
`<>`, logical operators and numeric operations use HST's BrightScript
rules. Watch reads the selected invocation, including a caller or a
resumed Task. It refreshes when you step or pause after a reload.

Use one read-only expression. A missing field can return `invalid`.
Syntax errors, invalid operations, updates, waits and calls to your own
functions show an error. Step over a call to inspect its result.
Keep the extension and Hosanna Tools versions in sync. The Debug Console
and regular JavaScript debug sessions still use JavaScript.

To pick a different target, use **Hosanna UI: Debug in Simulator** from
the Command Palette or right-click a file, folder or ZIP in Explorer.
When a folder also has a build configuration, right-click the staged
`manifest` explicitly. To pass launch values, set
`vsc-hosanna-ui.previewLaunchArguments` to an object of strings such as
`{"lane": "East Bay", "day": "07"}`.

For a ZIP, pick a full `pkg:/` path. Use **Hosanna UI: Open Preview Source**
to open another script or XML file in the same session. ZIP and embedded
sources are read-only copies. Set a breakpoint and restart the session
to catch startup code. Staged files open at their saved paths.

A hollow breakpoint can mean a comment, an inactive conditional branch,
or a line mapped to the original `.bs`, `.ts` or `.tsx` file. To follow a
Task, set a breakpoint on the statement after `wait()` and trigger the
message. Check `m.top.id` when the same script runs on multiple components.
An explicit `STOP` still pauses after you remove the gutter breakpoints.

On a call statement such as `paint("Focus")`, **Step Into** once to reach
the first executable statement in `paint`. **Step Out** returns to the
next statement in the caller, even on the same line. A nested call,
field read or method dispatch can have its own stops. To go straight to
the callee, set a breakpoint inside it and continue.

### Reload a rebuilt preview

Save the file or replace the ZIP, then run **Hosanna UI: Reload BrightScript
Preview**. HST builds and validates a new snapshot before the extension stops
its previous debugger. A failed build leaves the previous session running.
Fix the reported source and try again. Refreshing Edge reruns the current
snapshot. Repeating **Debug in Simulator** can reuse a live session when
the input, build and launch values match. Each workspace folder has its own
session. Select the desired session in Run and Debug before reloading.
Stop that session before switching to another input in the same folder.

VS Code tracks breakpoints in editable workspace files. For a ZIP, the
extension follows the exact package path. When the file changes, it moves
a breakpoint only if the same line occurs once in each version and has
an original mapping in the new build. Set skipped breakpoints again in
the new read-only tab. **Reload Source Maps** is for the separate
TypeScript-to-Roku navigation maps.

Stop the debugger to close its Edge window, release its HST listener and
remove temporary package files and their breakpoints. Your original ZIP
and workspace breakpoints stay in place. Keep the local map private. It
contains original source text.

### Use an existing HST URL

For a server you started yourself with `npx hst preview ./channel.zip --debug`,
run **Hosanna UI: Debug BrightScript Preview** and paste the printed
`http://127.0.0.1:port/` URL with any launch query. For workspace sources,
open the exact saved files in the editor first. To reload, rebuild that server
and confirm the new URL when prompted. The extension never stops an external
HST server. Stop it yourself with Ctrl+C.

### Check the integration locally

From the monorepo root, install root dependencies with `npm ci`, run
`npm run monorepo:bootstrap` and `npm --prefix extensions/vscode ci`, then run
`npm --prefix extensions/vscode run test:preview`. On macOS the test locates
VS Code in `~/Applications` or `/Applications`. For a different installation,
set `VSCODE_EXECUTABLE` to the desktop executable inside the app.

The test uses disposable VS Code and Edge profiles. In a fresh folder it
sets breakpoints and invokes VS Code's F5 action for a standalone file, a
nested component and Task XML. It checks that an existing Node launch
configuration still wins in a separate workspace. It rejects launches in
restricted mode and checks cancellation, session reuse, workspace isolation,
failed builds, restart and shutdown. It steps from the preceding line into
a call with arguments across two files and checks watch values, Task and
observer callbacks, edits and a rebuilt ZIP. It also checks BrightScript
Watch errors and runs an independent JavaScript Watch control.
It verifies that clearing breakpoints lets the UI update and that stopping
the session removes its read-only copies and breakpoints.

## Features

### JSON File Navigation
- Navigate to style links and style key references in JSON files (e.g., `style.config.json`).
- Quickly jump to style definitions to edit or review them.

### TypeScript File Navigation
- Find and navigate to style links and style key references within TypeScript files.
- Seamlessly connect style usage with their definitions for faster development.

### Source Synchronization
- Synchronize transpiled Roku code with its original TypeScript sources.
- Toggle synchronization on or off as needed to match your workflow.

### Generated → Source navigation
When go-to-definition would land in a generated file (files matching patterns like `*-generated*.ts` or `generated-*.ts`), the extension redirects to the real implementation and symbol (class/function/const/method/property or `@state`).

### Configurable Style JSON path (new)
- Configure where your style JSON lives using the `vsc-hosanna-ui.jsonFilePath` setting.
- The extension reads and caches the raw JSON text, builds a path map (e.g., `styles.card.title`), and keeps it updated.
- When you edit the configured JSON file, the cache and map are automatically rebuilt.
- When you change the setting to point to a different file, the extension reloads and watches the new file automatically.

## Commands

This extension contributes the following commands, accessible via the Command Palette (`Cmd+Shift+P` or `Ctrl+Shift+P`):

- **`vsc-hosanna-ui.debugInSimulator`** builds a local BrightScript target and launches Edge.
- **`vsc-hosanna-ui.debugPreview`** launches Edge for an existing HST URL.
- **`vsc-hosanna-ui.reloadPreview`** rebinds breakpoints to a rebuilt preview.
- **`vsc-hosanna-ui.openPreviewSource`** opens a source from the running preview.
- **`vsc-hosanna-ui.navigateToRokuCode`**: Navigate to Roku Code
  Jumps to the corresponding Roku code from your current context.
- **`vsc-hosanna-ui.navigateToSourceCode`**: Navigate to Source Code
  Locates the original TypeScript source for transpiled code.
- **`vsc-hosanna-ui.toggleTranspiledCodeSync`**: Toggle Transpiled Code Sync
  Enables or disables synchronization between Roku and TypeScript sources.
- **`transpiledCodeNavigator.toggleIgnoreWhiteSpaceInSelections`**: Toggle Ignore White Space In Selections
  Adjusts selection behavior to ignore whitespace during navigation or syncing.
- **`extension.processJsonStyleFiles`**: Process JSON Style Files
  Manually processes or reloads JSON style files (e.g., `style.config.json`) to update style maps.

## Running the Extension

To get started:

1. Install dependencies:
   ```sh
   npm install
   ```
2. Open the project in Visual Studio Code.
3. Press the "Run" button in the VS Code debugger or launch the extension.

> **Note**: Style maps now load automatically from the configured path. You can still run `Process JSON Style Files` to force a reload.

## Known Issues

- **Completions**: Autocompletion can be inconsistent and may not always trigger as expected.
- **TypeScript Navigation**: Style navigation in TypeScript files occasionally fails to resolve correctly.

## Extension Settings

This extension provides the following settings:

- `vsc-hosanna-ui.buildFolder`: Path to transpiled build files (used by navigation helpers).
- `vsc-hosanna-ui.defaultMapLocation`: Optional folder containing `.brs.map` files. Use this for sibling projects, for example `../hosanna-ui/src/components`.
- `vsc-hosanna-ui.sourceMapRoot`: Optional project root for source maps. Leave blank to auto-detect from the active file/workspace, or set a sibling path such as `../hosanna-ui`.
- `transpiledCodeNavigator.ignoreWhiteSpaceInSelections`: Ignore whitespace when selecting ranges.
- `vsc-hosanna-ui.propRegex`: Regex to match props for language extraction.
- `vsc-hosanna-ui.jsonFilePath` (new): Path to the style JSON file. Defaults to `./assets/meta/style.config.json` relative to each workspace folder. Accepts absolute paths as well.
- `vsc-hosanna-ui.jsonSection`, `vsc-hosanna-ui.keyPrefix`, `vsc-hosanna-ui.keySuffix`, `vsc-hosanna-ui.switchToJsonFile`: Language extraction helpers.
- `vsc-hosanna-ui.excludeDiagnosticsGlobs`: Glob patterns for files to exclude from diagnostics.

### Watching and Reloading
- When the configured style JSON file changes, the extension rebuilds the internal style map and JSON cache automatically.
- When `vsc-hosanna-ui.jsonFilePath` is changed, the extension reloads and begins watching the new file path for each workspace folder.

## Release Notes

### 0.2.2
- Added configurable style JSON path with automatic reloads and file watching.

### 0.2.1
- Various improvements and diagnostics.

---

## Following Extension Guidelines

Ensure your development adheres to VS Code's best practices:

- [Extension Guidelines](https://code.visualstudio.com/api/references/extension-guidelines)

## Working with Markdown

Author this README in Visual Studio Code with these handy shortcuts:

- Split editor: `Cmd+\` (macOS) or `Ctrl+\` (Windows/Linux).
- Toggle preview: `Shift+Cmd+V` (macOS) or `Shift+Ctrl+V` (Windows/Linux).
- Markdown snippets: `Ctrl+Space` (all platforms).

## Embedded Documentation

The extension includes rich embedded documentation accessible through:

- **Welcome Screen**: Automatically appears on first install or after updates (can be disabled)
- **Documentation Panel**: Access via Command Palette → "Hosanna UI: Open Hosanna Documentation"
- **What's New View**: Located in VS Code Explorer sidebar showing key features
- **Hosanna UI Docs**: Direct link to official Hosanna UI documentation
- **API Reference**: Direct link to Hosanna UI API documentation

## For More Information

- [VS Code Markdown Support](http://code.visualstudio.com/docs/languages/markdown)
- [Markdown Syntax Reference](https://help.github.com/articles/markdown-basics/)

**Enjoy!**
