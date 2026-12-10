---
id: appconfig-styles-fragment-constraint-catalog
title: Fragment Constraint Catalog
description: Exact inline syntax, arguments, and visual examples for every fragment constraint function.
---

# Fragment Constraint Catalog

Use this reference to choose an inline fragment constraint and check its
arguments. For the complete authoring model, explicit rules, ordering,
caching, and failure behavior, see
[Fragment Constraints](./appconfig-styles-fragment-constraints).

## Inline Binding Form

Author an inline constraint in the layout field it controls:

```json
{
  "id": "titleLabel",
  "subType": "Label",
  "width": "{{constraint.fillX(left, cell.right, 0, 40, { min: 120, max: 520 })}}",
  "translation": [
    "{{constraint.pin(left, poster.right, 24)}}",
    "{{constraint.pin(top, poster.top, 0)}}"
  ]
}
```

Every constrained view needs an `id`. `translation[0]` maps to `x`, and
`translation[1]` maps to `y`. If both axes are constrained, AppConfig removes
the authored `translation` field from the static node style. If only one axis
is constrained, it preserves the literal axis and uses `0` for the constrained
axis until layout runs.

Inline numeric arguments must be literal numbers. To use data, focus, cell
size, safe-area metrics, or another computed value as a numeric argument,
author an
[explicit constraint rule](./appconfig-styles-fragment-constraints#explicit-constraint-rules)
with a `computed.name` argument.

An optional final object supports:

```txt
{ priority: 10, min: 120, max: 520 }
```

- `priority` is an integer that controls execution order. Lower values run
  first.
- `min` and `max` clamp the rule's target property after evaluation.

A trailing numeric priority still parses for compatibility:

```txt
{{constraint.pin(left, poster.right, 24, 100)}}
```

Prefer the named form in new config:

```txt
{{constraint.pin(left, poster.right, 24, { priority: 100 })}}
```

## Function Summary

| Function | Use it to | Runtime writes |
| --- | --- | --- |
| `pin` | Attach one edge or center to another | `x` or `y` |
| `fillX` | Fill horizontal space between two edges | `x` and `width` |
| `fillY` | Fill vertical space between two edges | `y` and `height` |
| `inset` | Copy a frame with four insets or outsets | `x`, `y`, `width`, and `height` |
| `matchSize` | Copy dimensions without moving | `width` and `height` |
| `matchFrame` | Copy a complete frame with optional offsets | `x`, `y`, `width`, and `height` |
| `aspectRatio` | Derive one dimension from the other | `width` or `height` |

## `pin`

```txt
{{constraint.pin(selfEdge, target.edge, margin = 0, options?)}}
```

`pin` moves an edge or center of the current view to a target edge plus the
margin. Author it on `translation[0]` or `x` for horizontal movement and on
`translation[1]` or `y` for vertical movement.

```json
{
  "translation": [
    "{{constraint.pin(left, poster.right, 24)}}",
    "{{constraint.pin(top, poster.top, 0)}}"
  ]
}
```

![A result pinned to a target edge with an offset while preserving its size](/img/diagrams/constraint-examples/pin.svg "diagram:constraint-examples/pin")

## `fillX`

```txt
{{constraint.fillX(start.edge, end.edge, startMargin = 0, endMargin = 0, options?)}}
```

For the first argument, an unqualified edge such as `left` refers to the
current view. `fillX` writes the current view's `x` and `width` between the two
edges. Author it on `width`, `translation[0]`, or `x`; AppConfig compiles all
three forms as a width rule.

```json
{
  "width": "{{constraint.fillX(left, cell.right, 0, 40)}}"
}
```

![A result spanning the target’s left and right insets while height and vertical position stay independent](/img/diagrams/constraint-examples/fill-x.svg "diagram:constraint-examples/fill-x")

## `fillY`

```txt
{{constraint.fillY(start.edge, end.edge, startMargin = 0, endMargin = 0, options?)}}
```

For the first argument, an unqualified edge such as `top` refers to the
current view. `fillY` writes `y` and `height`. Author it on `height`,
`translation[1]`, or `y`; AppConfig compiles all three forms as a height rule.

```json
{
  "height": "{{constraint.fillY(top, cell.bottom, 12, 20)}}"
}
```

![A result spanning the target’s top and bottom insets while width and horizontal position stay independent](/img/diagrams/constraint-examples/fill-y.svg "diagram:constraint-examples/fill-y")

## `inset`

```txt
{{constraint.inset(target, left, top, right, bottom, options?)}}
```

`inset` copies the target view or `cell` frame and applies four insets. It
writes the current view's complete frame. Negative values create an outset,
which is useful for a padded background behind content.

```json
{
  "width": "{{constraint.inset(titleLabel, -18, -12, -18, -12)}}"
}
```

The authored field only provides a place for the binding; AppConfig emits one
rule and the runtime writes all four frame fields.

![A result frame derived from the target’s top, right, bottom, and left insets](/img/diagrams/constraint-examples/inset.svg "diagram:constraint-examples/inset")

## `matchSize`

```txt
{{constraint.matchSize(target, options?)}}
```

`matchSize` copies the target view or `cell` width and height without moving
the current view:

```json
{
  "width": "{{constraint.matchSize(cell)}}"
}
```

The authored field only hosts the binding; the runtime writes both
dimensions.

![A result copying the source width and height while keeping an independent position](/img/diagrams/constraint-examples/match-size.svg "diagram:constraint-examples/match-size")

## `matchFrame`

```txt
{{constraint.matchFrame(target, left = 0, top = 0, right = 0, bottom = 0, options?)}}
```

`matchFrame` copies the target `x`, `y`, `width`, and `height`, then applies
the four edge offsets. Positive values inset the result and negative values
create an outset:

```json
{
  "translation": [
    "{{constraint.matchFrame(titleLabel, -18, -12, -18, -12)}}",
    0
  ]
}
```

AppConfig emits one rule and the runtime writes the complete frame.

![A result copying the source position and size within the target coordinate space](/img/diagrams/constraint-examples/match-frame.svg "diagram:constraint-examples/match-frame")

## `aspectRatio`

```txt
{{constraint.aspectRatio(ratio, sourceDimension = "width", options?)}}
```

The ratio is width divided by height. With the default `"width"` source,
`aspectRatio` writes `height = width / ratio`. With `"height"`, it writes
`width = height * ratio`.

```json
{
  "height": "{{constraint.aspectRatio(1.7777777778)}}"
}
```

```json
{
  "width": "{{constraint.aspectRatio(1.7777777778, \"height\")}}"
}
```

A zero ratio, or a zero source dimension, throws during constraint
evaluation.

![A result preserving its aspect ratio while the containing target expands](/img/diagrams/constraint-examples/aspect-ratio.svg "diagram:constraint-examples/aspect-ratio")

## References and Edges

Use `cell` for the `FragmentView`, CollectionView cell, or row-header host
bounds. Use a child `id` for another view in the same fragment parent.
Child-to-child constraints cannot cross parents.

Supported edges are:

```txt
left, right, start, end, top, bottom,
centerX, centerY, width, height, x, y
```

AppConfig resolves logical `start` and `end` to left or right from the active
locale before compiling the constraint plan. Prefer them for horizontal
`pin` and `fillX` relationships that must follow reading direction.

Inline target references combine the ID and edge, such as `poster.right` or
`cell.bottom`. Explicit rules store the target ID and edge as separate
arguments.
