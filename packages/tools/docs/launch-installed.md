# Launch an installed Roku channel

`hst launch roku` returns to Home, then launches an installed channel using Roku ECP. It does not build, install, generate configuration, or start a development server. Reserve the physical Roku through Device Deck first.

```sh
hst launch roku --device 192.0.2.50 --app-id dev
hst launch roku --device 192.0.2.50 --app-id dev --launch-arg contentId=123
hst launch roku --device 192.0.2.50 --app-id dev --dry-run
```

The channel ID and device can also come from the selected app's `platforms.roku` defaults in `.hosanna-tools/run.json`. Repeat `--launch-arg KEY=value` for additional ECP parameters. Arguments are URL-encoded and values may contain equals signs. Ambiguous or offline named devices are rejected.

Use `hst run roku dev emulator` for Roku emulated in the browser. Apple, Android, Tizen, webOS, car and watch launches are unsupported.
