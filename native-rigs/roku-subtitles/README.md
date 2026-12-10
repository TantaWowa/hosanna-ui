# Roku custom subtitle rig

Pure BrightScript/SceneGraph capability test for native subtitle rendering. This focused host tests native font metrics, outlined bitmap rendering in a Task, and subtitle scheduling against a real Video playhead. It does not install a framework implementation.

## One app, three screens

Launch the app to choose the original bitmap screen, the expanded-font
screen, or a simultaneous comparison. Use Up/Down and OK to select. Back returns
to the selector; Back from the selector exits. The original screen's settings
menu closes before Back returns to the selector.

The comparison uses one Video node and the same active SRT cue for both paths.
The round bitmap reference is above the two-Label renderer. Both keep
48px Gotham Medium, a 2.5px black outline at 60%, zero tracking and a 1536px
wrapping width. Vertical positions differ to keep both captions visible.
The comparison locks these styles; Play/OK pauses, Rewind/Fast Forward steps
cues and Replay clears the bitmap cache. Its HUD identifies bitmap fallback
while a PNG is being prepared. This screen compares visual quality, not isolated
renderer CPU cost. Use the individual screens for performance measurements.

Direct launch arguments remain available: `renderer=original`,
`renderer=font-pair` and `renderer=comparison`. Exit the current screen before
launching another through ECP. The manifest includes `run_as_process=1`.

## Expanded-font screen

Select **Two labels** to open `FontPairSubtitleRig`. It plays the same Big Buck Bunny
HLS stream and reads the same two SRT fixtures as the original comparison screen.
The caption consists of two native Labels at the same position and font size:
an expanded glyph silhouette in black at 60% opacity, then the original glyphs
in `#DCDCDC`. The expanded font keeps the original advances, kerning and line
metrics. It does not enlarge the font size. There is no caption Task, bitmap,
PNG encoding, Poster, prefetch or application caption cache in this screen.

Generate the local font pair before running it:

```sh
python3 -m venv /tmp/subtitle-fonts-venv
/tmp/subtitle-fonts-venv/bin/pip install -r native-rigs/roku-subtitles/font-requirements.txt
/tmp/subtitle-fonts-venv/bin/python native-rigs/roku-subtitles/generate-stroke-fonts.py --source /path/to/Gotham-Medium.otf
```

The expanded font is re-encoded with integer coordinates and CFF-subroutinized
using the pinned `cffsubr` dependency. This matches the compact version tested
on Roku (approximately 220 KB for the current Gotham source). Glyph coverage,
advance widths, kerning/shaping tables and vertical line metrics are validated
before either output is replaced. Integer rounding changes the outlines slightly;
it does not make this a lossless geometry transformation.

The original and generated Gotham assets are local and gitignored. Generation
preserves the full source glyph repertoire and CFF outlines. At 48px the
expanded contour adds 2.5px outside the original. The stroke scales with text
size; changing its ratio requires regenerating the font.

The Figma layer specifies Gotham **Medium**, 48px, **zero letter spacing**,
112% line height, a 1536px centered box, and a 2.5px outside black stroke at 60%.
The inspector's numeric weight 350 does not identify Gotham Book. This screen
uses the supplied Medium face. Roku's `lineSpacing` is additive, so startup
probes measure each font's native line advance once and adjust it to 53.76px.
Captions retain automatic height and a 60px bottom margin.

| Key | Expanded-font screen |
| --- | --- |
| Play / OK | Pause or resume |
| Left / Right or Rewind / Fast Forward | Previous / next cue |
| Up | Switch stress / film captions |
| Down | Toggle caption updates for a video baseline |
| Replay | Pause and measure four submissions of the current cue |
| Info | Toggle the diagnostic HUD |
| Back | Exit |

Replay clears the text for a separate timer interval before each submission,
so repeated assignments are not identical-text no-ops. Run it twice for two
initial samples and six warm samples, matching the PR's repetition count.
`FONT_PAIR submit` logs include device timestamps and `submitMs`, measured at
1ms resolution. This measures property assignment and synchronous placement
only; deferred SceneGraph rasterization, presentation and GPU work are excluded.
Do not compare it as an end-to-end speedup against bitmap `bakeMs`. Use the
existing external CPU recorder below to measure process activity as well.

