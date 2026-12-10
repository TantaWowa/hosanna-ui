#!/bin/bash
# fix-cursor.sh
#
# Restart Cursor when it runs out of file handles.
# Run this script to forcefully kill Cursor and related processes (vitest workers,
# esbuild, js-debug Edge, etc.) that may be holding file descriptors.
#
# Usage: ./scripts/fix-cursor.sh
# Then reopen Cursor manually.

fnuke() {
  echo "=== Before cleanup ==="
  sysctl kern.num_files

  echo ""
  echo "Killing Cursor and all related processes..."

  # Kill Cursor main app
  pkill -9 -f "Cursor.app" 2>/dev/null

  # Kill Cursor Helper processes
  pkill -9 -f "Cursor Helper" 2>/dev/null

  # Kill orphaned vitest workers
  pkill -9 -f "vitest.explorer" 2>/dev/null

  # Kill orphaned esbuild processes from projects
  pkill -9 -f "node_modules.*esbuild" 2>/dev/null

  # Kill Microsoft Edge spawned by Cursor (js-debug)
  pkill -9 -f "Microsoft Edge.*Cursor" 2>/dev/null

  # Kill any node processes in .cursor directory
  pkill -9 -f "\.cursor/extensions" 2>/dev/null

  sleep 2

  echo ""
  echo "=== After cleanup ==="
  sysctl kern.num_files

  echo ""
  echo "Remaining node processes:"
  pgrep -l node 2>/dev/null || echo "  (none)"
}

fnuke
