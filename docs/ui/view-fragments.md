### **ViewFragmentProvider.md**

**View Fragment Provider Overview**
===================================

The `ViewFragmentProvider` is a core component of `hosanna-ui`, enabling dynamic, data-driven generation of UI elements (cells) and rows. It allows the UI to be dynamically defined using configurations provided by the server, reducing the need for hardcoded layouts in the application. The server supplies JSON-based **fragments** and **styles** that describe the structure and appearance of cells and rows.

* * *

**Key Features**
----------------

1.  **Dynamic View Generation**:

    *   Generates views dynamically based on server-provided configurations.
    *   Simplifies UI updates and reduces app redeployment by offloading view definitions to the server.
2.  **Efficient Fragment Reuse**:

    *   Maintains a pool of reusable fragments to optimize performance and memory usage.
    *   Supports releasing and reusing fragments, ensuring a smooth experience even for large datasets.
3.  **State-Driven Styling**:

    *   Integrates with the `StyleRegistry` to apply styles based on states such as `normal`, `focused`, `selected`, or `interacted`.
4.  **Fragment Lifecycle Management**:

    *   Manages fragment creation, reuse, and release efficiently.

* * *

**Fragment Format**
-------------------

The **fragment JSON** describes the structure of a view (cell or row) and its associated data. The format supports:

*   **Base Views**: Defines the default layout of the view.
*   **State-Specific Views**: Overrides specific properties for states like `focused` or `selected`.
*   **Data Binding**: Binds dynamic data to specific elements in the view.

Poster and Rectangle children may also declare `effectStyleKey`, resolved from
`theme.effects`. Status and data bindings can change or clear this key. See
[configured Roku effects](roku-effects.md) for OS/GPU requirements, pooling
behavior and runnable proofs. Effects round individual nodes; they do not clip
the fragment's child tree.

### **Example Fragment JSON**

### Touch interaction state for collection cells

Fragment-backed CollectionView cells may declare an `interacted` block for brief
touch/pointer press feedback. CollectionView owns this state: it applies it to
the hit cell on touch-down and restores the cell's logical status on release,
cancel, drag, blur, or reuse. The touch path preserves logical focus for
selection and accessibility, but suppresses only CollectionView's visual focus
indicator; remote focus continues to use `focused` normally.

```json
{
  "class": "ViewFragment",
  "$supportsDataMap": true,
  "views": {
    "base": [
      {
        "id": "poster",
        "subType": "Poster",
        "width": "640",
        "height": "480",
        "translation": [0, 0],
        "uri": "${data.posterUrl}",
        "opacity": 0.3
      },
      {
        "id": "nameLabel",
        "subType": "Label",
        "text": "${data.name}"
      }
    ],
    "normal": {
      "poster": {
        "width": "640",
        "height": "480",
        "opacity": 0.3
      },
      "nameLabel": {
        "translation": [0, 480],
        "textSize": 40,
        "textColor": "#FFFFFF"
      }
    },
    "focused": {
      "poster": {
        "width": "800",
        "height": "600",
        "opacity": 1.0
      },
      "nameLabel": {
        "translation": [300, 700],
        "textSize": 60,
        "textColor": "#FFFFFF"
      }
    }
  }
}
```

### **Fragment Properties**

1.  **`views.base`**: The default layout and properties of the fragment.
2.  **`views.normal`**: State-specific styles for the normal state.
3.  **`views.focused`**: State-specific styles for the focused state.
4.  **Data Binding**: Dynamic values like `${data.name}` bind data from the app to the fragment.

### CollectionView focus percentages

CollectionView fragments can opt into continuous focus presentation with an
`animated` descriptor or a named progress callback. See the usage guide for
configured styles and a side-by-side example.
[CollectionView fragment focus animation](../list/fragment-focus-animation.md)

For a callback-driven effect, declare the handler names in the fragment style.

```json
{
  "callbacks": {
    "onFocusPercentChanged": ["updateFocusHalo"],
    "onRowFocusPercentChanged": ["updateRowEmphasis"]
  }
}
```

Register each handler before CollectionView acquires the fragment:

