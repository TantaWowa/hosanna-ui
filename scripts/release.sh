#!/usr/bin/env bash
# Preview locally; publish the validated npm SDK only from the trusted workflow.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

BUMP_TYPE=""
DRY_RUN=""
ALLOW_BRANCH=""
for arg in "$@"; do
  case "$arg" in
    current|major|minor|patch) BUMP_TYPE="$arg" ;;
    --dry-run|--dry) DRY_RUN="1" ;;
    --allow-branch) ALLOW_BRANCH="1" ;;
    *) echo "Unsupported release argument: $arg" >&2; exit 1 ;;
  esac
done
if [ -z "$BUMP_TYPE" ]; then
  echo 'Usage: npm run release -- <current|major|minor|patch> [--dry-run] [--allow-branch]' >&2
  exit 1
fi
TARGET_VERSION=$(node --input-type=module - "$BUMP_TYPE" <<'NODE'
import fs from 'node:fs';
import { calculateReleaseVersion } from './scripts/release-source-policy.mjs';
console.log(calculateReleaseVersion(JSON.parse(fs.readFileSync('package.json', 'utf8')).version, process.argv[2]));
NODE
)
if [ -n "$DRY_RUN" ]; then
  npm run generate
  npm run lint
  npm run package:source -- --version "$TARGET_VERSION"
  npm run test:strict-sdk-consumer -- --artifact "dist/source/tantawowa-hosanna-ui-${TARGET_VERSION}.tgz"
  echo "Validated npm release preview for @tantawowa/hosanna-ui@${TARGET_VERSION}"
  exit 0
fi
if [ "${GITHUB_ACTIONS:-}" != "true" ] || [ "${GITHUB_REF:-}" != "refs/heads/main" ] || [ "${GITHUB_REPOSITORY:-}" != "TantaWowa/hosanna-ui" ]; then
  echo 'Publication requires the trusted release.yml GitHub Actions workflow. Use --dry-run for a local preview.' >&2
  exit 1
fi
if [ -z "${ACTIONS_ID_TOKEN_REQUEST_URL:-}" ] || [ -z "${ACTIONS_ID_TOKEN_REQUEST_TOKEN:-}" ]; then
  echo 'The framework npm trusted publisher requires GitHub Actions OIDC permission.' >&2
  exit 1
fi
export HOSANNA_NPM_DIST_TAG="${HOSANNA_NPM_DIST_TAG:-latest}"
BRANCH=$(git branch --show-current)
if [ "$BRANCH" != "main" ] && [ -z "$ALLOW_BRANCH" ]; then
  echo "Use --allow-branch for the workflow's pinned release branch." >&2
  exit 1
fi
if [ "$BUMP_TYPE" = "current" ]; then
  npx release-it --no-increment --ci
else
  npx release-it "$TARGET_VERSION" --ci
fi
