#!/usr/bin/env bash
set -euo pipefail

# Persistent macOS open-files (maxfiles) setup for Hosanna dev.
#
# What this does:
# 1) Installs a LaunchAgent that runs at login and sets:
#      launchctl limit maxfiles <SOFT> <HARD>
#    This fixes GUI-launched apps / Cursor tasks inheriting the default soft limit (often 256).
# 2) Ensures ~/.zprofile sets:
#      ulimit -n <SOFT>
#    So login shells (zsh -l, Cursor tasks) get a higher ulimit.
#
# Usage:
#   bash scripts/setup-macos-maxfiles.sh
#   SOFT=65536 HARD=200000 bash scripts/setup-macos-maxfiles.sh
#
# Verify (in the same terminal / task you run npm dev from):
#   launchctl limit maxfiles
#   ulimit -n
#
# Notes:
# - You must restart Cursor (fully quit + reopen) or log out/in for all GUI processes to inherit changes.
# - This script is safe to re-run; it updates the same plist + ~/.zprofile block.

SOFT="${SOFT:-65536}"
HARD="${HARD:-200000}"

if ! [[ "$SOFT" =~ ^[0-9]+$ && "$HARD" =~ ^[0-9]+$ ]]; then
  echo "ERROR: SOFT and HARD must be integers. Got SOFT='$SOFT' HARD='$HARD'." >&2
  exit 1
fi
if (( HARD < SOFT )); then
  echo "ERROR: HARD ($HARD) must be >= SOFT ($SOFT)." >&2
  exit 1
fi

UID_NUM="$(id -u)"
LA_DIR="${HOME}/Library/LaunchAgents"
PLIST_PATH="${LA_DIR}/limit.maxfiles.plist"
LABEL="limit.maxfiles"
SERVICE="gui/${UID_NUM}/${LABEL}"

mkdir -p "$LA_DIR"

cat >"$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>Label</key>
    <string>${LABEL}</string>

    <key>ProgramArguments</key>
    <array>
      <string>/bin/launchctl</string>
      <string>limit</string>
      <string>maxfiles</string>
      <string>${SOFT}</string>
      <string>${HARD}</string>
    </array>

    <key>RunAtLoad</key>
    <true/>
  </dict>
</plist>
EOF

if command -v plutil >/dev/null 2>&1; then
  plutil -lint "$PLIST_PATH" >/dev/null
fi

echo "[maxfiles] Wrote LaunchAgent: ${PLIST_PATH}"

# Reload LaunchAgent (idempotent-ish)
set +e
launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" >/dev/null 2>&1
set -e
launchctl bootstrap "gui/${UID_NUM}" "$PLIST_PATH"
launchctl kickstart -k "$SERVICE" >/dev/null 2>&1 || true

echo "[maxfiles] Current launchctl limit maxfiles:"
launchctl limit maxfiles || true

# Ensure ~/.zprofile sets ulimit -n for login shells (Cursor tasks run `zsh -l`)
ZPROFILE="${HOME}/.zprofile"
BEGIN_MARKER="# >>> hosanna-ui maxfiles >>>"
END_MARKER="# <<< hosanna-ui maxfiles <<<"

ULIMIT_BLOCK=$(cat <<EOF
${BEGIN_MARKER}
# Ensure login shells inherit a higher open-file limit (required for large TS scans/watchers)
ulimit -n ${SOFT} 2>/dev/null || true
${END_MARKER}
EOF
)

touch "$ZPROFILE"
if grep -Fq "$BEGIN_MARKER" "$ZPROFILE"; then
  # Replace existing block
  tmp="$(mktemp)"
  awk -v begin="$BEGIN_MARKER" -v end="$END_MARKER" '
    $0==begin {inblock=1; next}
    $0==end {inblock=0; next}
    !inblock {print}
  ' "$ZPROFILE" >"$tmp"
  mv "$tmp" "$ZPROFILE"
fi

{
  echo ""
  echo "$ULIMIT_BLOCK"
} >>"$ZPROFILE"

echo "[ulimit] Updated ${ZPROFILE} (login shells)"

cat <<EOF

Done.

Next steps:
- Fully restart Cursor (Cmd+Q, reopen) OR log out/in so GUI processes inherit the new limits.
- Re-run in the same terminal/task you use for dev:
    launchctl limit maxfiles
    ulimit -n

If you still see maxfiles soft=256 in the failing environment, it means that environment
is not inheriting your user launchd domain; restart Cursor/log out-in is the usual fix.
EOF

