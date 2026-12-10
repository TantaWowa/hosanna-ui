#!/bin/bash
set -e

echo "Setting up worktree..."

# Source nvm
if [ -f ~/.nvm/nvm.sh ]; then
  source ~/.nvm/nvm.sh && nvm use
else
  echo "⚠️  Warning: nvm not found at ~/.nvm/nvm.sh"
fi

# Install dependencies
if [ -f "package.json" ]; then
  echo "📦 Running npm install..."
  npm install
else
  echo "⚠️  Warning: package.json not found in current directory"
fi

# Generate color scheme - deterministic based on worktree name hash
WORKTREE_DIR=$(basename $(pwd))
PORT_HASH=$(echo -n "$WORKTREE_DIR" | cksum | awk '{print $1}')
# This ensures same worktree always gets same color (no git diffs)
# Use a predefined palette of distinct, vibrant colors
COLOR_PALETTE=(
  "#ff6347"  # Tomato red
  "#4169e1"  # Royal blue
  "#32cd32"  # Lime green
  "#ff8c00"  # Dark orange
  "#9370db"  # Medium purple
  "#00ced1"  # Dark turquoise
  "#ff1493"  # Deep pink
  "#00fa9a"  # Medium spring green
  "#ffd700"  # Gold
  "#dc143c"  # Crimson
  "#00bfff"  # Deep sky blue
  "#ff69b4"  # Hot pink
  "#7fff00"  # Chartreuse
  "#ff4500"  # Orange red
  "#1e90ff"  # Dodger blue
  "#da70d6"  # Orchid
  "#20b2aa"  # Light sea green
  "#ffa500"  # Orange
  "#ba55d3"  # Medium orchid
  "#00ff7f"  # Spring green
)
# Deterministically select color based on worktree name hash
COLOR_INDEX=$((PORT_HASH % ${#COLOR_PALETTE[@]}))
PRIMARY_COLOR=${COLOR_PALETTE[$COLOR_INDEX]}
echo "🎨 Generated color scheme: $PRIMARY_COLOR for worktree: $WORKTREE_DIR (deterministic)"

# Copy debug-flags files from project root to worktree
# Project root is where the worktrees folder is located (parent of worktrees directory)
# From worktree: worktrees/fix-compiler -> worktrees -> project root
WORKTREE_ROOT=$(pwd)
PROJECT_ROOT=$(cd "$WORKTREE_ROOT/../.." && pwd)

echo "📋 Copying debug-flags files from project root..."
echo "   Project root: $PROJECT_ROOT"
echo "   Worktree root: $WORKTREE_ROOT"

# Ensure assets/meta directory exists in worktree
mkdir -p "$WORKTREE_ROOT/assets/meta"

# Copy debug-flags files if they exist in project root
DEBUG_FLAGS_SOURCE="$PROJECT_ROOT/assets/meta"
DEBUG_FLAGS_TARGET="$WORKTREE_ROOT/assets/meta"

if [ -f "$DEBUG_FLAGS_SOURCE/debug-flags.json" ]; then
  cp "$DEBUG_FLAGS_SOURCE/debug-flags.json" "$DEBUG_FLAGS_TARGET/debug-flags.json"
  echo "✅ Copied debug-flags.json"
else
  echo "⚠️  debug-flags.json not found in project root (may not exist)"
fi

if [ -f "$DEBUG_FLAGS_SOURCE/debug-flags.dev.json" ]; then
  cp "$DEBUG_FLAGS_SOURCE/debug-flags.dev.json" "$DEBUG_FLAGS_TARGET/debug-flags.dev.json"
  echo "✅ Copied debug-flags.dev.json"
else
  echo "⚠️  debug-flags.dev.json not found in project root"
fi

# Copy platforms/roku/.vscode/.env file from project root to worktree
echo "📋 Copying platforms/roku/.vscode/.env from project root..."
ROKU_ENV_SOURCE="$PROJECT_ROOT/platforms/roku/.vscode/.env"
ROKU_ENV_TARGET="$WORKTREE_ROOT/platforms/roku/.vscode/.env"

if [ -f "$ROKU_ENV_SOURCE" ]; then
  # Ensure target directory exists
  mkdir -p "$WORKTREE_ROOT/platforms/roku/.vscode"
  cp "$ROKU_ENV_SOURCE" "$ROKU_ENV_TARGET"
  echo "✅ Copied platforms/roku/.vscode/.env"
else
  echo "⚠️  platforms/roku/.vscode/.env not found in project root (may not exist)"
fi

# Generate VS Code color customizations
echo "🎨 Setting up VS Code color scheme..."
VSCODE_SETTINGS_DIR="$WORKTREE_ROOT/.vscode"
mkdir -p "$VSCODE_SETTINGS_DIR"

VSCODE_SETTINGS_FILE="$VSCODE_SETTINGS_DIR/settings.json"
COLOR_STORAGE_FILE="$VSCODE_SETTINGS_DIR/.worktree-color.json"

# Generate inactive background color (primary color with transparency)
INACTIVE_COLOR="${PRIMARY_COLOR}88"

# Store color in gitignored file for reference (won't cause git diffs)
cat > "$COLOR_STORAGE_FILE" << EOF
{
  "primaryColor": "$PRIMARY_COLOR",
  "inactiveColor": "$INACTIVE_COLOR",
  "generatedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF
echo "💾 Stored color scheme in .vscode/.worktree-color.json (gitignored)"

# Function to update color customizations in JSON file
update_color_customizations() {
  local json_file="$1"
  local file_type="$2"

  if command -v python3 &> /dev/null; then
    python3 << EOF
import json
import sys
import re

json_file = "$json_file"
primary_color = "$PRIMARY_COLOR"
inactive_color = "$INACTIVE_COLOR"

# Read file content
try:
    with open(json_file, 'r') as f:
        content = f.read()
except FileNotFoundError:
    print(f"Error: File {json_file} not found")
    sys.exit(1)

# Strip single-line comments (// ...) but preserve strings
# This is a simple approach - remove // comments that aren't in strings
lines = content.split('\n')
cleaned_lines = []
for line in lines:
    # Simple check for // comments (not perfect but works for most cases)
    if '//' in line:
        # Check if // is inside a string (simple heuristic)
        quote_count_before_comment = line[:line.index('//')].count('"')
        if quote_count_before_comment % 2 == 0:
            # Even number of quotes before // means we're not in a string
            line = line[:line.index('//')].rstrip()
    cleaned_lines.append(line)

cleaned_content = '\n'.join(cleaned_lines)

# Remove trailing commas before closing braces/brackets (common in JSONC)
# This regex handles: ,\s*} and ,\s*]
import re
cleaned_content = re.sub(r',(\s*[}\]])', r'\1', cleaned_content)

try:
    data = json.loads(cleaned_content)
except json.JSONDecodeError as e:
    print(f"Error: Could not parse JSON in {json_file}: {e}")
    sys.exit(1)

# Create color customizations
color_customizations = {
    "titleBar.activeBackground": primary_color,
    "titleBar.activeForeground": "#ffffff",
    "titleBar.inactiveBackground": inactive_color,
    "titleBar.inactiveForeground": "#cccccc",
    "statusBar.background": primary_color,
    "statusBar.foreground": "#ffffff"
}

# Handle workspace file structure
if "settings" in data:
    # Workspace file structure
    if "workbench.colorCustomizations" not in data["settings"]:
        data["settings"]["workbench.colorCustomizations"] = {}
    data["settings"]["workbench.colorCustomizations"].update(color_customizations)
else:
    # Regular settings.json structure
    if "workbench.colorCustomizations" not in data:
        data["workbench.colorCustomizations"] = {}
    data["workbench.colorCustomizations"].update(color_customizations)

# Write back
with open(json_file, 'w') as f:
    json.dump(data, f, indent=2)
    f.write('\n')
EOF
    return $?
  else
    return 1
  fi
}

# Update or create settings.json
if [ -f "$VSCODE_SETTINGS_FILE" ]; then
  if update_color_customizations "$VSCODE_SETTINGS_FILE" "settings"; then
    echo "✅ Updated VS Code color scheme in settings.json"
  else
    echo "⚠️  Failed to update settings.json (python3 required)"
  fi
else
  # File doesn't exist, create it with color customizations
  cat > "$VSCODE_SETTINGS_FILE" << EOF
{
  "workbench.colorCustomizations": {
    "titleBar.activeBackground": "$PRIMARY_COLOR",
    "titleBar.activeForeground": "#ffffff",
    "titleBar.inactiveBackground": "$INACTIVE_COLOR",
    "titleBar.inactiveForeground": "#cccccc",
    "statusBar.background": "$PRIMARY_COLOR",
    "statusBar.foreground": "#ffffff"
  }
}
EOF
  echo "✅ Created VS Code settings.json with color scheme"
fi

# Update workspace file with color customizations
# Using deterministic color ensures no git diffs (same worktree = same color)
WORKSPACE_FILE="$WORKTREE_ROOT/hosanna-ui.code-workspace"
if [ -f "$WORKSPACE_FILE" ]; then
  if update_color_customizations "$WORKSPACE_FILE" "workspace"; then
    echo "✅ Updated VS Code color scheme in hosanna-ui.code-workspace"
  else
    echo "⚠️  Failed to update workspace file (python3 required)"
  fi
else
  echo "ℹ️  Workspace file not found, skipping workspace color scheme update"
fi

echo "✅ Worktree setup complete!"
