---
id: controls-combobox
title: ComboBox
description: Dropdown selection control with optional scrolling.
---

import SnippetViewer from '@site/src/components/shared/SnippetViewer';

# ComboBox

`ComboBox` opens a focus-managed dropdown above or below its button.

<SnippetViewer dataKey='controls-combobox' />

Items use `{ label: string; value: unknown }`:

```ts
ComboBox({
  items: [
    { label: 'English', value: 'en' },
    { label: 'Español', value: 'es' },
  ],
  placeholder: 'Choose a language',
  selectedIndex: this.languageIndex,
  maxVisibleItems: 5,
})
  .onSelectionChange((event) => {
    this.languageIndex = event.index;
    const language = this.languages[event.index];
    this.selectLanguage(language.value);
  });
```

The selection event contains `index`; it does not contain `item`. Read the
selected item from the same array.

Important fields include `items`, `selectedIndex`, `isDropdownOpen`,
`placeholder`, `dropdownPosition`, `maxVisibleItems`, and
`onSelectionChange`, plus the button/list style fields. When
`maxVisibleItems > 0` and the item count exceeds it, the dropdown wraps its
cards in a `ScrollView`.

OK opens the button or selects the focused card. Back closes an open dropdown;
the current implementation also closes it on Left, Right, or Up before those
keys continue through normal navigation.
