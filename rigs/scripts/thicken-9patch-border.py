#!/usr/bin/env python3
"""
Create a thicker-border version of a 9-patch focus rect.
Preserves the 9-patch marker pixels (row 0, col 0) exactly.
Uses morphological dilation on the content area to thicken the border.
"""
import sys
from pathlib import Path

try:
    from PIL import Image
    import numpy as np
except ImportError:
    print("Need: pip install Pillow numpy")
    sys.exit(1)


def dilate_binary(mask: np.ndarray, iterations: int) -> np.ndarray:
    """Dilate binary mask using 3x3 structuring element."""
    try:
        from scipy.ndimage import binary_dilation
        return binary_dilation(mask, iterations=iterations).astype(np.uint8)
    except ImportError:
        # Fallback: manual 3x3 dilation
        out = mask.copy()
        for _ in range(iterations):
            padded = np.pad(out, 1, mode="constant", constant_values=0)
            out = np.maximum(
                out,
                np.maximum(
                    np.maximum(padded[:-2, 1:-1], padded[2:, 1:-1]),
                    np.maximum(padded[1:-1, :-2], padded[1:-1, 2:]),
                )
            )
        return out


def main():
    script_dir = Path(__file__).parent
    project_root = script_dir.parent
    assets = project_root / "assets" / "images"
    src = assets / "input-focusrect.9.png"
    dst = assets / "input-focusrect-thick.9.png"
    thickness = 2  # extra pixels to add to border (dilate radius)

    if not src.exists():
        print(f"Source not found: {src}")
        sys.exit(1)

    im = Image.open(src).convert("RGBA")
    arr = np.array(im)
    h, w = arr.shape[:2]

    # 9-patch: row 0 and col 0 are markers - preserve exactly
    top_row = arr[0:1, :, :].copy()
    left_col = arr[:, 0:1, :].copy()

    # Content area: rows 1..h-1, cols 1..w-1
    content = arr[1:, 1:, :].copy()
    alpha = content[:, :, 3]

    # Binary mask: opaque (border) = 1, transparent (center) = 0
    mask = (alpha > 32).astype(np.uint8)

    # Dilate to thicken border (iterations = extra pixels)
    dilated = dilate_binary(mask, thickness)

    # Blend: keep original color where dilated, use white for new border pixels
    # Preserve anti-aliasing: scale alpha by dilated mask
    new_alpha = np.minimum(255, alpha + dilated.astype(np.uint8) * 200)
    new_alpha = np.where(dilated > 0, np.maximum(alpha, 200), alpha)

    # Simpler: where dilated, set white with high alpha
    content[:, :, 0] = 255
    content[:, :, 1] = 255
    content[:, :, 2] = 255
    content[:, :, 3] = np.where(dilated > 0, 255, alpha)

    # Rebuild full image with preserved markers
    out = np.zeros_like(arr)
    out[0, :] = top_row[0]
    out[:, 0] = left_col[:, 0]
    out[1:, 1:] = content

    Image.fromarray(out).save(dst)
    print(f"Created: {dst}")


if __name__ == "__main__":
    main()
