# Rendering Issue Scenarios — Step-by-Step Runbook

Covers visual rendering bugs: image flicker, view not rendering, layout wrong, animation glitches.
Each scenario has MCP tool sequence + source code pointers.

---

## Scenario R1: Image Flicker During Animation/Scroll

**Symptoms:** Poster/image blinks or reloads during scroll, focus movement, or animation.

**Step 1 — Detect render hotspots:**
```
render_frequency({ duration_ms: 2000, watch_renderer_types: ["WebSGPoster"] })
→ Check: Any poster with >10 renders/sec? → HOTSPOT
→ Check: Trigger fields — which @sgField causes each render?
  - "uri" triggering render = image reload on every frame (BUG)
  - "rotation"/"opacity" triggering render = animation causing unnecessary reload
→ Check: State cycling? (loadStatus: ready→loading→ready = flickering)
```

**Step 2 — Isolate the view:**
```
render_frequency({ watch_hids: ["<viewHid>"], duration_ms: 2000, keys: ["Right"] })
→ Check: renders/sec for this specific view
→ Check: Is the trigger field changing value or just being re-set to same value?
```

**Step 3 — Check if it's recycling-related:**
```
diff_state({ keys: ["Right"], watch_hids: ["<viewHid>"] })
→ Check: Did the poster's uri change? Or same uri set again?
→ In CV: Check cellContentId — did cell get recycled with same data?
```

**Step 4 — Read source code:**
- `WebSGPoster.ts` → `render()` — does it check `_lastResolvedUri` before reload?
- Check: `@sgField` setters — do they trigger `render()` unconditionally?
- Check: Is blend color change triggering full image reload instead of CSS re-tint?
- For CV cells: `DynamicCell.ts` → does `applyViewStatus()` trigger poster re-render?

**Common root causes:**
- `render()` reloads image every call without URI comparison
- `@sgField` for rotation/opacity triggers `render()` which clears and reloads image
- `loadStatus` cycles ready→loading→ready on every animation frame
- Cell recycling: fragment reset triggers poster clear, then same URI set → flash
- Blend color change path does full reload instead of CSS filter

---

## Scenario R2: View Not Rendering (Blank/Invisible)

**Symptoms:** Area of screen is blank, view should be visible but isn't.

**Step 1 — Find the view:**
```
find_views({ query: "<expected text or id>" })
→ Check: Does the view exist? Is visible=true?
→ Note the _hid
```

**Step 2 — Check lifecycle:**
```
inspect_lifecycle({ _hid: "<viewHid>" })
→ Check: viewPhase — should be 2 (mounted)
  - 0 = init (never mounted)
  - 1 = mounting (stuck mid-mount)
  - 3 = unmounting
→ Check: rendererAttached — should be true
→ CRITICAL: viewPhase=2 + rendererAttached=false = renderer detached bug
```

**Step 3 — Check view properties:**
```
get_view_details({ _hid: "<viewHid>", isFullObject: true })
→ Check: visible, opacity — is it hidden?
→ Check: width, height — is it 0x0?
→ Check: translation — is it off-screen?
→ Check: _renderer — does it exist?
```

**Step 4 — Check parent chain:**
```
get_view_hierarchy({ _hid: "<viewHid>", depth: 3 })
→ Check: Is any parent hidden/0-size/off-screen?
→ Check: Is the view actually in the active view tree?
```

**Step 5 — Read source code:**
- Check view's `getViews()` — does it return children?
- Check `onMount()` — does it set up renderer?
- Check `onStateChanged()` — does it update renderer properties?
- For `@state private` fields: must be public for reactivity to work

**Common root causes:**
- `@state` field is `private` — doesn't trigger re-render
- `viewPhase` stuck at 0 — `onMount` never called
- Parent view has `visible=false` or `opacity=0`
- View created but not added to parent's `getViews()` return
- Renderer not synced in `render()` — properties only set in `onMount()`

---

## Scenario R3: Layout Wrong (View at Wrong Position/Size)

**Symptoms:** Views overlapping, wrong spacing, incorrect dimensions.

**Step 1 — Get view details:**
```
get_view_details({ _hid: "<viewHid>", isFullObject: true })
→ Check: translation, width, height — match expected?
→ Check: Does parent layout (HGroup/VGroup/Group) explain the position?
```

**Step 2 — Compare before/after:**
```
diff_state({ keys: ["<key>"], watch_hids: ["<viewHid>"] })
→ Check: Did translation/width/height change?
→ Check: Which key caused the layout change?
```

**Step 3 — Take screenshot:**
```
take_web_screenshot({ outputPath: "/tmp/layout-bug.png" })
→ Compare visual vs reported properties
```

**Step 4 — Read source code:**
- Check view's `layoutAt()` — how does it compute position?
- Check parent's layout type (HGroup, VGroup, Group) — what order are children?
- Later siblings render on top (z-order = render order)
- Check `clippingRect` — is content being clipped?

