# Local HLS thumbnail proof fixture

This is original synthetic test content. It contains no client media, account
identifiers, credentials, remote URLs or third-party artwork.

The video is a silent 320x180 color field at 2 fps, encoded as H.264 Constrained
Baseline level 3.0 in twelve 60-second MPEG-TS segments. It lasts 720 seconds
so the existing 650/660-second thumbnail regression remains meaningful.
The master exposes native `EXT-X-IMAGE-STREAM-INF` metadata, not an external VTT.

The four original JPEG sheets are 1600x720, each arranged as 5x4 tiles of
320x180. Tiles represent ten-second intervals; sheets start at 0, 200, 400
and 600 seconds. The final image playlist entry lasts 120 seconds. The tiles
at 650 and 660 seconds are in `thumbnail-sprite003.jpg` at crops
`[0,180,320,180]` and `[320,180,320,180]` respectively.

## Reproduce the video

Generated with `@ffmpeg-installer/linux-x64@4.1.0`:
`ffmpeg version N-47683-g0e8eb07980-static https://johnvansickle.com/ffmpeg/  Copyright (c) 2000-2018 the FFmpeg developers`.

Run from this directory with that portable executable as `ffmpeg`:

```bash
ffmpeg -hide_banner -loglevel error \
  -f lavfi -i color=c=0x183449:s=320x180:r=2 -t 720 -an \
  -c:v libx264 -profile:v baseline -level 3.0 -pix_fmt yuv420p \
  -g 120 -keyint_min 120 -sc_threshold 0 \
  -f hls -hls_time 60 -hls_playlist_type vod \
  -hls_segment_filename segment%02d.ts media.m3u8
```

The JPEG sheets were drawn directly with Pillow. Sheet `s`, tile `t` uses
global index `i = 20*s+t` and RGB
`((37*i+35)%190+30, (67*i+19)%190+30, (97*i+71)%190+30)`,
a three-pixel white border, and labels for the time, sheet and tile. JPEG
quality is 88. No source image was copied.

## Use

The rig serves these assets through the existing local-content-server URL,
using root build-config `serverIp`. For manual runs, point that value at the
development server host that the Roku or browser can reach. The focused test
uses the current browser HLS parser and reads the manifests locally.

All nineteen media files are registered in `assets/meta/rig-assets.json`.
