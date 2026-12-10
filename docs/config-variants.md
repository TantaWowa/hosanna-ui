# Hosanna Config Variants and Expression Model

Hosanna app configuration is expression-first. Runtime code should usually branch on `expression`, while platform-specific details remain available for host integration.

## Vocabulary

- `expression`: app/layout intent: `tv` for both Roku and browser emulation.
- `platformId`: host target: `roku` or `web`.
- `runtime`: renderer/runtime family: Roku SceneGraph or Web DOM emulation.
- `formFactor`: UX class: `tv` for both runtimes.
- `orientation`: current design surface orientation only; it is not a platform or expression selector.

## File naming

The base config remains `assets/meta/app.config.json`. Variants follow `app.config.<name>.json`; supported runtime variants include `roku` and `web`.

## Selection order

Runtime selection uses this order:

1. Explicit `appConfig` launch/query override.
2. Expression variant, `app.config.tv.json`.
3. Platform variant, such as `app.config.web.json`, only when the expression variant is absent.
4. Base `app.config.json`.

The explicit override accepts a short name (`preview`), file name (`app.config.preview.json`), or path.

Roku SD, HD, and FHD presets select display dimensions for the browser emulator. They do not
add deployment targets or select a config variant by preset name.

## `$extendFile` inheritance

A config may declare root-only `$extendFile` file inheritance:

```json
{
  "$extendFile": "./app.config.json",
  "appSettings": {
    "configVariant": "preview"
  }
}
```

Relative paths resolve from the declaring file. Absolute paths are allowed. Objects merge deeply with child values winning; arrays and scalars replace parent values. `$extends` keeps its existing in-config JSON-reference meaning and is not used for file inheritance.
