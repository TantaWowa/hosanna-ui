#!/usr/bin/env node
/**
 * Applies worktree color from .vscode/.worktree-color.json to workspace file
 * This allows colors to be applied without causing git diffs (color file is gitignored)
 */
const fs = require('fs');
const path = require('path');

const workspaceRoot = process.cwd();
const colorFile = path.join(workspaceRoot, '.vscode', '.worktree-color.json');
const workspaceFile = path.join(workspaceRoot, 'hosanna-ui.code-workspace');

// Read color file
let colorData;
try {
  colorData = JSON.parse(fs.readFileSync(colorFile, 'utf-8'));
} catch (error) {
  console.error(`Error reading color file: ${error.message}`);
  process.exit(1);
}

const primaryColor = colorData.primaryColor;
const inactiveColor = colorData.inactiveColor;

// Read workspace file
let workspaceContent;
try {
  workspaceContent = fs.readFileSync(workspaceFile, 'utf-8');
} catch (error) {
  console.error(`Error reading workspace file: ${error.message}`);
  process.exit(1);
}

// Strip comments and trailing commas
let lines = workspaceContent.split('\n');
const cleanedLines = [];
for (const line of lines) {
  if (line.includes('//')) {
    const quoteCount = line.substring(0, line.indexOf('//')).split('"').length - 1;
    if (quoteCount % 2 === 0) {
      cleanedLines.push(line.substring(0, line.indexOf('//')).trimEnd());
      continue;
    }
  }
  cleanedLines.push(line);
}

let cleanedContent = cleanedLines.join('\n');
// Remove trailing commas before closing braces/brackets
cleanedContent = cleanedContent.replace(/,(\s*[}\]])/g, '$1');

// Parse JSON
let workspaceData;
try {
  workspaceData = JSON.parse(cleanedContent);
} catch (error) {
  console.error(`Error parsing workspace file: ${error.message}`);
  process.exit(1);
}

// Update color customizations
const colorCustomizations = {
  'titleBar.activeBackground': primaryColor,
  'titleBar.activeForeground': '#ffffff',
  'titleBar.inactiveBackground': inactiveColor,
  'titleBar.inactiveForeground': '#cccccc',
  'statusBar.background': primaryColor,
  'statusBar.foreground': '#ffffff'
};

if (!workspaceData.settings) {
  workspaceData.settings = {};
}
if (!workspaceData.settings['workbench.colorCustomizations']) {
  workspaceData.settings['workbench.colorCustomizations'] = {};
}

Object.assign(workspaceData.settings['workbench.colorCustomizations'], colorCustomizations);

// Write back (this will remove comments, but that's okay for workspace files)
fs.writeFileSync(workspaceFile, JSON.stringify(workspaceData, null, 2) + '\n');
console.log(`✅ Applied color scheme ${primaryColor} to workspace file`);
