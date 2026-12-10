#!/usr/bin/env bash
# Upload the exact validated archive; the monorepo release runner owns versions/tags.
set -euo pipefail

ARTIFACT="${1:?Usage: publish-stores.sh /path/to/extension.zip}"
test -f "$ARTIFACT"
ARTIFACT="$(cd -- "$(dirname -- "$ARTIFACT")" && pwd)/$(basename -- "$ARTIFACT")"
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/.."
REQUESTED=false
CHROME_REQUESTED=false
EDGE_REQUESTED=false

require_values() {
  for name in "$@"; do
    if [[ ! "${!name:-}" =~ [^[:space:]] ]]; then
      echo "Missing browser store credential: $name" >&2
      exit 1
    fi
  done
}

# Validate every selected store before the first upload, including direct invocation.
if [ -n "${CHROME_EXTENSION_ID:-}${CHROME_PUBLISHER_ID:-}${CHROME_CLIENT_ID:-}${CHROME_CLIENT_SECRET:-}${CHROME_REFRESH_TOKEN:-}" ]; then
  require_values CHROME_EXTENSION_ID CHROME_PUBLISHER_ID CHROME_CLIENT_ID CHROME_CLIENT_SECRET CHROME_REFRESH_TOKEN
  REQUESTED=true
  CHROME_REQUESTED=true
fi

if [ -n "${EDGE_PRODUCT_ID:-}${EDGE_CLIENT_ID:-}${EDGE_API_KEY:-}" ]; then
  require_values EDGE_PRODUCT_ID EDGE_CLIENT_ID EDGE_API_KEY
  REQUESTED=true
  EDGE_REQUESTED=true
fi

if [ "$REQUESTED" = false ]; then
  echo 'No browser store credentials configured; no artifact was published.' >&2
  exit 1
fi

if [ "$CHROME_REQUESTED" = true ]; then
  node scripts/publish-chrome.mjs "$ARTIFACT"
fi
if [ "$EDGE_REQUESTED" = true ]; then
  node scripts/publish-edge.mjs "$ARTIFACT"
fi