```typescript
viewFragmentProvider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
  ViewFragmentCallbackType.OnFocusPercentChanged,
  'updateFocusHalo',
  (fragment, percent) => {
    fragment.viewsById['focusHalo'].setField('opacity', percent);
  },
);

viewFragmentProvider.registerViewFragmentCallback<ViewFragmentFocusPercentCallbackHandler>(
  ViewFragmentCallbackType.OnRowFocusPercentChanged,
  'updateRowEmphasis',
  (fragment, percent) => {
    fragment.viewsById['rowEmphasis'].setField('opacity', 0.45 + 0.55 * percent);
  },
);
```

`ViewFragmentFocusPercentCallbackHandler` and `ViewFragmentCallbackType` are
exported from `AppConfig`. Declare the `focusHalo` and `rowEmphasis` nodes in
`views.base`; the callbacks update these retained nodes. A non-empty array of
resolved handlers enables only its corresponding field. Missing or empty
callbacks do not enable delivery.

Programmatic styles can also supply module-level exported functions as
`AsyncFunctionPointer<ViewFragmentFocusPercentCallbackHandler>` entries. The
provider accepts callable references on both targets and resolves serialized
native pointers on Roku. Registered names take precedence over native pointer
resolution. Unknown names, unresolvable native pointers, and noncallable entries
are omitted and do not enable percentage delivery.

- `fragment.focusPercent` is a number from 0 to 1 for the cell gaining or losing
  active focus. The settled focused cell is 1 and other cells are 0. Horizontal
  movement updates only the outgoing and incoming cells.
- `fragment.rowFocusPercent` is a number from 0 to 1 shared by subscribed cells
  and the complex header in a row. The active row settles at 1. Horizontal
  movement leaves it unchanged; vertical movement transfers it between rows.
- Complex headers support `onRowFocusPercentChanged`. Legacy label headers and
  footers do not receive these CollectionView percentages.
- Losing CollectionView focus publishes 0 immediately. Returning restores the
  current movement sample or settled values. Remembered indexes and focus
  footprints do not count as active focus. A focused header keeps its row at 1
  while ordinary cells are 0.

The fields are CollectionView-owned presentation values. An unsupported field
remains `undefined`. When a cell supports both fields, CollectionView assigns
both values before invoking either callback. Repeated equal samples are skipped;
a new or reused binding receives an initial sample even when it is 0. Hidden or
released cells stop receiving callbacks. Focus jumps publish exact endpoints.
Progress follows the existing movement animation, with no additional timer.

Item progress has only two moving endpoints. Row progress also needs the subscribed
visible cells and complex header of each affected row. Internally, a cell reuses
its recipient storage across pooling; hiding or releasing it removes active
delivery and clears references to its previous owner. Unchanged visible bindings
do not enter registration again during layout. Applications continue to declare
callbacks through fragment styles; they do not manage this internal membership.

Percentage callbacks do not replay data maps, computed variables, constraints,
or status styles. Existing `app.config` status styling continues to apply. At
normal focus-transition completion, CollectionView publishes the final percentage
samples (0 and 1), invokes their callbacks, and then applies the cell statuses.
When that status application writes a property also changed by a callback, the
status style wins. For example, a callback may set a halo's opacity to 1, but a
subsequent `focused` style setting it to 0.8 leaves the opacity at 0.8. The callback
is not replayed afterward to override the style; unchanged percentage samples
are skipped.

A percentage of 0 or 1 does not itself select a status style. The existing focus,
selection, and footprint rules determine the status, so a cell at 0 can still
have a `selected` or `focusFootprint` style. There is no separate property-priority
system: later writes take effect. Status styles win when applied after a callback;
a later changed percentage sample can write the property again.

Keep callbacks small. If an animated effect should remain independent of status
styling, give it properties that status blocks, data maps, and constraints do not
also write. If both update a property, expect the subsequent status application
to determine its settled appearance. Keep layout translation and existing focus
scaling on the fragment root; animate a separate child group when a custom scale
effect is needed. The existing binary computed `focus` reference keeps its current
meaning.

Custom `CollectionViewSupplementaryView` controllers can receive row progress
without a fragment callback by setting `supportsRowFocusPercent` to `true`:

```typescript
class EmphasizedHeader extends CollectionViewSupplementaryView {
  override supportsRowFocusPercent = true;

  protected override onRowFocusPercentChanged(percent: number): void {
    this.fragment?.viewsById['rowEmphasis'].setField('opacity', 0.45 + 0.55 * percent);
  }
}
```

