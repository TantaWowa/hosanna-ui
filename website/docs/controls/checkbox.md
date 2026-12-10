---
id: controls-checkbox
title: CheckBox
description: Controlled binary selection control.
---

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

# CheckBox

`CheckBox` displays a label beside a 48×48 button surface and emits the
proposed next checked value when OK is pressed.

<SnippetViewer dataKey='controls-checkbox' />

```ts
CheckBox({
  text: 'Enable captions',
  isChecked: this.captionsEnabled,
})
  .onCheckChange((event) => {
    this.captionsEnabled = event.isChecked;
  });
```

`CheckBox` is controlled: it does not assign `isChecked` internally. Update the
owning `@state` field (or another source of truth) in `onCheckChange`, then pass
the new value back on the next render.

The event contains `view`, `type: 'checkChange'`, `isChecked`, and
`preventDefault`. Styles can distinguish normal, focused, selected, and
focus-selected states.
