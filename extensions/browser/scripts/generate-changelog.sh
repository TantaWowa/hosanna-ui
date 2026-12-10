#!/usr/bin/env bash
# Generate an AI-powered changelog using xAI.
#
# Usage: ./scripts/generate-changelog.sh [tag]
#   tag: The current release tag (e.g., v1.3.0). Used to find the previous tag.
#
# Requires: XAI_API_KEY environment variable
#
# Outputs: Updates CHANGELOG.md in the repo root

set -e

CURRENT_TAG="${1:-}"

if [ -z "$XAI_API_KEY" ]; then
  echo "Skipping changelog generation (XAI_API_KEY not set)"
  exit 0
fi

# Find the previous tag to diff against
if [ -n "$CURRENT_TAG" ]; then
  PREV_TAG=$(git tag -l "v*" | sort -V | grep -B1 "^${CURRENT_TAG}$" | head -1 || echo "")
  if [ "$PREV_TAG" = "$CURRENT_TAG" ] || [ -z "$PREV_TAG" ]; then
    PREV_TAG=""
  fi
fi

if [ -n "$PREV_TAG" ]; then
  echo "Generating changelog from $PREV_TAG to $CURRENT_TAG"
  if npx ai-changelog-generator --from "$PREV_TAG" --provider xai > CHANGELOG.md 2>&1; then
    echo "Changelog generated successfully"
  else
    echo "Changelog generation failed, keeping existing CHANGELOG.md"
  fi
else
  LATEST_TAG=$(git tag -l "v*" | sort -V | tail -1 || echo "")
  if [ -n "$LATEST_TAG" ]; then
    echo "Generating changelog from $LATEST_TAG"
    if npx ai-changelog-generator --from "$LATEST_TAG" --provider xai > CHANGELOG.md 2>&1; then
      echo "Changelog generated successfully"
    else
      echo "Changelog generation failed, keeping existing CHANGELOG.md"
    fi
  else
    echo "No tags found, generating full changelog"
    if npx ai-changelog-generator --provider xai > CHANGELOG.md 2>&1; then
      echo "Changelog generated successfully"
    else
      echo "Changelog generation failed, keeping existing CHANGELOG.md"
    fi
  fi
fi
