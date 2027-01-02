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

## Local fixtures and isolated preview presets

Use `hst preview` with `--fixtures`, `--recordings`, `--dev-endpoint`, and
`--preset` to run JavaScript or BrightScript previews against deterministic
local responses without touching production services:

```bash
npx hst preview ./platforms/roku/src \
  --fixtures ./preview/fixtures.json \
  --preset ./preview/presets.json#living-room \
  --session room-a
```

- Each preview session owns an isolated synthetic registry, device preset, and
  fixture sequence state. Two concurrent sessions never share registry keys or
  browser `localStorage`.
- Resetting a session restores its initial preset seed without altering other
  sessions or modifying the original fixture or preset files.
- Session state is ephemeral by default. Pass `--session <id> --reuse-session --state-dir <path>`
  only when you explicitly want to retain registry and device changes across restarts,
  or add `--reset-session` to clear saved state before launch.
- Unmatched URLs fail locally without live fallback. Opt-in `--dev-endpoint` URLs
  are restricted to loopback hosts (`127.0.0.1`, `localhost`, `::1`), strip
  credential headers, and block external redirects. Keep raw media, third-party
  packages, and credentials outside Git.

See [HST Preview options and JSON examples](../tools-hst-command-reference.md#preview),
[Developing in the web simulator](../environment-setup-building-for-web.md), and
[Roku](./roku.md).
