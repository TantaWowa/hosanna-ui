---
sidebar_position: 2
id: testing-regression-setup
title: Installation and Setup
description: Configure a Hosanna project for its first launched Vitest regression test.
---

# Installation and Setup

The testing API is exported by `@tantawowa/hosanna-tools`; it is not a separate Playwright test project. A project needs Hosanna Tools, a compatible Vitest version, generated application sources, and the configuration that already lets `hst run` launch the application.

## Prerequisites

- The Node.js version required by your Hosanna application. The app starter requires Node.js 24.17.0 or newer within Node 24.
- npm 11 and the committed `package-lock.json` in your application.
- A runnable Hosanna browser emulator.
- Any ignored build-config secret overlays required by the application.
- Chromium installed for the Playwright version bundled with Hosanna Tools.

From a clean checkout, install exactly the locked dependencies:

```bash
npm ci
```

Integrate the framework dependency declared in the application:

```bash
npx hst sdk:install
```

These instructions require an application migrated to Hosanna UI 2 and Tools 5. Older sample checkouts still using source-selection scripts need the [npm migration](../../workflow-sdk-source-distribution.md#migrate-an-existing-application) first, including review of application-specific scripts and local file dependencies. Tools 5 supports Vitest `>=3.2.0 <5`.

The browser suite needs no compiler or compiler key. npm installs the framework, and HST repairs the app's source links.

Install Chromium from the generated app:

```bash
npm exec -- playwright install chromium
```

On Linux CI workers, add `--with-deps` to install system dependencies.

## Recommended layout

```text
integration/
  __screenshots__/
    browser-web/
  fixture.ts
  global-setup.ts
  hosanna-test.config.ts
  smoke/
    launch.test.ts
  support/
vitest.integration.config.ts
```

Generated output belongs in `test-results/` and should be ignored. Approved baselines below `integration/__screenshots__/` are source files and should be reviewed and committed.

## Configure the Hosanna runtime

The application configuration has three layers:

1. normal Hosanna application/build configuration;
2. `HosannaTestConfig`, which selects the launch target, ports, artifacts, and preconditions;
3. `HS_TEST_PLATFORM` and `HS_TEST_TARGET`, which may select a platform/target for a run.

The test-only `buildConfig` overlay is merged last for a non-production launch. Use it for non-secret test flags such as remote debugging. The launcher rejects this overlay for `prod`; do not use it to bypass production configuration.

```typescript
import { fileURLToPath } from 'node:url';
import { defineHosannaTestConfig } from '@tantawowa/hosanna-tools/testing';

const cwd = fileURLToPath(new URL('../', import.meta.url));

export default defineHosannaTestConfig({
  cwd,
  appName: 'my-app',
  environment: 'dev',
  artifactDirectory: 'test-results',
  timeoutMs: 60_000,
  buildConfig: {
    remoteDebug: {
      isEnabled: true,
      isStartServerByDefault: true,
    },
    mcp: { isEnabled: true },
  },
});
```

Use unique ports when another Hosanna runtime is likely to be running. The launcher checks the debugger, app, Vite, and browser ports before startup and fails with the occupied port list rather than silently attaching to another run.

## Connect Vitest

Global setup owns application launch and teardown. The worker fixture creates a scoped client for each test.

```typescript title="integration/global-setup.ts"
import { createHosannaGlobalSetup } from '@tantawowa/hosanna-tools/testing/vitest';
import config from './hosanna-test.config';

export default createHosannaGlobalSetup(config);
```

```typescript title="integration/fixture.ts"
import { createHosannaVitest } from '@tantawowa/hosanna-tools/testing/vitest/fixture';
import config from './hosanna-test.config';

export const { test, expect } = createHosannaVitest(config);
```

```typescript title="vitest.integration.config.ts"
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { createHosannaReporter } from '@tantawowa/hosanna-tools/testing/vitest/reporter';
import config from './integration/hosanna-test.config';

export default defineConfig({
  root: fileURLToPath(new URL('./integration', import.meta.url)),
  test: {
    include: ['**/*.test.ts'],
    globalSetup: ['./global-setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    reporters: ['default', createHosannaReporter(config)],
  },
});
```

A single runtime is shared by the files in the run, so keep file parallelism disabled and use a named precondition to reset state before every test.

## Environment variables

The shared launcher understands these general selectors:

| Variable | Purpose |
| --- | --- |
| `HS_TEST_PLATFORM` | `browser` for the simulator or `roku` for hardware |
| `HS_TEST_TARGET` | `web` for the simulator or `device` for Roku |
| `HS_TEST_TIMEOUT_MS` | Overrides application launch timeout |
| `HS_TEST_DEVICE` | Selects a concrete configured test device or desktop preset |
| `HS_TEST_ASSET_SERVER_BASE_URL` | Samples config override for the LAN-reachable server serving `public/`, including generated AppConfig assets |
| `HS_TEST_STREAM_BASE_URL` | Credential-free HTTP(S) fixture root included in physical-TV package policy and test launch metadata |
| `HS_TEST_STREAM_ORIGIN` | Optional exact origin assertion; when set, it must equal the origin derived from `HS_TEST_STREAM_BASE_URL` |
| `HS_TEST_HEADED` | A project convention used by reference configs to set `headless: false` when `1` |
| `HS_TEST_VIDEO` | A project convention used by reference configs to disable video when `0` |
| `HS_UPDATE_SCREENSHOTS` | Creates or replaces visual baselines when `1` |
| `HOSANNA_TEST_VERBOSE` | Streams owned runtime/browser output when `1` |

Roku device runs also require the configured device IP and developer password variables. See [Devices, Browsers, and Input Methods](./devices-and-input.md).

### Serve assets for physical Roku

If your app loads assets or media fixtures over HTTP, start its server on an address reachable from the reserved Roku and point your test configuration at that address. The application owns its fixture URLs and server commands.

## First run

From either generated app starter, run its browser journey:

```bash
npm run test:ui
```

A successful run prints the path to `test-results/<testRunId>/report.html` and updates `test-results/latest.html`. For the custom `integration/` layout above, use `npx vitest run --config vitest.integration.config.ts`.

See [Writing and running tests](./writing-and-running.md) for test selection.
