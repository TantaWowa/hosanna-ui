# View Fragment Constraints

View fragment constraints are an additive layout pass for fragments that use
`$supportsDataMap: true`. Constraints live in `_dataMap.constraints` and run
after data mapping and view-status updates.

Constraints are declared in order. V1 does not sort dependencies, support safe
area refs, or parse inline `${...}` constraint expressions.

## Schema

```json
{
  "$supportsDataMap": true,
  "_dataMap": {
    "constraints": [
      {
        "viewId": "titleLabel",
        "property": "x",
        "fn": "pin",
        "args": ["poster", "left", "right", 20]
      }
    ]
  }
}
```

`property` is one of `x`, `y`, `width`, or `height`. `x` and `y` are authoring
aliases for `translation[0]` and `translation[1]`.

References use `viewId`. The built-in `cell` reference resolves to the current
fragment host/cell bounds. Other references must be in the same parent group as
the constrained view.

Supported edges are `left`, `right`, `top`, `bottom`, `centerX`, `centerY`,
`width`, `height`, `x`, and `y`. Edges are supplied as explicit function
arguments; V1 does not use a `.edge` suffix on refs.

## Functions

- `pin(targetRef, sourceEdge, targetEdge, margin)`: positions one edge of a view.
  `sourceEdge` determines whether the rule writes `x` or `y`, so `property`
  should match that axis.
- `fillX(leftRef, leftEdge, rightRef, rightEdge, leftMargin, rightMargin)`: sets
  `x` and `width`.
- `fillY(topRef, topEdge, bottomRef, bottomEdge, topMargin, bottomMargin)`: sets
  `y` and `height`.
- `inset(targetRef, left, top, right, bottom)`: places the view inside another
  view. Negative inset values are allowed for background padding/outset behavior.
- `aspectRatio(ratio, sourceDimension?)`: defaults to height from width;
  pass `"height"` to compute width from height.

The evaluator reads SceneGraph bounds through SG measurement APIs and writes SG
fields. It is implemented in TypeScript and is intended to run through the
existing Roku transpilation path.

V1 deliberately does not clamp negative dimensions. Inverted anchors, oversized
margins, or inset values that exceed the target bounds are authoring errors and
will be written through as declared so the bad constraint remains visible during
development.
