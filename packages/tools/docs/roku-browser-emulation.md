# Roku and browser emulation

Hosanna Tools launches native Roku or Roku emulated in a browser. `browser` is
the canonical browser platform name; `web` remains an alias. Browser launches
use the `rokufhd` or `rokuhd` device preset, with `rokufhd` as the default.
Other platform names and device presets are rejected before launch.

## Commands

```bash
npx hst run browser dev emulator
npx hst run roku dev emulator --device rokuhd
npx hst build browser prod emulator
npx hst build roku dev device --hsc-project platforms/hsconfig-roku.dev.json
npx hst target:list --platform roku --target device --json
npx hst run roku dev device --device living-room
```

Reserve a physical Roku through Device Deck before launching on it.
`hst build` prepares output without installing or launching the app.
`hst run roku ... device` builds and deploys to the selected Roku.
`emulator` is the public browser target; the internal target value is `web`.
Legacy `sim` and `simulator` target aliases also mean Roku browser emulation.

## Run configuration

Project defaults live in `.hosanna-tools/run.json`:

```json
{
  "schemaVersion": 1,
  "defaults": {
    "platforms": {
      "browser": {
        "target": "web",
        "device": "rokufhd"
      },
      "roku": {
        "target": "device",
        "device": "living-room",
        "hsconfig": "platforms/hsconfig-roku.dev.json"
      }
    }
  }
}
```

Browser emulation selects the `web` build-config overlay. A physical Roku
selects the `roku` overlay. The physical device name is ignored when switching
to browser emulation; use `--device rokuhd` to select the smaller Roku preset.

Physical device recording uses the assigned capture card. Browser tests can
record through Playwright. See [Video capture](video-capture.md).
