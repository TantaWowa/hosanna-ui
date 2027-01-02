# Capture calibration protocol

Version `ultra-jpeg-v1` covers native developer screenshots from a
Roku Ultra 4850X running OS 16.0.4 with a 1920 × 1080 UI. Evaluate
1280 × 720 and 1920 × 1080 designs separately. Use the same algorithm
for both targets and both resolutions. Keep every strict result and
all original masks, including overlap. No HDMI frames enter the model.

## Freeze before validation

The [signal chart](gallery-signal.md) and the separate FhdBoard
rectangle chart are the fitting set. The Ultra's two quantization tables
and chroma sampling match Sharp 0.33.5 at quality 75 and 4:2:0. A single
full-frame encoding of the clean RGB raster reproduced the static chart
regions exactly (1920 × 800 and 1280 × 720). The native flat-color
control differed from specified values by at most one level. Allow
one rounding level per input when testing local bias.

1. Compare the actual Edge RGB pixels with the Ultra, as before. Encode
   that same complete Edge frame once, before cropping. Record changed
   pixels from Edge to prediction and independently from Ultra to
   prediction. Never subtract one count from the other.
2. Reject a foreground region if more than 2% of its predicted pixels
   have any absolute channel difference above 24 against the still.
   Also reject it if any 8 × 8 tile has a per-channel mean absolute
   error above 2. Start tiles at the region's top left. Include every
   partial tile. Keep the original whole-frame limit and clock allowance.
3. Use two new offline charts, one per design resolution, with real
   screenshot repeats. Test colors, thin edges, synthetic lettering,
   placement, stacking, crop, missing content and a focus change. Compare
   each unmodified browser raster with an independently drawn source.
   Challenge each class with a deliberate defect in a copy. Count
   clean rejections, accepted defects and uncertain observations separately.
   Any such outcome disqualifies that resolution. Keep all measured
   counts available and the affected calibrated score unmeasured.
4. Do not retune from validation results. A new version must use fresh
   validation inputs. Keep content, geometry, typography, clipping, motion
   and behavior checks binding. Launch-relative free-running animation
   frames cannot establish agreement.

## Score a gallery replay

Use the [gallery instructions](gallery.md#score-an-existing-replay) to
set `suite`, `evidence`, `head` and the output directory. The head is
the simulator revision recorded at **capture**. Run from the repository
root with the locked dependencies. Supply the usual `--review FILE`
when replaying signed observations.

```sh
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" \
  --calibrated > "$out/with-calibration.json"
node --test "$suite/gallery-calibration.node-test.mjs"
```

This reads local files only. Omitting `--calibrated` produces the
original report. Enabling it adds the following fields.

- `calibration` identifies the model version, exact JPEG table digest,
  sampling, device profile, versioned validation decisions and separate
  counts for 64 originals and 15 offline URL controls.
- `rows[].calibrated` and `controls[].calibrated` aggregate every required
  resolution separately for `hosanna` and `engine`. Keep `scores` and all
  review bindings as the strict history.
- In each `cases[].results` entry read `calibrated.pixels` for the
  decision about the predicted capture alone. `visual` also requires all
  existing visual checks to pass, including content. `combined` additionally
  requires every applicable behavior check. A pixel match cannot replace a
  failed or incomplete inspection. A confirmed failure still counts in
  the rollup when `pixels` is unmeasured. Read the individual `checks`.
- Pair `calibrated.frames` with `measurements.frames` by index. In the
  same `regions` order, `changed` counts Ultra to prediction, `sameFrame`
  counts original Edge to prediction and `total` is the unchanged area.
  `tile.mean` is the worst mean absolute channel error. A nonzero result
  includes the tile rectangle and channel (0 red, 1 green, 2 blue).
  `over` flags only the 2% limit and `exceeds` includes the tile guard.
  `whole` retains the uncropped prediction count. Inspect every `gap`.
  Never substitute a sum across overlapping masks for a region decision.

The only validated stratum is native Full HD on the profile above.
Use HD results for diagnosis only. A different device, OS, display,
encoding or Sharp version, an incomplete capture, or an unmatched
animation phase cannot receive a calibrated pass. Keep the available
diagnostic values. Do not use an HDMI frame, rescale an
HD capture, rerender expected layers or switch to a different model.

## Verify the validation result

`5991059ebf1b89eedb9da46bece6eb7b4a906696` froze the above rules before
the new charts existed. On January 2, 2027 the same commit ran both
charts in Edge 159.0.4402.72 with Hosanna and brs-engine 2.7.4 plus
brs-scenegraph 0.7.4. Each native run had its own exclusive physical
lease on the `ms` Device Deck. Both returned Home and released the lease.
Use a private copy of the reference kit for the original validation.

```sh
export ROKU_CALIBRATION_REFERENCE=/path/to/private/kit
node "$suite/gallery-calibration-check.mjs" --kit "$ROKU_CALIBRATION_REFERENCE" \
  --head 5991059ebf1b89eedb9da46bece6eb7b4a906696 > "$out/validation.json"
node --test "$suite/gallery-calibration.node-test.mjs"
```

The kit holds `hd.zip`, `hd.json`, `fhd.zip`, `fhd.json` and six directories
named `{hd,fhd}-{device,hosanna,engine}`. Each directory has a gallery
`run.json` and three original `frame-N` JPEGs or PNGs. Each plan digest
pins its layers, crop and defect coordinates, and ZIP digest.

| Design | Chart ZIP SHA-256 |
| --- | --- |
| HD | `361388d921039f5d424eba601511ec9e1d8090292e1be16d7fbc813f8c60b2b5` |
| Full HD | `e32b2946da682b1e869abd10ac2f8f5fda1a3eb1af1cddcf8907a54ef6f281ca` |

To repeat the capture, use the [Device Deck wrapper](refresh.md#capture)
and [Edge setup](gallery.md#capture-matching-journeys) with the same
offline charts, a fresh directory and no launch parameters. Use the
native design size on a 1080p UI. Start observations at 4,950 ms, press
Right and Left at offsets 1,325 and 3,525 ms and capture at 0, 2,200
and 4,400 ms. Record the three focus messages and the actual input
times. The largest paired key skew was 8 ms. Every target returned to
its byte-identical first still. These steps verify settled states.
Motion timing still requires independent recordings and event checks.

The verifier compares each browser with its own independently rasterized
control, then uses the real browser pixels as input to the prediction.
The plan paints one deliberate error at a time on copies. Seven use the
initial frame. The eighth restores the previous focus on return.
A detected defect needs a passing clean baseline. Rejections on failed
baselines are uncertain. A changed source raster or a broken reference
rejects the verification. Do not update the approved profile on that basis.

| Per simulator | Clean observations | False failures | Defects | False passes | Uncertain defects |
| --- | ---: | ---: | ---: | ---: | ---: |
| HD | 24 | 24 | 8 | 0 | 8 |
| Full HD | 24 | 0 | 8 | 0 | 0 |

Each chart has eight 287 × 271 regions observed three times. Repeated
frames are correlated. The test covers synthetic opaque artwork, including
letter shapes. It cannot verify fonts, independent semantic checks or all
possible content. See [the measured examples](../../../website/docs/platforms/roku-rectangle-capture.md#calibrated-capture-score).
