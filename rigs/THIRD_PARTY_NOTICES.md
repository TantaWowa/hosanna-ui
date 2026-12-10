# Rig media notices

## Sound rig

Both recordings use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Packaged file | Source and conversion |
| --- | --- |
| `assets/audio/rigs/sound-rig/music.mp3` | **Funky Menu Loop** by iamoneabe (Aron Elal). The [longer MP3 edit](https://opengameart.org/content/funky-menu-loop) was re-encoded at 96 kbit/s for the rig. |
| `assets/audio/rigs/sound-rig/sfx-1.wav` | **UI Audio** by Kenney. The rig uses `click1.ogg` from the [UI Audio pack](https://kenney.nl/assets/ui-audio), converted to mono 22,050 Hz PCM WAV. |

## Sample artwork and player animation

The control, focus, icon, loading, video-thumbnail mask and background images,
Hosanna logos, and diagnostic nine-patches in `assets/images/` come from
TantaWowa's Hosanna UI samples. These include the top-level circle, mask and
pixel fixtures. The sources are under `assets/images/` in
`TantaWowa/hosanna-ui-samples` at revision
`99f10b22488e1f32476ab6d3c905c6798a7961a4`.

The author records the player sheet as repository-owned in
`assets/images/animated-image/README.md` at that revision. The three frames
of the lossless WebP were cropped from the sheet at x offsets 0, 64 and 128.
Each frame is 64 × 80 pixels and plays for 140 ms. The rig ships both files
unchanged under the following MIT license.

| Path in both the rig and the samples | SHA-256 |
| --- | --- |
| `assets/images/rigs/animated-poster-player-spritesheet.png` | `0c956ab19b90fb0e1ca6fe3d7bcaa332a3aa6c826e490756a3decd9a654908ae` |
| `assets/images/animated-image/player-loop.webp` | `458fa6a6ebab3218ba53f270e71db5adda2cca122ec2c00bc8f065f87e6ac7a9` |

MIT License

Copyright (c) 2026 TantaWowa Ltd

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Original test fixtures

Hosanna UI contributors created these assets under the [Apache License 2.0](../LICENSE).

| Files | Source |
| --- | --- |
| `assets/images/rigs/paris.jpg` and `london.jpg` | Geometric skylines drawn for the rig. The Paris fixture is grayscale for the poster effect color checks. The native effect host uses two identical copies. |
| `assets/images/animated-image/lottie-checkout.json` | A check mark drawn with a trim path in a masked precomposition, animated over 75 frames at 30 fps. The JSON contains all artwork. |
| `assets/images/rigs/image-cache-*.png` | Solid-color inputs for the image cache identity rig. |
| `assets/images/rigs/effect-recipes/` and the glass rendering component library | Generated shapes and gradient bitmaps. The [effect recipes](../docs/ui/roku-effect-recipes.md) record the rasterization inputs. |
| `assets/video/thumbnail-proof/` | Synthetic HLS color-field video and numbered thumbnail sheets. See the [fixture recipe](assets/video/thumbnail-proof/README.md). |
| `asset-bundles/comp-lib-proof/source/quadrants.png` | Four colored rectangles. The [component-library proof](asset-bundles/comp-lib-proof/README.md) lists the payloads of the generated and embedded ZIPs. The embedded spinner uses the samples artwork license above. |

## Fonts

See [the font notices](FONT_LICENSES.md) for Bitter, Montserrat, Noto Sans,
Poppins and Roboto. The [Inter license](assets/fonts/Inter-OFL.txt) accompanies
the Inter font, and the [Fraunces license](asset-bundles/comp-lib-proof/source/OFL.txt)
covers the italic font in the component-library fixture. All use the SIL Open
Font License 1.1.

## Rive fixtures

The three files under `public/rive/official-*/` are unchanged from the
[MIT-licensed Rive runtime](https://github.com/rive-app/rive-runtime/blob/0eccefad33f92575d732b9511d139a88d2d7ea9a/LICENSE).

| File | Upstream path |
| --- | --- |
| `coffee_loader.riv` | `renderer/webgpu_player/rivs/coffee_loader.riv` |
| `volume_bars.riv` | `renderer/webgpu_player/rivs/volume_bars.riv` |
| `solid_affects_has_changed.riv` | `tests/unit_tests/assets/solid_affects_has_changed.riv` |

Copyright (c) 2020 Rive.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Streamed video

The caption and audio/subtitle track rigs stream **Sintel**, copyright Blender
Foundation. The film is licensed under [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/).
See [Sintel sharing and attribution](https://durian.blender.org/sharing/).