The original PR #1546 screen remains available, with its renderer and controls
unchanged. Exit the running screen with Back, then launch it through ECP:

```sh
curl -X POST "http://$ROKU_IP:8060/launch/dev?renderer=original"
```

Launch with `renderer=font-pair` for the expanded-font screen, or without a
renderer argument for the selector.
The remaining sections document the original comparison screen.

### Device comparison, 2026-11-03

Screenshots, the full comparison and raw measurement records are maintained
as private review evidence outside this source distribution.

Both screens were measured on a Roku Streaming Stick 4K 3820EU, OS 16.0.4
build 852, at 1080p, paused on stress cue 3 around 12.16s. Each strategy had
two initial samples and six warm samples. CPU came from the existing external
recorder's 250ms windows overlapping the benchmark batches.

| Strategy | Warm bitmap bake mean | Warm Label submission mean | Sampled app CPU peak |
| --- | ---: | ---: | ---: |
| Round reference | 241.3ms | — | 14.3% |
| Cached glyphs | 152.3ms | — | 18.5% |
| Eight line offsets | 166.5ms | — | 17.7% |
| Larger underlay | 210.2ms | — | 21.1% |
| Expanded-font pair | — | 2.0ms | 17.3% |

The font pair removes the PNG bake path; its 2ms submission time is **not**
end-to-end rendering latency. Its sampled CPU peak remains within the bitmap
strategies' range. The benchmark batches have different work/idle patterns,
so their CPU averages do not establish a per-cue efficiency ratio. Quiet
paused baselines were 0.79% CPU / 104.59 MiB resident RAM for the original
screen and 0.22% / 99.38 MiB for the font pair. These are whole-app observations,
not isolated renderer memory costs or GPU measurements.

The new screen displays the entire long cue over three native-wrapped lines.
The original screen's two-line bitmap was visibly truncated on this device;
this is an execution-path comparison, not equivalent visual output. Continuous
playback covered all 12 stress cues, including accents, the unbroken long word,
adjacent cue boundaries and three explicit lines. Same-cue seeks, rapid cue
steps, caption toggling, film-track switching and exit during measurement were
also checked. Compilation and font-metric verification passed. Raw local
measurements, screenshots and candidate hashes are under
`artifacts/subtitle-font-pair/`; only `original-comparison` and `font-pair-final`
are the final benchmark captures.

### Repeating the comparison on other devices

Use the same app revision and generated-font hashes on each device. Record the
Roku model, OS/build, 1080p UI resolution, font, cue text, layout settings and
actual reported video position. Keep text at 48px with a 2.5px outline, zero
tracking and 1536px wrapping. Pause on stress cue 3 before measuring.

For the original screen, turn continuous prefetch **off**, wait until the Task
is idle, then run **Compare all at tracking 0** twice. For the font pair, press
Replay twice, waiting for each four-submission run to finish. Record a quiet
10-second paused baseline as well as both comparisons using `measure-cpu.py`.
Keep the 250ms CPU window and the same timestamp-selection convention. Save
raw samples, logs and a screenshot of the full cue, including layout problems.
Report first and six-warm means separately; these first samples do not reset
Roku's native font cache and are not cold-device startup measurements.

Compare each implementation with itself across devices. For comparisons
between implementations, retain the timing distinction and different benchmark
cadence described above. Capture the 0–72s stress playback separately from the
paused benchmark. Report CPU sample counts/errors and whole-app resident RAM,
and mark devices that have not been tested instead of extrapolating results.

The supplied historical `roku-subtitle-rendering-with-cpu.pdf` records an Ultra
4850X on OS 15.3.4 with prefetch **on** and CPU peak attribution within 250ms of
bake intervals. Those CPU results are not directly interchangeable with the
prefetch-off, overlapping-window measurements above. Its enlarged-font Label
underlay is also a different method from this equal-size expanded-font pair.

## Run

From the repository root, with `ROKU_IP` and `ROKU_DEVPASSWORD` configured:

