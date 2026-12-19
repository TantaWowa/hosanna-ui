---
name: roku-poster-lifecycle
description: Use when creating, modifying or reviewing a custom Hosanna UI component that displays remote images on Roku, including slideshows, backgrounds and renderers that allocate native Poster nodes. Check what happens to each image binding during Instant Resume.
---

# Roku Poster lifecycle

Trace each Poster from acquisition through binding, system suspend, resume and
release. Check the installed SDK and the app's scene handlers. Choose the path
that matches the binding owner.

## Released and rebound

For a photo card, start with `Image({ imageUri: photoUrl, width: 640, height: 360 })`.
If the view hibernates, `ImageView` clears the URI on renderer release and
reapplies it on wake. The pool may return the same node. When both writes
already happen, skip additional recovery.

## Retained across system suspend

For managed fragments, check that the installed `ViewFragmentProvider` exposes
`suspendLoadingPosters()` and `resumeLoadingPosters()`. The default scene in
versions with these hooks calls them for the app. Check custom scene wiring
before adding a second handler.

For a slideshow that owns two retained Posters, track each slide separately.
For example, if slide A is ready and slide B is loading a remote URL, leave A
alone. Save B's HTTP(S) URI and clear it on system suspend. Restore it once on
system resume only while the original binding is current and the URI is empty.
Discard saved state on rebind or release, even when the new URI is empty.
Keep these writes out of ordinary navigation. Use the system events directly
without scheduling a delayed retry.

See the [TypeScript examples](../../../website/docs/ui-and-interaction-image.mdx#roku-instant-resume).

## Verify the component

Exercise the actual component with a pending image. Check that navigation
does not restart the request, a system resume restores it once, and recycling
the view prevents stale artwork. Record which lifecycle path ran. The
[Poster Wake rig](../../../rigs/README.md#poster-wake) demonstrates the
managed-fragment case. A custom renderer needs its own check on Roku.
