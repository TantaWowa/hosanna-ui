import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';

export interface Generate9PatchOptions {
  output: string;
  'input-image'?: string;
  width?: number;
  height?: number;
  shape?: 'rect' | 'rounded_rect' | 'circle' | 'pill';
  'corner-radius'?: number;
  'gradient-type'?: 'none' | 'linear_vertical' | 'linear_horizontal' | 'radial';
  'color-start'?: string;
  'color-end'?: string;
  'stretch-mode'?: 'full' | 'center' | 'edges';
  padding?: number;
  'fixed-size'?: number;
  'force-square'?: boolean;
  'output-dir'?: string;
}

/**
 * Convert hex color to RGBA array (0-255)
 */
function hexToRgba(hexColor: string): [number, number, number, number] {
  // Remove # if present
  hexColor = hexColor.replace('#', '');

  // Parse hex
  const r = parseInt(hexColor.substring(0, 2), 16);
  const g = parseInt(hexColor.substring(2, 4), 16);
  const b = parseInt(hexColor.substring(4, 6), 16);
  const a = hexColor.length === 8 ? parseInt(hexColor.substring(6, 8), 16) : 255;

  return [r, g, b, a];
}

/**
 * Create content area image with shape, gradient, and colors
 */
async function createContentArray(
  width: number,
  height: number,
  shape: 'rect' | 'rounded_rect' | 'circle' | 'pill',
  cornerRadius: number,
  gradientType: 'none' | 'linear_vertical' | 'linear_horizontal' | 'radial',
  colorStart: string,
  colorEnd: string
): Promise<Buffer> {
  const c1 = hexToRgba(colorStart);
  const c2 = hexToRgba(colorEnd);

  // Create base gradient image
  let baseImage: sharp.Sharp;

  if (gradientType === 'none') {
    // Solid color
    baseImage = sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: c1[0], g: c1[1], b: c1[2], alpha: c1[3] / 255 }
      }
    });
  } else if (gradientType === 'linear_vertical') {
    // Vertical gradient: top to bottom
    const gradient = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y++) {
      const t = y / (height - 1);
      const r = Math.round((1 - t) * c1[0] + t * c2[0]);
      const g = Math.round((1 - t) * c1[1] + t * c2[1]);
      const b = Math.round((1 - t) * c1[2] + t * c2[2]);
      const a = Math.round((1 - t) * c1[3] + t * c2[3]);

      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        gradient[idx] = r;
        gradient[idx + 1] = g;
        gradient[idx + 2] = b;
        gradient[idx + 3] = a;
      }
    }
    baseImage = sharp(gradient, { raw: { width, height, channels: 4 } });
  } else if (gradientType === 'linear_horizontal') {
    // Horizontal gradient: left to right
    const gradient = Buffer.alloc(width * height * 4);
    for (let x = 0; x < width; x++) {
      const t = x / (width - 1);
      const r = Math.round((1 - t) * c1[0] + t * c2[0]);
      const g = Math.round((1 - t) * c1[1] + t * c2[1]);
      const b = Math.round((1 - t) * c1[2] + t * c2[2]);
      const a = Math.round((1 - t) * c1[3] + t * c2[3]);

      for (let y = 0; y < height; y++) {
        const idx = (y * width + x) * 4;
        gradient[idx] = r;
        gradient[idx + 1] = g;
        gradient[idx + 2] = b;
        gradient[idx + 3] = a;
      }
    }
    baseImage = sharp(gradient, { raw: { width, height, channels: 4 } });
  } else {
    // Radial gradient
    const gradient = Buffer.alloc(width * height * 4);
    const centerX = width / 2;
    const centerY = height / 2;
    const maxRadius = Math.max(width, height) / 2;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - centerX;
        const dy = y - centerY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const t = Math.min(dist / maxRadius, 1);

        const r = Math.round((1 - t) * c1[0] + t * c2[0]);
        const g = Math.round((1 - t) * c1[1] + t * c2[1]);
        const b = Math.round((1 - t) * c1[2] + t * c2[2]);
        // Python sets alpha to 255 for radial, then applies shape mask
        const a = 255;

        const idx = (y * width + x) * 4;
        gradient[idx] = r;
        gradient[idx + 1] = g;
        gradient[idx + 2] = b;
        gradient[idx + 3] = a;
      }
    }
    baseImage = sharp(gradient, { raw: { width, height, channels: 4 } });
  }

  // Apply shape mask with anti-aliasing
  // Python replaces content[:, :, 3] with mask, so we do the same
  if (shape === 'rect') {
    // No mask needed for rectangle - ensure alpha is 255
    const baseData = await baseImage.raw().toBuffer();
    for (let i = 3; i < baseData.length; i += 4) {
      baseData[i] = 255;
    }
    return await sharp(baseData, { raw: { width, height, channels: 4 } }).png().toBuffer();
  } else if (shape === 'circle') {
    const radius = Math.min(width, height) / 2;
    const centerX = width / 2;
    const centerY = height / 2;
    const aaWidth = 1.5;

    // Create mask array (Python: mask = np.full((height, width), 255, dtype=np.uint8))
    const maskAlpha = Buffer.alloc(width * height);
    const baseData = await baseImage.raw().toBuffer();

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - centerX;
        const dy = y - centerY;
        // Use float64 precision like Python
        const distSq = dx * dx + dy * dy;
        const distFromCenter = Math.sqrt(distSq);
        const d = radius - distFromCenter;
        // Python: alpha = np.clip((d / aa_width) + 0.5, 0, 1)
        const alpha = Math.max(0, Math.min(1, (d / aaWidth) + 0.5));
        // Python: mask = (alpha * 255).astype(np.uint8)
        maskAlpha[y * width + x] = Math.round(alpha * 255);
      }
    }

    // Apply mask to content: content[:, :, 3] = mask
    const result = Buffer.from(baseData);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        result[idx + 3] = maskAlpha[y * width + x];
      }
    }

    return await sharp(result, { raw: { width, height, channels: 4 } }).png().toBuffer();
  } else {
    // rounded_rect or pill
    const cr = shape === 'pill' ? Math.min(width, height) / 2 : Math.min(cornerRadius, Math.min(width, height) / 2);
    const aaWidth = 1.5;

    if (cr <= 0) {
      const baseData = await baseImage.raw().toBuffer();
      for (let i = 3; i < baseData.length; i += 4) {
        baseData[i] = 255;
      }
      return await sharp(baseData, { raw: { width, height, channels: 4 } }).png().toBuffer();
    }

    // Python: mask = np.full((height, width), 255, dtype=np.float64)
    const maskAlpha = Buffer.alloc(width * height);
    maskAlpha.fill(255);

    const baseData = await baseImage.raw().toBuffer();

    // Helper function for corner alpha (matches Python arc_alpha)
    const getCornerAlpha = (x: number, y: number, cx: number, cy: number, r: number): number => {
      const dx = x - cx;
      const dy = y - cy;
      const distSq = dx * dx + dy * dy;
      const distFromCenter = Math.sqrt(distSq);
      const d = r - distFromCenter;
      return Math.max(0, Math.min(1, (d / aaWidth) + 0.5));
    };

    // Apply corner masks using np.minimum like Python
    const cornerRadiusInt = Math.floor(cr);

    // Top-left corner
    for (let y = 0; y < cornerRadiusInt; y++) {
      for (let x = 0; x < cornerRadiusInt; x++) {
        const alpha = getCornerAlpha(x, y, cornerRadiusInt - 1, cornerRadiusInt - 1, cornerRadiusInt - 1);
        const currentAlpha = maskAlpha[y * width + x] / 255.0;
        maskAlpha[y * width + x] = Math.round(Math.min(currentAlpha, alpha) * 255);
      }
    }

    // Top-right corner
    for (let y = 0; y < cornerRadiusInt; y++) {
      for (let x = width - cornerRadiusInt; x < width; x++) {
        const alpha = getCornerAlpha(x, y, width - cornerRadiusInt, cornerRadiusInt - 1, cornerRadiusInt - 1);
        const currentAlpha = maskAlpha[y * width + x] / 255.0;
        maskAlpha[y * width + x] = Math.round(Math.min(currentAlpha, alpha) * 255);
      }
    }

    // Bottom-left corner
    for (let y = height - cornerRadiusInt; y < height; y++) {
      for (let x = 0; x < cornerRadiusInt; x++) {
        const alpha = getCornerAlpha(x, y, cornerRadiusInt - 1, height - cornerRadiusInt, cornerRadiusInt - 1);
        const currentAlpha = maskAlpha[y * width + x] / 255.0;
        maskAlpha[y * width + x] = Math.round(Math.min(currentAlpha, alpha) * 255);
      }
    }

    // Bottom-right corner
    for (let y = height - cornerRadiusInt; y < height; y++) {
      for (let x = width - cornerRadiusInt; x < width; x++) {
        const alpha = getCornerAlpha(x, y, width - cornerRadiusInt, height - cornerRadiusInt, cornerRadiusInt - 1);
        const currentAlpha = maskAlpha[y * width + x] / 255.0;
        maskAlpha[y * width + x] = Math.round(Math.min(currentAlpha, alpha) * 255);
      }
    }

    // Apply mask to content: content[:, :, 3] = mask
    const result = Buffer.from(baseData);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        result[idx + 3] = maskAlpha[y * width + x];
      }
    }

    return await sharp(result, { raw: { width, height, channels: 4 } }).png().toBuffer();
  }
}