```sh
npx --yes brighterscript@0.65.26 --project native-rigs/roku-subtitles/bsconfig.json
npx hst roku:run --source-root native-rigs/roku-subtitles/app --log-output
```

The app plays Big Buck Bunny from the existing Mux HLS test stream. Internet access is needed for video; both SRT tracks and the default font are packaged. The original Google sample MP4 returned HTTP 403 during development.

Poppins Medium is bundled under the SIL Open Font License in `app/fonts/OFL.txt`. For the ticket's exact font, copy a licensed `Gotham-Medium.otf` into `app/fonts/` before deployment. That file is gitignored. The worker selects Gotham when present, otherwise Poppins, and reports the registered family. Use only fonts that are licensed for your local test.

Roku OS 15.1+ offers accurate seeks. The rig enables `Video.seekMode = "accurate"` when available. Older devices or decoders may land on an earlier sync frame; captions always follow the position Roku reports, and the requested time is never used as a synthetic playback clock.

## Remote controls

| Key | Action |
| --- | --- |
| Play or OK | Pause/resume video |
| Rewind / Fast Forward | Seek to previous/next SRT cue |
| Left / Right with menu closed | Previous/next cue |
| Up with menu closed | Open settings |
| Up / Down in settings | Select a setting |
| Left / Right in settings | Change the selected value |
| Replay | Invalidate the cache and demonstrate a cold render |
| Back | Close settings, then exit on the next press |

Roku reserves star for its system overlay during fullscreen playback, so Up is the reliable settings shortcut.

Settings start with a rendering strategy toggle and a comparison action, followed by font size, letter spacing, line height, outline width, wrap width, alignment, bottom margin, horizontal offset, foreground/outline palettes, SRT track, prefetch, cache limit, artificial bake delay, forced Label fallback, playback-control placement, picture size and reset. Font size is expressed at a 1080p picture height. Both text and outline scale with the picture; the outline also scales with font size. Outline opacity is 60%.

The `stress` track starts at 0 and includes multiline text, wrapping, a long unbroken word, kerning pairs, accents, punctuation and adjoining cue boundaries. The `bunny` track contains the downloaded film captions.

## Rendering and cache

`SubtitleBakeTask` owns font registration, SRT parsing, measurement, rasterization and temporary files. It measures text with `roFont.GetOneLineWidth`, `GetOneLineHeight`, ascent and descent, retaining a case-sensitive width dictionary for the current font size. BrightScript dictionaries otherwise mix uppercase/lowercase keys, which corrupted tracked glyph placement. Wrapping preserves explicit SRT line breaks and splits oversized words without dropping characters. Tracking adds space between glyphs using measured prefix advances. The reference renderer uses native whole-line drawing at zero tracking. Cached glyph placement uses the same measured prefix advances; it is intended for the Latin-script fixtures.

Six strategies can be selected without restarting the Task:

| Strategy | Work | Tradeoff |
| --- | --- | --- |
| Round reference | Draw text across a disk of half-pixel offsets, then foreground | Reference outline; supports tracking |
| Cached glyphs | Reuse outlined and fill masks at 2x; compose glyphs at native measured positions | Supports tracking; first use builds missing glyphs |
| 8 line offsets | Eight whole-line outline draws plus one foreground per line/tile | Fewer draws; native spacing only; approximate round outline |
| Larger underlay | One larger-font line behind one normal-font line per tile | Cheap experiment; enlarged letters drift from the foreground on long lines |
| Live Label pair | Two SceneGraph Labels, larger behind normal | No PNG or caption bake; shows doubled text rather than a uniform outline |
| Roku native captions | Video node renders the selected SRT with its Uniform edge effect | No app bitmap baking; Roku fonts, size presets and layout |

The three whole-label/line experiments use native zero tracking, displayed explicitly in settings. Switching back to the reference or glyph mode restores the chosen tracking value. The live Label pair uses native Label wrapping and line metrics, so layout can differ from the bitmap modes.

