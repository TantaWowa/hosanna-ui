---
id: platforms-web
title: Web simulator
description: Use the browser development simulator for Roku applications.
---

# Web simulator

The browser emulator runs your Roku app on your computer. Use it to try
changes to layout, focus, navigation and app state before you sideload a
device build.

For a standalone BrightScript ZIP, [check SceneGraph support](./scenegraph-coverage.md)
or [contribute a missing node or behavior](./contribute-scenegraph.md).

From a [starter app](../environment-setup-getting-started.md), set up the
SDK and start the development server.

```bash
npm run setup
npm run dev
```

Open the URL printed in the terminal. A new starter opens on **Home**.
Use the arrow keys to move, **Enter** for **OK** and **Backspace** for
**Back**. Hosanna DevTools can inspect views, focus, logs and state.
Stop the server with **Ctrl+C**.

On a local app starter, **JavaScript** runs the fast Vite build.
Choose **BrightScript** in the device toolbar, then **Restart** to
[run the HSC channel in the same tab](./scenegraph-coverage.md#compare-javascript-and-generated-hosanna-brightscript).
Choose **JavaScript** and **Restart** to return. Each restart opens the
app at its launch state with the same URL arguments and device preset.

[Build for Roku](../environment-setup-building-for-roku.md) to check
performance and protected playback. If you are comparing a hosted app
on [BrightScript and Hermes](../roku-runtimes.md#switch-runtimes), run
both packages on the same device.

See [Developing in the web simulator](../environment-setup-building-for-web.md) and [Roku](./roku.md).
