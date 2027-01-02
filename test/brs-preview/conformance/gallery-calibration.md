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
