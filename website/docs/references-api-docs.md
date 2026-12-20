---
sidebar_position: 1
id: references-api-docs
title: API Reference
description: Use the API index generated from the current Hosanna UI source.
---

# API Reference

The <a href="/hosanna-ui/api/modules.html" data-noBrokenLinkCheck>generated API index</a> is built from the framework source in the same monorepo. Its title contains the framework version used to generate it; the docs validation task rejects a stale generated version.

Use guides for workflows and the generated reference for exact exported types, fields, methods and inheritance.

The [Solid API guide](./solid-api.md) covers supported Roku SDK imports,
focus and navigation. See [Solid collections](./solid-collections.md) for
TSX cells, row entry and FlexGrid.

## Main Modules

- <a href="/hosanna-ui/api/modules/Views_common.html" data-noBrokenLinkCheck>Views and view contracts</a>
- <a href="/hosanna-ui/api/modules/Views_Controls.html" data-noBrokenLinkCheck>Controls</a>
- <a href="/hosanna-ui/api/modules/Views_Groups.html" data-noBrokenLinkCheck>Groups and layout</a>
- <a href="/hosanna-ui/api/modules/Solid.html" data-noBrokenLinkCheck>Solid screens, tabs and collection APIs</a>
- <a href="/hosanna-ui/api/modules/Views_List.html" data-noBrokenLinkCheck>Collections and rows</a>
- <a href="/hosanna-ui/api/modules/Async.html" data-noBrokenLinkCheck>Async APIs</a>
- <a href="/hosanna-ui/api/modules/Bridge_common.html" data-noBrokenLinkCheck>Roku bridge APIs</a>

## Common Entry Points

- <a href="/hosanna-ui/api/classes/Views_common.BaseView.BaseView.html" data-noBrokenLinkCheck>BaseView</a>
- <a href="/hosanna-ui/api/classes/Views_common.AppConfig.AppConfig.html" data-noBrokenLinkCheck>AppConfig</a>
- <a href="/hosanna-ui/api/classes/Views_Controls.Button.ButtonView.html" data-noBrokenLinkCheck>ButtonView</a>
- <a href="/hosanna-ui/api/classes/Views_Controls.TextInput.TextInputView.html" data-noBrokenLinkCheck>TextInputView</a>
- <a href="/hosanna-ui/api/classes/Views_Controls.ScrollView.ScrollViewView.html" data-noBrokenLinkCheck>ScrollViewView</a>
- <a href="/hosanna-ui/api/classes/Views_List.CollectionView.CollectionViewView.html" data-noBrokenLinkCheck>CollectionViewView</a>
- <a href="/hosanna-ui/api/classes/Bridge_common.FocusManager.FocusManager.html" data-noBrokenLinkCheck>FocusManager</a>
- <a href="/hosanna-ui/api/classes/Bridge_common.Promises.HsPromise.html" data-noBrokenLinkCheck>HsPromise</a>
- <a href="/hosanna-ui/api/classes/Bridge_common.TimerService.TimerService.html" data-noBrokenLinkCheck>TimerService</a>

There is no single `/api/classes.html` page in the generated TypeDoc layout. Class pages live under `/api/classes/`, and the modules index is the stable discovery entry point.

## Regenerate Locally

Maintainers with source access can run these commands from `website/` in the
framework monorepo:

```bash
npm --prefix .. ci --ignore-scripts
npm --prefix .. run generate
npm ci
npm run api:generate
npm run docs:validate
npm run build
```

Generated filenames can change when symbols move modules. After regenerating, validate every hand-authored direct class link.
