# Web Video Casting

`WebSGVideo` keeps playback in the web layer with its owned `HTMLVideoElement`, while exposing cast state and picker commands for custom Hosanna UI.

## AirPlay

On WebKit-capable browsers, the video element is marked with `x-webkit-airplay="allow"`. A custom Hosanna button can call `showCastPicker()` on the video node or `SharedVideoPlayerState.openCastPicker()`, which delegates to `HTMLVideoElement.webkitShowPlaybackTargetPicker()` when available. Availability and active wireless route state are tracked through WebKit media events.

## Chromecast

On Chrome browsers, the web implementation can lazily load the Google Cast Web Sender SDK and use `cast.framework` / `chrome.cast` when those globals are available. The custom UI trigger requests a Cast session and best-effort loads the current media URL with the current playback position.

Use an HTTPS host for browser casting tests and trust its development certificate
on the browser device. Start the app from its owning host project.

The web bridge owns these browser APIs; Roku playback uses SceneGraph.