Choose **Compare all at tracking 0** on a paused cue. The worker renders the same text/style through the four bitmap strategies, once with its glyph cache reset and three more times warm. The overlay shows first bake, warm mean, drawing and PNG timings. The native font/driver cache is not reset, so the first sample is not a device-cold benchmark. Live Label setup time is reported separately; SceneGraph GPU time is not exposed and must not be compared directly with full bitmap bake time. Artificial delay is excluded from bake timing. Poster load time is measured separately.

The worker renders opaque text at twice the display resolution. A disk of half-pixel offsets expands the silhouette with round corners. It applies the requested 60% alpha once when composing the outline, then places the foreground over it. This avoids the opacity buildup caused by repeatedly drawing translucent outlines. Bounded tiles stay within Roku's 2048-pixel bitmap limit. No bitmap is modified after being used as a draw source.

The Task writes one PNG per cue/style generation, with a UUID per launch to prevent Roku from reusing an older texture at the same URI. Only serializable metadata and file URIs cross into the SceneGraph thread. A Poster displays the PNG once `loadStatus` is ready. A normal Label remains visible while baking or decoding, or after a failure. The fallback has the selected font, colour, wrapping and alignment; it intentionally has no outline or custom tracking.

The long-lived Task retains glyph masks across cues and colour/tracking/layout changes. Font size or outline radius changes replace the mask cache. Its FIFO budget is 12 MiB. In glyph mode, after upcoming cues are ready, the worker warms letters, digits and common punctuation in batches of four, including while a cue is visible. Active cues take priority between batches.

The current missing cue takes priority. Continuous prefetch fills a moving window containing the current cue and the next cues, up to the cache limit, even during a visible subtitle or paused playback. It sleeps when that window is full, then resumes as the playhead advances. A two-entry cache holds the current cue plus one upcoming cue, without repeatedly evicting and rebaking the same entries. Memory admission stops background work that cannot fit instead of churning the window. Cache entries are bounded to 2–12, default 8, and a 16 MiB RGBA estimate. The estimate is `width × height × 4`, not measured resident GPU memory. Cached PNGs are files; only the displayed Poster needs a decoded texture. Obsolete files are deleted by the Task, and old-generation results cannot change the visible caption. Style changes clear the cache; changing placement only repositions the existing image.

The overlay reports cache occupancy, RGBA estimate, Task state, bake duration, cue hit/miss counts, Label fallback count/wait duration, evictions, discarded stale results, font registration, glyph cache occupancy, layout/glyph/draw/PNG timings, strategy comparison and font metrics.

## Native Roku caption mode

Select **Roku native captions** in the first settings row. From the initial Round reference mode, press Up then Left. The same `stress` / `bunny` track selection and cue-step controls apply. Native mode hides custom caption nodes and stops scheduling bitmap/glyph work. The existing Task stays alive for switching back.

Native captions use `Video.captionStyle` with `Text/Effect: Uniform`, sans serif proportional, white, and background/window opacity Off. Native size (Small/Medium/Large), edge effect (Uniform/None) and foreground colour can be changed in the rig. Grey settings belong to the custom renderer. Roku controls the edge width/colour, font metrics, wrapping and placement; the native caption API cannot select the bundled Gotham file. On Roku OS 15.3+, `captionRenderArea` follows the resized video picture. Older devices require fullscreen native captions.

Native mode selects the same packaged SRT files used by the custom renderer. It reselects the native track when entering the mode so a track initially suppressed during custom rendering is loaded. Choosing native mode enables global captions; switching back or exiting with Back restores the previous caption mode if it is still On. Caption appearance is assigned on the Video node, not written into device preferences.

## Repeatable checks

The parser/layout checks remain available by adding `subtitle_self_tests=1` to the app manifest before deployment. They are disabled during normal rapid-dev launches. Before switching to rapid-dev, 26 native checks passed with Gotham, including the uppercase/lowercase width-cache regression. Current verification uses the running Roku, remote controls, logs and HDMI capture.