The controller's `rowFocusPercent` is assigned before its hook. Its opt-in
survives reuse; transient values reset for the next binding. Use either this
hook or a fragment callback for a given effect property so it has one writer.
See the dedicated `CollectionViewFocusPercentRig` for cells, complex headers,
legacy headers, external focus, and reuse in one public-API proof.

* * *

**How the ViewFragmentProvider Works**
--------------------------------------

### 1\. **Retrieving Fragments**

The `ViewFragmentProvider` retrieves fragments based on a **style key**:

```typescript
const fragment = viewFragmentProvider.getViewFragmentByStyleKey('customCells.regular');
```

*   **Example Usage in Rows**: Rows use style keys to determine the layout and appearance of cells dynamically.

### 2\. **Creating Fragments**

If a fragment is not available in the pool, the provider creates a new one:

```typescript
createFragmentWithStyleJson(styleKey: string, styleJson: any): IViewFragment {
  const view = this.createView(styleJson);
  view.id = styleJson.id || this.generateUniqueId();
  // Additional data binding and setup
  return fragment;
}
```

### 3\. **Releasing Fragments**

When fragments are no longer needed, they are returned to the pool for reuse:

```typescript
viewFragmentProvider.releaseFragment(fragment);
```

* * *

**Integration with Rows and Cells**
-----------------------------------

### **Dynamic Rows**

Rows reference fragments and styles by their keys:

```typescript
const row = {
  id: "row-1",
  settings: {
    cellSettingsKey: "customCells.hero",
    spacing: 30,
    height: 650
  },
  items: [
    { name: "Paris", posterUrl: "https://loremflickr.com/640/480/paris" },
    { name: "London", posterUrl: "https://loremflickr.com/640/480/london" }
  ]
};
```

*   **Key Fields**:
    *   **`cellSettingsKey`**: Defines the style and layout of the cell.
    *   **`items`**: The data to populate the row's cells.

### **Dynamic Cells**

Cells are generated dynamically using the style and data:

```typescript
const fragment = viewFragmentProvider.getViewFragmentForRow(row);
applyDataMap(fragment, row.items[0]);
```

* * *

**Example Usage**
-----------------

### **ListRig.ts**

Demonstrates integrating `ViewFragmentProvider` with a `CollectionView`:

```typescript
private setData() {
  this.collectionView.setContent(this.createMockContent(10));
}

private createMockContent(numRows: number): any {
  const content = [];
  for (let i = 0; i < numRows; i++) {
    content.push({
      id: `row-${i}`,
      settings: {
        cellSettingsKey: i % 2 === 0 ? "customCells.hero" : "customCells.regular"
      },
      items: [
        { name: "Title 1", posterUrl: "https://picsum.photos/640/480" },
        { name: "Title 2", posterUrl: "https://picsum.photos/640/480" }
      ]
    });
  }
  return content;
}
```

* * *

**Testing**
-----------

### **Sample Test Scenarios**

1.  **Fragment Creation**: Ensures that fragments are created correctly from JSON:

    ```typescript
    it('should create a new fragment for a style key', () => {
      const fragment = viewFragmentProvider.getViewFragmentByStyleKey('customCells.regular');
      expect(fragment).toBeDefined();
    });
    ```

2.  **Dynamic Data Binding**: Validates that data is applied correctly to a fragment:

    ```typescript
    it('should bind data to the fragment', () => {
      const data = { name: "Test", posterUrl: "https://test.com" };
      applyDataMap(fragment, data);
      expect(fragment.view.findNode('nameLabel').text).toBe("Test");
    });
    ```

3.  **Fragment Reuse**: Ensures released fragments are reused:

    ```typescript
    it('should reuse fragments from the pool', () => {
      viewFragmentProvider.releaseFragment(fragment);
      const reusedFragment = viewFragmentProvider.getViewFragmentByStyleKey('customCells.regular');
      expect(reusedFragment).toBe(fragment);
    });
    ```


* * *

**Conclusion**
--------------

The `ViewFragmentProvider` empowers `hosanna-ui` to dynamically generate and manage UI components with server-driven configurations. It enables:

*   **Dynamic, data-driven UI**: No need for hardcoding layouts or styles.
*   **Reusable fragments**: Optimized performance and memory management.
*   **Seamless integration**: Works seamlessly with rows, cells, and the `StyleRegistry`.
