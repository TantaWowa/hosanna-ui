# Foreground similarity protocol

Version `foreground-v1` asks how closely two **native stills** agree in
local contrast, structure and color. It is a diagnostic image similarity
measure. It has no human preference data and makes no claim about which
differences a viewer can detect.

## Definition frozen before the challenge

1. Decode the original developer JPEG and lossless Edge PNG to the same
   8-bit sRGB used by the strict comparison. Use the planned scene size
   and foreground rectangles unchanged for both previews. No search,
   resize, exposure correction, recompression or background adjustment.
2. Within each rectangle, use 8 × 8 windows with uniform weights. Start at
   its top left and advance four pixels on each axis. Include a final
   window flush with each far edge if needed. Never extend beyond the
   rectangle. For an extent under eight, use that full extent once and
   keep the result diagnostic only. Reject empty or out-of-frame regions.
3. Work on the encoded channel values. For each pixel compute luma
   `Y = (77R + 150G + 29B) / 256`. Within each window use population moments.
   The contrast and structure term of structural similarity is
   `S = max(0, (2 cov(Y₁,Y₂) + 225) / (var(Y₁) + var(Y₂) + 225))`.
   Use a separate local color term in place of the luminance ratio.
   For differences of window means use
   `D² = ΔY² + ((ΔB − ΔY) / 1.772)² + ((ΔR − ΔY) / 1.402)²`.
   The window score is `S × 1600 / (1600 + D²)`, from zero to one.
   Color shifts lower the score even on flat fills. Contrast reversal
   cannot cancel a color error. A perfect copy scores one.
4. Report the arithmetic mean of window scores and the lowest score with
   its location. Compare unrounded values. Each region needs a mean of
   at least **0.985** and every window must reach **0.75**. The constants
   set a 15-level contrast stabilizer and a 40-level color scale. For
   otherwise identical windows the limits correspond to a uniform color
   distance of about 4.94 and a single-window distance of about 23.09.
   These are engineering thresholds, fixed across targets and resolutions.
5. Require all planned regions at all comparable checkpoints and all
   resolutions. Never pool areas or average across a journey. Keep the
   raw strict and calibrated decisions unchanged. Do not score evidence
   gaps, blanks or unmatched free-running phases as passes. Keep actual
   content, geometry, clipping, typography, motion, state, input, event
   and timing checks binding. A single still cannot establish timing.

## Validation plan

Use the unchanged offline gallery ZIPs for LabelExample, CheckListExample,
ExtendingCustomComponents and MultiStyleLabelExample. Replay the gallery
schedule at native HD or Full HD as specified. Compare fresh Ultra
developer captures to independent repeats. Use both Edge previews for
the sample scores. Keep foreground decisions separate from whole-viewport
and behavioral observations.

Challenge the repeat captures in memory, before comparing them to the
first Ultra run. Shift a label one pixel, remove its text, blur it and
replace one text region with another. Change the rectangle color and
clip one column. Also try a very small tint. Remove the highlight using
the unfocused row and substitute a stale checklist frame. Reject blank
output. Check motion separately by comparing an intermediate native
checklist recording frame with a frozen earlier frame. This is a
sensitivity check only. HDMI never supplies still scores.

For each trial retain the clean baseline, numeric outcome and any gap.
Report rejected repeats, missed alterations and inconclusive trials.
Do not tune the cutoffs on these inputs or count a mismatch on an
already failing baseline as a detection.
