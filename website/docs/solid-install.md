---
id: solid-install
title: Install Hosanna SolidJS
description: Install Hosanna SolidJS from npm, start the Roku emulator and choose how to use SolidJS with BrightScript or Hermes.
---

# Install Hosanna SolidJS

## Get started {#install-the-extension}

Install `@tantawowa/hosanna-solid` once for both BrightScript and Hermes.
Use Node.js 24.17.0 or later in the 24.x line and npm 11. Choose the
instructions for your project, then [start the app](#start-the-app).

### Existing Hosanna app

If you already have a Hosanna Tools 5.4.0 starter, run this command
in the folder containing `package.json`.

```bash
npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.0
```

Using older packages? [Upgrade them together in one npm command](./solid-migration.md#add-one-screen-to-an-existing-hosanna-app).

### New Hosanna app

From the directory where you keep your projects, create a starter.
`--no-install` lets npm install the starter and SolidJS together.

```bash
npx --yes --package @tantawowa/hosanna-tools@5.4.0 hst template:create my-app --no-install
cd my-app
npm install --save-dev --save-exact @tantawowa/hosanna-solid@0.1.0
```

### Start the app

From the app folder, run the starter’s setup script and start the Roku emulator.

```bash
npm run setup
npm run dev
```

Open the URL printed in the terminal. A new app opens on **Home** with
**Browse** in the menu. Installing SolidJS leaves your existing screens
unchanged. Press **Ctrl+C** in the terminal to stop the server.

To check the installed version, run `npm ls @tantawowa/hosanna-solid --depth=0`.
You should see `@tantawowa/hosanna-solid@0.1.0`.

## Packages

The starter already includes Hosanna UI, Tools, the compiler and the ESLint
plugin. Hosanna SolidJS adds the Roku SDK packages, including the tools
for Hermes.

| Package | What it provides |
| --- | --- |
| [`@tantawowa/hosanna-solid`](https://www.npmjs.com/package/@tantawowa/hosanna-solid) | Types and bindings for Hosanna screens, navigation, focus, collections and background tasks. |
| `@roku-sdk/solid` | Roku’s SolidJS primitives for reactive state and effects. |
| `@roku-sdk/components` and `@roku-sdk/navigation` | Roku’s UI components and screen navigation. |
| `@roku-sdk/flex-grid` | A grid that reuses cells as the viewer scrolls. |
| `@roku-sdk/rsg-ts` and `@roku-sdk/interfaces` | SceneGraph APIs and TypeScript definitions. |
| `@roku-sdk/tooling` | The Roku tools that build the JavaScript bundle for Hermes. |
| `@tantawowa/hosanna-ui` | The app framework that runs screens and handles input on Roku. |
| `@tantawowa/hosanna-tools` | The `hst` command that creates projects, generates screen modules and builds the app. |
| `@tantawowa/hsc` | The compiler that translates TypeScript to BrightScript. |
| `@tantawowa/hosanna-eslint-plugin` | Lint rules that check for unsupported patterns before you build. |

The BrightScript build supports a [subset of Roku’s APIs](./solid-api.md).
See the [npm reference](./references-npm.md#distribution-roles) for
the versions in the starter.

## Choose an integration {#register-a-screen}

| If you want to… | Start here |
| --- | --- |
| Use Hosanna navigation, focus and tasks from Solid | [Add a hosted screen with extensions](./solid-first-screen.md) |
| Keep input and navigation in your Hosanna app | [Pass callbacks to a hosted screen](./solid.md#add-a-counter-to-baseapp) |
| Run a Roku SDK app that owns its own Scene | [Build a standalone Solid app](./solid-standalone.md). This path uses a separate setup without the Hosanna starter. |

You can also [write your own extension](./solid-extensions.md) or
[migrate an existing screen](./solid-migration.md).

## Choose a Roku runtime

For a hosted app, [switch between Hosanna and Hermes](./roku-runtimes.md#switch-runtimes)
by choosing which build to launch. Both builds use the same installation
and screens. Switching restarts the app.

### Hosanna on BrightScript {#build-for-brightscript}

The [standard Roku build](./solid-first-screen.md#build-for-brightscript)
runs on SceneGraph 1.3. It uses a regular timer by default. The optional
[input-driven clock](./roku-runtimes.md#enable-the-input-driven-clock)
lets the app sleep between updates.

### Experimental Hermes {#try-experimental-hermes}

For a hosted app on a developer-enabled Roku running OS 16 or later,
[build a separate Hermes package](./solid-first-screen.md#try-experimental-hermes).
It runs the UI in JavaScript and keeps background tasks in BrightScript.
Start from a regular timer build. Hermes schedules its own frames after launch.

![BrightScript runs the standard build. Hermes uses a separate developer build with the same Solid screen and native Task.](/img/diagrams/solid-hosted-builds.svg "diagram:solid-hosted-builds")

## More help {#find-the-next-guide}

- <span id="troubleshooting"></span>[Troubleshoot setup and builds](./solid-first-screen.md#troubleshooting)
- <span id="disable-or-remove-an-extension"></span>[Disable or remove an extension](./solid-first-screen.md#disable-or-remove-an-extension)
