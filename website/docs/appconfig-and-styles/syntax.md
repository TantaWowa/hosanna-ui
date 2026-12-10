---
id: appconfig-styles-syntax
title: Style Syntax
description: AppConfig style keys, references, inheritance, state buckets, and config variant syntax.
---

# Style Syntax

AppConfig styles are plain JSON objects with a small amount of Hosanna-specific resolution syntax. The same rules are used by control styles, fragment styles, row settings, cell settings, and theme tokens.

![AppConfig resolves file selection and extension, style inheritance and references, then sparse runtime status overlays as separate stages](/img/diagrams/appconfig-style-resolution.svg "diagram:appconfig-style-resolution")

_File merging, style/reference resolution, and runtime status overlays are
separate stages. A status bucket changes only the fields it declares._

## Style Keys

Views and controls usually reference styles by key:

```ts
Button({
  text: 'Continue',
  styleKey: 'controls.Button.primary',
});
```

The key points into `assets/meta/app.config.json`:

```json
{
  "controls": {
    "Button": {
      "primary": {
        "normal": {
          "color": "~theme.colors.white",
          "titleFontKey": "~theme.fonts.text-bold-20"
        },
        "focused": {
          "color": "~theme.colors.blue400"
        }
      }
    }
  }
}
```

## References

Use `~` to resolve another AppConfig path. References keep common tokens in one place and avoid copying raw colors, fonts, image paths, or nested style values.

```json
{
  "theme": {
    "colors": {
      "textPrimary": "#ffffff"
    },
    "fonts": {
      "body": "pkg:/assets/fonts/Poppins-Regular.ttf, 24"
    }
  },
  "controls": {
    "Label": {
      "default": {
        "normal": {
          "fontKey": "~theme.fonts.body",
          "color": "~theme.colors.textPrimary"
        }
      }
    }
  }
}
```

## Inheritance

Use `$extends` when a style should derive from another style and override only the fields that differ.

```json
{
  "controls": {
    "Button": {
      "primary": {
        "normal": { "color": "~theme.colors.white" }
      },
      "danger": {
        "$extends": "controls.Button.primary",
        "normal": { "color": "~theme.colors.red500" }
      }
    }
  }
}
```

The extending object is deep-merged over the base object. Use this for named variants, not for per-row runtime data; CollectionView rows should use `settingsOverrides` for one-off row changes.

## State Buckets

Stateful styles group properties by UI state (`ViewStatus`). When the status changes, Hosanna applies only the fields declared in that status bucket—it does not reset props that are missing from the new bucket.

**Rule:** If a prop differs between `normal` and another bucket, list that prop in **every** bucket with the value you want for that status.

### Problematic Pattern

This style looks reasonable, but it omits props from buckets where you expect the default value to return:

```json
{
  "normal": {
    "opacity": 0.8
  },
  "focused": {
    "opacity": 1,
    "scale": [1.05, 1.05]
  },
  "selected": {
    "borderColor": "~theme.colors.accent"
  },
  "disabled": {
    "opacity": 0.35
  }
}
```

What goes wrong:

- `normal` → `focused` → `normal`: `scale` stays `[1.05, 1.05]` because `normal` never sets it back to `[1, 1]`.
- `focused` → `selected`: `opacity` stays `1` and `scale` stays `[1.05, 1.05]` even if you expected selected to look different.
- `selected` → `disabled`: `borderColor` can remain the accent color because `disabled` does not override it.

Only keys present in the active bucket are applied; missing keys keep whatever value the view already had.

### Correct Pattern

Repeat every prop that changes across statuses in each bucket:

```json
{
  "normal": {
    "borderColor": "~theme.colors.white",
    "opacity": 0.8,
    "scale": [1, 1]
  },
  "focused": {
    "borderColor": "~theme.colors.white",
    "opacity": 1,
    "scale": [1.05, 1.05]
  },
  "selected": {
    "borderColor": "~theme.colors.accent",
    "opacity": 1,
    "scale": [1, 1]
  },
  "disabled": {
    "borderColor": "~theme.colors.white",
    "opacity": 0.35,
    "scale": [1, 1]
  }
}
```

Now `normal` → `focused` → `normal` restores `opacity`, `scale`, and `borderColor` because each transition applies a complete set of values for that status.

Common buckets include `normal`, `focused`, `focusFootprint`, `selected`,
`focusSelected`, `disabled`, and `error` where a control or fragment host
supports them. Fragment cell styles also use `views.base` for the initial tree
and state buckets for updates to existing fragment children; the same
explicit-per-bucket rule applies to fragment child field updates.

## Config Variants

An AppConfig file can extend a base config:

```json
{
  "$extendFile": "app.config.json",
  "theme": {
    "fonts": {
      "body": "pkg:/assets/fonts/Poppins-Regular.ttf, 18"
    }
  }
}
```

Use `$extendFile` to share presentation values across app themes or white-label configurations. Roku and its simulator use the TV expression. See [Roku and Simulator Runtime Model](/hosanna-ui/docs/platforms/platforms-roku-simulator-runtime#config-variants) for configuration ownership.

## Where To Go Next

- Use [Fragments](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragments) for fragment trees, constraints, data maps, and callbacks.
- Use [Fragment Constraints](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-constraints) for fragment layout authoring, explicit rules, and runtime behavior.
- Use the [Fragment Constraint Catalog](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-constraint-catalog) for exact inline function signatures and examples.
- Use [Fragment Computed Values](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-fragment-computed-values) for computed fragment fields and numeric constraint arguments.
- Use [Cells](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-cells) for `DynamicCell` content.
- Use [Rows](/hosanna-ui/docs/appconfig-and-styles/appconfig-styles-rows) for CollectionView row layout and overrides.
