# Source map mappings for generated view structs (Hosanna UI)

This document captures a subtle but critical requirement for source maps generated for Hosanna UI view structs (`*-generated-struct.d.ts`). It explains why IDE "Go to definition" should jump from the generated function call (e.g., `Button(...)`) to the original class declaration (e.g., `export class ButtonView ...`), and the exact mappings required to make this reliable.

## Problem

When generating `.d.ts` + `.map` for a view struct (e.g., `Button-generated-struct.d.ts`), we want:

- Clicking the struct function token in the generated types (e.g., `export function Button(...)`) to navigate to the original view class declaration in the source file (e.g., `Button.ts` → `export class ButtonView ...`).
- State fields and struct methods to continue mapping to their corresponding field declarations.

We found that relying on a single mapping (e.g., pointing the whole function signature, or pointing to a decorator line) leads some IDEs to navigate to the wrong place (e.g., the decorator, or elsewhere in the generated file).

## Working approach (what fixes it)

Using the standard `source-map` API, we add two key mappings in this order:

1) Class declaration mapping

   - Generated location: the `export class <ViewName>ViewStruct ...` line in the generated `.d.ts`.
   - Original location: the original `export class <ViewName>View ...` declaration in the source `.ts`.
   - Name: we do not rely on this mapping's name to drive function navigation; it ensures there's a stable anchor for the class.

2) Export function mapping (function token only)

   - Generated location: the column where the function identifier appears inside `export function <ViewName>(...)` (we compute the column by finding `<ViewName>(` on that line; fallback to the `<ViewName>` index if needed).
   - Original location: the same class declaration location as above (line/column of the `class` keyword in the source file).
   - Name: set to `<ViewName>`.

This makes IDEs jump from the function name in the generated file to the source class declaration, while fields/methods continue to map to their actual field declarations.

## Why decorator mapping was insufficient

Earlier we tried mapping the export function to the decorator line (`@view('...')`) one line above the class. In practice, some IDEs prefer the function token mapping to match the class declaration column to produce the expected navigation.

## Implementation notes

- We use `SourceMapGenerator` only (no manual VLQ encoding). The order we add mappings does not control `names[]`, but mapping the function token with `name = <ViewName>` suffices.
- We compute the generated column for the function mapping by searching for `<ViewName>(` on the export line; if not found, we fall back to the identifier index.
- Fields: map the generated state interface field lines to the original property declarations.
- Struct methods: map each method name in the struct class to the corresponding original property declaration location.

## Troubleshooting

- If a particular view still navigates to the wrong place, use the inspector script to check where the export line maps:

  ```bash
  node support-tools/sourcemap-inspect.js --map <path-to-map> --line <generated-line> --column <generated-column>
  ```

  - For the generated `.d.ts`, you can find the function line and the correct column with:
    ```bash
    LINE=$(awk 'NR==FNR{if(/export function ViewName\(/){print FNR; exit}}' path/to/ViewName-generated-struct.d.ts)
    COL=$(awk 'NR==FNR{if(/export function ViewName\(/){print index($0,"ViewName(")-1; exit}}' path/to/ViewName-generated-struct.d.ts)
    node support-tools/sourcemap-inspect.js --map path/to/ViewName-generated-struct.d.ts.map --line $LINE --column $COL
    ```

- Expected resolution should be the original class declaration line/column.

## Examples (confirmed)

- Button: function token maps to `Button.ts:46:7` (class declaration)
- Label: function token maps to `Label.ts:25:7` (class declaration)
- Image: function token maps to `Image.ts:41:7` (class declaration)

This behavior is relied upon by the Hosanna UI authoring experience and saves significant time when navigating from generated API to source implementations.


