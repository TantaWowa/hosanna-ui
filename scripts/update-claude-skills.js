#!/usr/bin/env node

/**
 * Installs/updates the hosanna-debugger MCP server and skills for Claude Code,
 * reading from .cursor/mcp.json and .cursor/skills/.
 *
 * Usage: node scripts/update-claude-skills.js
 */

const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const projectRoot = path.resolve(__dirname, '..');
const cursorDir = path.join(projectRoot, '.cursor');
const claudeDir = path.join(projectRoot, '.claude');
const mcpFile = path.join(cursorDir, 'mcp.json');
const skillsSrc = path.join(cursorDir, 'skills');

console.log(`Project root: ${projectRoot}`);

// --- MCP Servers ---

if (!fs.existsSync(mcpFile)) {
  console.error(`Error: ${mcpFile} not found`);
  process.exit(1);
}

const mcpConfig = JSON.parse(fs.readFileSync(mcpFile, 'utf8'));

console.log('\n=== Installing MCP servers ===');

for (const [name, server] of Object.entries(mcpConfig.mcpServers || {})) {
  // Remove existing (ignore failure)
  spawnSync('claude', ['mcp', 'remove', name], { stdio: 'ignore' });

  // Positional args (<name> <commandOrUrl>) must come before -e flags,
  // because -e <env...> is variadic and consumes all subsequent non-flag args.
  const args = ['mcp', 'add', name, server.command];
  const serverArgs = server.args || [];
  if (serverArgs.length > 0) {
    args.push(...serverArgs);
  }
  args.push('--transport', 'stdio', '--scope', 'project');

  for (const [key, value] of Object.entries(server.env || {})) {
    args.push('-e', `${key}=${value}`);
  }

  console.log(`  Adding: ${name} (${server.command})`);

  const result = spawnSync('claude', args, { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`  Failed to add MCP server '${name}' (exit ${result.status})`);
  } else {
    console.log(`  Installed MCP server: ${name}`);
  }
}

// --- Skills ---

console.log('\n=== Installing skills ===');

if (!fs.existsSync(skillsSrc)) {
  console.log(`  No skills directory at ${skillsSrc} — skipping.`);
  process.exit(0);
}

for (const entry of fs.readdirSync(skillsSrc, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;

  const skillName = entry.name;
  const skillDir = path.join(skillsSrc, skillName);

  // Find source file (skill.md or SKILL.md)
  const srcFile = ['skill.md', 'SKILL.md']
    .map(f => path.join(skillDir, f))
    .find(f => fs.existsSync(f));

  if (!srcFile) {
    console.log(`  Skipping ${skillName} — no skill.md found`);
    continue;
  }

  const destDir = path.join(claudeDir, 'skills', skillName);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcFile, path.join(destDir, 'SKILL.md'));
  console.log(`  Installed skill: ${skillName} → .claude/skills/${skillName}/SKILL.md`);
}

console.log('\nDone. Restart your Claude Code session to pick up changes.');
