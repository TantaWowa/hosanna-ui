---
sidebar_position: 1
id: the-basics-handling-text-input
title: Handling Text Input
description: Use a focused TextInput control and the Roku keyboard dialog for text entry.
---

# Handling Text Input

Use a focused TextInput control and the Roku keyboard dialog for text entry.

The control's `onTextChange` handler receives the current text. Keep the value in application state and use it to update search results or form validation. Password inputs can mask the displayed value.

The default render mode is `auto`, which selects the TV keyboard dialog. The simulator previews that dialog so you can develop navigation and focus restoration before deploying to Roku.

Use a clear label and error message. Check OK, Back, cancellation, and focus after dismissing the keyboard. See [TextInput](./controls/textinput.md) for an example.
