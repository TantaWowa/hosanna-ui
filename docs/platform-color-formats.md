# Color formats

Hosanna UI uses Roku RGBA color strings, `#RRGGBBAA`, with alpha last. The web
emulator preserves that convention when rendering DOM nodes.

- `#RRGGBB` receives opaque `FF` alpha.
- `0xRRGGBB` and `0xRRGGBBAA` are accepted.
- Do not infer ARGB from a leading `FF` or `00`. `#FFFFFF00` is transparent white.

Examples include opaque red `#FF0000FF`, opaque green `#00FF00FF`, and opaque
black `#000000FF`.
