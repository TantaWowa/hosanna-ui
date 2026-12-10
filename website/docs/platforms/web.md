---
id: platforms-web
title: Web simulator
description: Use the browser development simulator for Roku applications.
---

# Web simulator

The web simulator runs your Roku application during development. Use it for fast feedback on TypeScript, AppConfig, layout, focus, navigation and state.

```bash
npx hst run browser dev emulator
```

Choose a Roku display profile and use the keyboard to simulate remote input. Hosanna DevTools can inspect framework views, focus, logs and state.

Production applications are built for Roku:

```bash
npx hst build roku prod device
```

Finish release validation on Roku hardware. Simulator results do not establish device performance or protected-playback support.

See [Developing in the web simulator](../environment-setup-building-for-web.md) and [Roku](./roku.md).
