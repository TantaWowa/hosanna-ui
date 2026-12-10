---
sidebar_position: 9
id: testing-regression-ci
title: Running in CI
description: Run the Hosanna sample regression suite in CI and retain actionable failure artifacts.
---

# Running in CI

Run the small owned-browser suite on pull requests. It requires no external browser server: Hosanna global setup starts the debugger, `hst run`, Vite, and Chromium and waits for actual port/readiness signals.

This example uses the generated app starter and its checked-in lockfile.

## GitHub Actions example

```yaml
name: Regression tests

on:
  pull_request:
  push:
    branches: [main]

jobs:
  regression-web:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read

    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: npm
          cache-dependency-path: package-lock.json

      - name: Install dependencies
        run: npm ci --no-audit --no-fund

      - name: Prepare the app
        run: npm run setup

      - name: Install Chromium and system dependencies
        run: npm exec -- playwright install --with-deps chromium

      - name: Run browser regression suite
        run: npm run test:ui

      - name: Upload regression report and diagnostics
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: regression-web-${{ github.run_id }}
          path: test-results/
          if-no-files-found: warn
          retention-days: 14
```

The application manifest and lockfile pin the framework and tools. This browser job needs neither a framework repository checkout nor the compiler. Install the pinned npm compiler in the separate Roku build job; no compiler-key secret is required.

Before copying this into another application, use its checked-in CI regression
script and restore only the source and build-config overlays it actually needs.
An application-owned workflow may combine this job with lint, build, and unit checks. Its checked-in scripts and
lockfile remain authoritative.

## Runtime and dependency setup

- Read the Node version from `.nvmrc` or the repository's supported equivalent.
- Use `npm ci`, not a floating install.
- Cache npm's download cache through `setup-node`; do not cache generated build config containing secrets.
- Install the Chromium revision matched by the locked Playwright dependency.
- Let global setup start and stop the application. Do not add an arbitrary sleep or a second manually started Vite server.

## Parallelism, retries, and timeouts

A Hosanna Vitest project owns one application runtime and one fixed port set. Keep `fileParallelism: false`, `maxWorkers: 1`, and non-concurrent sequencing inside that project.

If CI sharding is required, give every shard a distinct management/app/Vite/browser port set and artifact root. The shared launcher does not allocate independent shard ports automatically.

Vitest owns test retry policy. Prefer no local retries and at most a small CI-only retry count after tests are deterministic; a retry must not replace state reset or readiness waits. Keep launch timeout (`HS_TEST_TIMEOUT_MS`/`config.timeoutMs`), Vitest `hookTimeout`, and `testTimeout` aligned with the slowest supported target.

In the app starter, `npm run test:ui` runs Vitest with `vitest.ui.config.ts`. That config uses one worker and a 120-second limit for each hook and test.

## Artifacts and failure status

Upload the whole artifact directory with `if: always()` so reports survive both passing and failing test steps. A failed Vitest assertion still returns a non-zero command status; artifact upload must not mask it.

The artifact can include:

- `report.html` and `report.json`;
- named proof screenshots and state;
- automatic failure screenshot, hierarchy, focus, debugger context, logs, and commands;
- actual and diff PNGs from visual comparison;
- full-run WebM, MP4, or MOV when enabled for a supported target.

After downloading the artifact, open `<testRunId>/report.html`, not the redirect if your artifact viewer rewrites relative paths.

## Environment variables and secrets

The app starter browser suite should not require an external service or user credential. If an application does:

- map the value with `envSecret(...)`;
- expose it only to the test step;
- never echo it or put it in build-config source;
- avoid video for a flow that renders the secret;
- do not run secret-dependent jobs for untrusted fork pull requests.

## Recommended branch policy

Require the fast browser regression job for changes that affect runtime
navigation, input, rendering, or sample rigs. Report browser simulator and
physical Roku results separately so each result identifies the environment
it exercised.

For investigation steps, see [Reports and Failure Investigation](./reports-and-failures.md).

Hosanna applications target Roku. Develop in the web simulator, then validate on Roku hardware.
