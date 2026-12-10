---
sidebar_position: 1
id: debugging-basics
title: Basics
description: Core debugging workflows for Browser, Roku, DevTools, logs, and generated output.
---

# Basics

## Debugging in Hosanna UI

For the fastest and most productive debugging experience, start with the
canonical browser emulator.

### Browser Debugging Advantages

- **JavaScript Debugger:**
  Use the browser's built-in JavaScript debugger to set breakpoints, step through code, and inspect variables.
- **Console Output:**
  View, filter, and clear logs in the browser console. Click on log lines to jump to the relevant source code.
- **Network Monitor:**
  Inspect network requests and responses in real time.
- **Disable Cache:**
  You can disable the browser cache in dev tools for more predictable reloads.
- **Hosanna Tools:**
  Launch Browser and device targets from the terminal with `npx hst run`, then use browser DevTools, Hosanna DevTools, MCP tools, and terminal logs for daily debugging.

### Device Debugging

While debugging on device is supported (see the [Native Development Roku](/hosanna-ui/docs/native-development-roku) guide), Browser debugging is generally faster and more flexible. Use device debugging for final integration and platform-specific issues.

### Special Launch Query Strings

You can launch the app with special query strings for advanced scenarios:

- **Deeplinking:**
  Use query parameters like `mediaType` and `contentId` (as per Roku's deeplinking spec) to launch the app into specific content or states.
  ```
  ?mediaType=movie&contentId=12345
  ```

- **Text-to-Speech:**
  Enable text-to-speech features by adding:
  ```
  ?textToSpeech=true
  ```

- **Clear Registry Command:**
  You can clear the app's registry by launching with:
  ```
  ?mediaType=hosannaCommand&contentId=clearRegistry
  ```
  (Hosanna uses the `mediaType=hosannaCommand` hack to support special commands via deeplinking arguments.)

Refer to your browser documentation, Hosanna DevTools, and the Hosanna Tools command reference for more details on debugging workflows.