1. Play from zero. The first cue appears immediately. Pause during the first cue. Watch the cache reach its limit while the same caption remains visible, then see later cues use baked images.
2. Pause and step both directions. Confirm the video remains paused and the cue follows the reported playhead.
3. Open settings, change size, tracking, line height, wrap width, colours and alignment. Step to long and multiline cues to check wrapping and clipping.
4. Set bake delay to 3000 ms. Clear the cache with Replay while paused on a cue. A regular Label appears immediately; the outline replaces it when the PNG is ready.
5. Change styles repeatedly while a delayed bake runs. The stale counter increases and the previous style never replaces the current one.
6. Toggle forced fallback, playback controls and picture size. Confirm fallback remains readable and captions reposition/scale with the picture.
7. Switch to `bunny`, clear the cache, and step through real captions. Set a two-entry cache and step through several cues to observe eviction.
8. Change rendering strategies on a paused cue and run the comparison. Inspect the underlay modes over a bright video frame to see their alignment limitation.
9. Close the menu and press Back to stop the Task/video and exit.

Roku developer screenshots omit the hardware video plane. Use an HDMI capture device when evidence needs to show the film behind the caption.

## Scope and remaining production work

This rig answers whether a native Task can render custom-font outlined subtitles and prepare them between cues. The requested controls deliberately override caption appearance for experimentation. It does not yet implement the ticket's production mapping of viewer caption preferences or background overrides, track downloading/authentication, multilingual shaping with custom tracking, or integration with an application player. Overlapping SRT cues choose the latest active cue. Whole-line strategies retain native shaping. Per-glyph rendering and custom tracking are intended for the Latin-script fixtures, not general multilingual shaping.

The round outline is a raster expansion sampled at 2x, not a vector stroke. The default has no caption background rectangle. The 60px margin locates the caption bitmap box, including its transparent antialiasing gutter. Exact Figma glyph-edge alignment and low-end Roku/OS 16 performance need a separate production pass.

## Sources

- [Roku LabelBase](https://developer.roku.com/dev/docs/label-base) and [Label](https://developer.roku.com/dev/docs/label) expose alignment, wrapping and line spacing, but no outline or tracking fields.
- [ifDraw2D](https://developer.roku.com/dev/docs/ifdraw2d) supplies antialiased DrawText, scaled bitmap composition and PNG encoding. [ifFont](https://developer.roku.com/dev/docs/iffont) supplies layout metrics.
- [Task](https://developer.roku.com/dev/docs/task) documents the persistent worker pattern and thread boundaries.
- [Video](https://developer.roku.com/dev/docs/video) documents playhead notifications, accurate seek, autoplay after seek and the system star menu.
- [Deprecated APIs](https://developer.roku.com/dev/docs/deprecated-apis) lists the removed legacy `roCaptionRenderer`.
- `app/subtitles/big-buck-bunny.srt` is unchanged from [Demuxed's Big Buck Captions](https://github.com/demuxed/big-buck-captions), Creative Commons Attribution 3.0. Captions created for Demuxed 2022, based on the Blender Institute Peach project. [CC BY 3.0 license](https://creativecommons.org/licenses/by/3.0/).
- Big Buck Bunny is © 2008 Blender Foundation, [project site](https://peach.blender.org/), CC BY 3.0. Video is streamed from [Mux's public test stream](https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8), not bundled.
- `layout-stress.srt` is original diagnostic text for this rig, not a dialogue transcription.

## CPU sampling

Run this external development recorder while using the remote:

```sh
python3 native-rigs/roku-subtitles/measure-cpu.py --seconds 60 --output artifacts/subtitle-cpu
```

It reads Roku's `query/chanperf` endpoint in 250 ms windows and records app user/kernel CPU percentages, RAM, process counters and the device console. ECP runs on the development host, never inside the app. `startedAt`/`endedAt` on bake logs use device UTC with millisecond precision for correlation. The comparison inserts 750 ms between strategies so the sampling windows can distinguish them.

These are sampled app CPU peaks across the device's cores, not instantaneous peaks or GPU measurements. A render shorter than the sampling window is averaged with surrounding activity. CPU figures include the SceneGraph thread, video and other work in the app process; compare against a paused or playing baseline as appropriate. The recorder records missing samples as errors and retains process identity rather than substituting zero.