**Common root causes:**
- `layoutAt()` not accounting for sibling sizes
- Z-order wrong — later children render on top, obscuring earlier ones
- `clippingRect` too small — content renders but is clipped
- Missing `@layoutState` — property change doesn't trigger layout recalc

---

## Scenario R4: Animation Not Smooth (Jumps/Stutters)

**Symptoms:** Animation jumps instead of smooth transition, or stutters during movement.

**Step 1 — Capture animation frames:**
```
diff_state({ keys: ["<key>"], animation_frames: true, watch_hids: ["<viewHid>"] })
→ Check: isSmoothAnimation vs isImmediateJump
→ Check: frame count — smooth should have 5+ frames, jump has 1-2
→ Check: property values per frame — are they interpolating smoothly?
```

**Step 2 — Per-key animation verdict:**
```
diff_state({ keys: ["Down", "Down", "Down"], per_key_animation: true })
→ Check: Which specific key caused the jump?
→ Check: Is it consistent or intermittent?
```

**Step 3 — Check render frequency:**
```
render_frequency({ duration_ms: 2000, keys: ["<key>"] })
→ Check: Is the animated view rendering at expected rate (60fps)?
→ Check: Are other views stealing render cycles?
```

**Step 4 — Read source code:**
- Check animation implementation: is it using `animateViews()` or manual tick?
- Check: Is `@state` mutation during animation causing full rebuild?
- Check: Is `timerService.registerTickable()` called?
- For CV: Check `timeToNextRow` — is it 0 (instant jump)?

**Common root causes:**
- `@state` mutation in animation tick → triggers `getViews()` rebuild → frame drop
- `jumpToRow()` used instead of `scrollToRow()` — instant, no animation
- Timer not registered → animation doesn't run
- Animation completed in 1 frame because duration too short or delta too large

---

## Scenario R5: View Keeps Rebuilding (Performance)

**Symptoms:** UI sluggish, views flash or reset unexpectedly.

**Step 1 — Trace renders:**
```
trace_render({ keys: ["<key>"], watch_hids: ["<viewHid>"] })
→ Check: setState() calls — how many per key press?
→ Check: getViews() rebuilds — how many?
→ Check: Which @state field is triggering rebuilds?
```

**Step 2 — Check render frequency:**
```
render_frequency({ duration_ms: 2000, watch_hids: ["<viewHid>"] })
→ Check: renders/sec — should be <5 for idle, <60 during animation
→ Check: State cycling patterns (value A→B→A within 250ms)
```

**Step 3 — Read source code:**
- Check if `@state` is mutated in event handlers (onFocus, onKeyEvent, timer callbacks)
- Check if high-frequency handler calls `setState()` → triggers full rebuild
- Fix: Use private field + `getSubView()` to update directly

**Common root causes:**
- `@state` mutation in `onKeyEvent` or `onFocusedChildChange` → rebuild every key press
- `@state` in animation tick → 60 rebuilds/sec
- Two-way binding loop: setState → render → observer → setState

---

## Scenario R6: Renderer Properties Not Updating

**Symptoms:** Changing a property (color, size, text) doesn't update the visual.

**Step 1 — Check current value:**
```
get_view_details({ _hid: "<viewHid>", isFullObject: true })
→ Check: Does the property have expected value in the view?
→ Check: Does the _renderer have the expected value?
```

**Step 2 — Watch for changes:**
```
diff_state({ keys: ["<key>"], watch_hids: ["<viewHid>"], watch_renderer: true })
→ Check: Did the view property change?
→ Check: Did the _renderer property change? (might differ during animation)
```

**Step 3 — Read source code:**
- Check: Is the property set in both `onMount()` AND `render()`?
- Properties like `backgroundUri`, `backgroundBlendColor`, `width`, `height` on native renderers must sync in both
- Check: Is `@sgField` decorator used? It auto-syncs view → renderer
- Check: Is the property in the right config state key? (`normal` vs `focused`)

**Common root causes:**
- Property set only in `onMount()`, not in `render()` → never updates after first render
- `@sgField` missing → view value changes but renderer not updated
- Config key mismatch: `ViewStatus.FocusSelected` maps to `'focusSelected'` not `'focusedSelected'`
- Font resolution: `fontKey: '~theme.fonts.xxx'` not resolved — use `appConfig.get()` instead

---

## Quick Reference: Rendering Issue → First Tool

| Issue | First Tool | What to Check |
|-------|-----------|---------------|
| Image flicker | `render_frequency` | renders/sec, trigger fields, state cycling |
| View invisible | `inspect_lifecycle` | viewPhase, rendererAttached |
| Wrong position/size | `get_view_details` | translation, width, height |
| Animation jumps | `diff_state` + animation_frames | frame count, smooth vs jump |
| View keeps rebuilding | `trace_render` | setState count, @state triggers |
| Property not updating | `get_view_details` + watch_renderer | view vs renderer values |