/**
 * Add 9-patch borders to content image
 */
async function add9PatchBorders(
  contentBuffer: Buffer,
  stretchMode: 'full' | 'center' | 'edges',
  padding: number,
  fixedSize?: number
): Promise<Buffer> {
  const contentImage = sharp(contentBuffer);
  const metadata = await contentImage.metadata();
  const width = metadata.width!;
  const height = metadata.height!;

  // Create full image with borders (width + 2, height + 2)
  const fullWidth = width + 2;
  const fullHeight = height + 2;

  // Start with transparent image
  let fullImage = sharp({
    create: {
      width: fullWidth,
      height: fullHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  });

  // Composite content in the center (offset by 1px)
  fullImage = fullImage.composite([
    {
      input: contentBuffer,
      left: 1,
      top: 1
    }
  ]);

  // Get raw buffer to manipulate borders
  const fullData = await fullImage.raw().toBuffer();

  // Draw black borders based on stretch mode
  const black = Buffer.from([0, 0, 0, 255]);

  if (stretchMode === 'full') {
    // Left border: full height
    for (let y = 1; y <= height; y++) {
      const idx = (y * fullWidth + 0) * 4;
      black.copy(fullData, idx);
    }
    // Top border: full width
    for (let x = 1; x <= width; x++) {
      const idx = (0 * fullWidth + x) * 4;
      black.copy(fullData, idx);
    }
  } else if (stretchMode === 'center') {
    // Fixed corners, stretch center
    const cornerSize = fixedSize !== undefined
      ? Math.max(0, Math.min(fixedSize, Math.min(width, height) / 2 - 1))
      : Math.max(0, Math.min(10, Math.min(width, height) / 4));

    // Left border: center only
    for (let y = 1 + cornerSize; y <= height - cornerSize; y++) {
      const idx = (y * fullWidth + 0) * 4;
      black.copy(fullData, idx);
    }
    // Top border: center only
    for (let x = 1 + cornerSize; x <= width - cornerSize; x++) {
      const idx = (0 * fullWidth + x) * 4;
      black.copy(fullData, idx);
    }
  } else {
    // edges: stretch edges, fixed center
    const edgeSize = fixedSize !== undefined
      ? Math.max(0, Math.min(fixedSize, Math.min(width, height) / 2 - 1))
      : Math.max(0, Math.min(10, Math.min(width, height) / 4));

    // Left border: top and bottom edges
    for (let y = 1; y < 1 + edgeSize; y++) {
      const idx = (y * fullWidth + 0) * 4;
      black.copy(fullData, idx);
    }
    for (let y = height + 1 - edgeSize; y <= height; y++) {
      const idx = (y * fullWidth + 0) * 4;
      black.copy(fullData, idx);
    }
    // Top border: left and right edges
    for (let x = 1; x < 1 + edgeSize; x++) {
      const idx = (0 * fullWidth + x) * 4;
      black.copy(fullData, idx);
    }
    for (let x = width + 1 - edgeSize; x <= width; x++) {
      const idx = (0 * fullWidth + x) * 4;
      black.copy(fullData, idx);
    }
  }

  // Add padding markers (right and bottom borders)
  if (padding > 0) {
    // Right border: padding area
    for (let y = padding + 1; y <= height - padding; y++) {
      const idx = (y * fullWidth + (fullWidth - 1)) * 4;
      black.copy(fullData, idx);
    }
    // Bottom border: padding area
    for (let x = padding + 1; x <= width - padding; x++) {
      const idx = ((fullHeight - 1) * fullWidth + x) * 4;
      black.copy(fullData, idx);
    }
  }

  return await sharp(fullData, { raw: { width: fullWidth, height: fullHeight, channels: 4 } }).png().toBuffer();
}

/**
 * Main function to generate 9-patch image
 */
export async function generate9Patch(args: Generate9PatchOptions): Promise<void> {
  const projectRoot = process.cwd();

  // Determine output directory and file
  const outputDir = args['output-dir']
    ? path.resolve(projectRoot, args['output-dir'])
    : path.join(projectRoot, 'assets', 'images', '9patch');

  fs.mkdirSync(outputDir, { recursive: true });

  const outputFile = path.resolve(outputDir, args.output);

  // Validate output filename
  if (!args.output.endsWith('.9.png')) {
    throw new Error('Output filename must end with .9.png (e.g., button.9.png)');
  }

  let contentBuffer: Buffer;
  let width: number;
  let height: number;

  // Handle input image or generate content
  if (args['input-image']) {
    const inputPath = path.resolve(projectRoot, args['input-image']);
    if (!fs.existsSync(inputPath)) {
      throw new Error(`Input image not found: ${inputPath}`);
    }

    const inputImage = sharp(inputPath);
    const metadata = await inputImage.metadata();
    width = metadata.width!;
    height = metadata.height!;

    // Ensure RGBA
    contentBuffer = await inputImage.ensureAlpha().png().toBuffer();
  } else {
    width = args.width ?? 100;
    height = args.height ?? 50;

    // Handle force-square for circles
    if (args.shape === 'circle' && args['force-square']) {
      width = height = Math.min(width, height);
    }

    const shape = args.shape ?? 'rounded_rect';
    const cornerRadius = args['corner-radius'] ?? 10;
    const gradientType = args['gradient-type'] ?? 'linear_vertical';
    const colorStart = args['color-start'] ?? '#FF0000';
    const colorEnd = args['color-end'] ?? '#0000FF';

    contentBuffer = await createContentArray(
      width,
      height,
      shape,
      cornerRadius,
      gradientType,
      colorStart,
      colorEnd
    );
  }

  // Determine fixed_size and stretch_mode
  let fixedSize = args['fixed-size'];
  let stretchMode = args['stretch-mode'] ?? 'center';

  if (!args['input-image']) {
    const shape = args.shape ?? 'rounded_rect';
    if ((shape === 'rounded_rect' || shape === 'pill') && fixedSize === undefined && (stretchMode === 'center' || stretchMode === 'edges')) {
      let cr = args['corner-radius'] ?? 10;
      if (shape === 'pill') {
        cr = Math.min(width, height) / 2;
      }
      fixedSize = Math.min(cr, Math.min(width, height) / 2 - 1);
    }
    if (shape === 'circle' && stretchMode !== 'full' && fixedSize === undefined) {
      stretchMode = 'full';
    }
  }

  const padding = args.padding ?? 5;

  // Add borders
  const finalBuffer = await add9PatchBorders(contentBuffer, stretchMode, padding, fixedSize);

  // Save to file
  await fs.promises.writeFile(outputFile, finalBuffer);

  console.info(`✅ 9-patch image generated: ${outputFile}`);
}
