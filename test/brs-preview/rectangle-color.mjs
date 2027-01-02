import sharp from 'sharp';

// Sample inside the painted rectangle, below any title. The HD path
// paints its color separately from the element that owns the bounds.
export async function rectangleColor(locator) {
  const { x, y, width, height } = await locator.boundingBox();
  const clip = { x: Math.floor(x + width / 2), y: Math.floor(y + height - 5), width: 1, height: 1 };
  const pixel = await sharp(await locator.page().screenshot({ clip }))
    .removeAlpha()
    .raw()
    .toBuffer();
  return 'rgb(' + pixel.join(', ') + ')';
}
