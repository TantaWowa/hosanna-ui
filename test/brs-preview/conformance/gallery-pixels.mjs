import assert from 'node:assert/strict';
import sharp from 'sharp';
import { tolerances } from './gallery.mjs';

// Foreground crops in scene pixels, independent of a simulator's output.
// A crop never licenses ignoring the remainder of the viewport.
const poster = [384, 216, 512, 288];
const boxes = [
  [190, 195, 180, 60],
  [250, 225, 360, 120],
  [370, 285, 720, 240],
];
const list = [420, 198, 440, 288];
const prompt = [340, 180, 600, 360];
const keyboard = [160, 124, 960, 472];
const panel = [96, 138, 544, 500];
// prettier-ignore
const crops={
  AdvancedRowList:[[90,135,360,150],[516,90,760,630]],
  AnimationColorExample:[poster],AnimationFloatExample:[poster],
  AnimationParallelExample:boxes,AnimationSequentialExample:boxes,AnimationV2DExample:boxes,
  BusySpinnerExample:[[544,264,224,224]],
  ButtonExample:[[504,324,272,72]],ButtonGroupExample:[[504,280,272,160]],
  CheckListExample:[list],ContentNodeExample:[prompt,[525,352,230,70]],
  DialogExample:[[280,246,720,228]],EventObserverExample:[[100,320,1080,80]],
  ExtendingCustomComponents:[[860,440,200,200]],
  FloatingFocusWrap:[[40,32,550,55],[0,128,1280,424]],
  GridPanelExample:[[125,136,1070,584]],InfoPaneExample:[[194,192,812,490]],
  KeyEventsExample:[[503,337,274,46]],
  KeyboardDialogExample:[keyboard],KeyboardExample:[keyboard],
  LabelExample:[[384,338,512,44]],
  LabelListExample:[list],LabelListFocusFontExample:[list],LabelListFocusStyleExample:[list],
  LayoutGroupColorsExample:[[44,110,1192,400],[444,548,391,50]],ListPanelExample:[panel],
  MarkupGridExample:[[136,136,1080,584]],MarkupListExample:[[296,112,640,608]],
  MaskGroup:[[60,30,300,200]],MaskGroupExample:[poster],MiniKeyboardExample:[[430,105,420,510]],
  MultiStyleLabelExample:[[192,170,1150,115],[192,285,1150,146]],
  OverhangExample:[[55,20,786,70],[945,20,174,70]],
  OverhangPanelSetSceneExample:[[55,20,786,70],[100,128,1100,592]],
  PCRectanglesInheritExample:boxes,PCRenderablesExample:[poster,[384,455,512,48]],
  PanelExample:[panel,[107,152,260,56]],PanelSetExample:[[100,128,1100,592]],
  PinDialogExample:[prompt],PinPadExample:[[480,166,320,400]],
  PosterAnimation:[[900,600,220,100]],PosterExample:[poster],
  PosterGridExample:[[125,136,1070,584]],ProgressDialogExample:[[280,230,720,260]],
  RadioButtonListExample:[list],RectangleAnimation:[[0,620,1280,60]],RectangleExample:[poster],
  RectangleRotatedExample:[[496,104,288,512]],
  RowListExample:[[120,138,1160,60],[120,198,1160,522]],
  ScrollableTextExample:[[176,120,928,382],[176,502,928,96]],ScrollingLabelExample:[[490,328,300,64]],
  SimpleAnimatedSprite:[[450,225,300,300]],SimpleBusySpinner:[[544,264,224,224],[440,33,400,70]],
  SimpleMarkupList:[[72,108,410,612],[506,110,774,250],[506,360,774,288]],
  SimpleRowList:[[40,46,730,370]],SimpleTask:[[510,322,220,76]],
  TaskExample:[prompt,[466,354,348,64]],TextEditBoxExample:[[250,330,780,60]],
  TimerExample:[[475,328,330,64]],TwoRowFixedFocus:[[95,60,380,60],[0,135,1280,200],[0,307,1280,413]],
  ZORectanglesExample:boxes,boundingRecttest:[[284,104,664,558],[73,667,730,53]],
  variableWidthRowList:[[30,98,1890,320],[30,418,1890,662]],
  zoomRowListDefaultLayoutTest:[[90,0,1590,80],[193,160,571,321],[193,510,1727,570]],
};

export async function decodeStill(image, width, height) {
  const { data, info } = await sharp(image)
    .flatten({ background: '#000' })
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.ok(
    info.width === width && info.height === height && data.length === width * height * 3,
    'Unexpected decoded size'
  );
  return data;
}

const differs = (a, b, i) =>
  Math.abs(a[i] - b[i]) > tolerances.maxChannelDelta ||
  Math.abs(a[i + 1] - b[i + 1]) > tolerances.maxChannelDelta ||
  Math.abs(a[i + 2] - b[i + 2]) > tolerances.maxChannelDelta;

export function pixelDelta(a, b, width, rect) {
  const [left, top, w, h] = rect;
  assert.ok(
    a.length === b.length &&
      left >= 0 &&
      top >= 0 &&
      w > 0 &&
      h > 0 &&
      left + w <= width &&
      (top + h) * width * 3 <= a.length
  );
  let changed = 0;
  for (let y = top; y < top + h; y++) {
    const end = (width * y + left + w) * 3;
    for (let i = (width * y + left) * 3; i < end; i += 3) if (differs(a, b, i)) changed++;
  }
  const total = w * h;
  return { rect, changed, total, over: changed > total * tolerances.maxChangedFractionPerRegion };
}

export function inkBounds(data, width, rect, color) {
  const [left, top, w, h] = rect;
  let minX = width,
    minY = top + h,
    maxX = -1,
    maxY = -1,
    count = 0;
  for (let y = top; y < top + h; y++) {
    for (let x = left, i = 3 * (y * width + left); x < left + w; x++, i += 3) {
      if (!color(data[i], data[i + 1], data[i + 2])) continue;
      count++;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  return count ? { bounds: [minX, minY, maxX + 1, maxY + 1], count } : { count };
}

const red = (r, g, b) => r > 160 && g < 85 && b < 85;
const blue = (r, g, b) => b > 160 && g < 85 && r < 85;
const white = (r, g, b) => Math.min(r, g, b) > 180;
const yellow = (r, g, b) => r > 180 && g > 170 && b < 90;

export function compareStill(row, width, height, device, simulator, previous) {
  const screen = [0, 0, width, height];
  const whole = pixelDelta(device, simulator, width, screen);
  const areas = crops[row.id];
  const regions = areas.map(rect => pixelDelta(device, simulator, width, rect));
  const shape = row.id === 'ExtendingCustomComponents' ? red : row.id === 'RectangleExample' ? blue : undefined;
  const ink = shape ?? (row.id === 'LabelListFocusFontExample' ? yellow : white);
  // An ink envelope is diagnostic. A glyph baseline is not the bottom of a
  // bounding box, and a white focus strip is not proof of a selection event.
  const bounds = [device, simulator].map(data => inkBounds(data, width, shape ? screen : areas[0], ink));
  const edges = bounds[0].bounds?.map((n, i) => (bounds[1].bounds ? bounds[1].bounds[i] - n : undefined));
  const changes = previous
    ? [device, simulator].map((data, i) => pixelDelta(previous[i], data, width, screen).changed)
    : undefined;
  return { whole, regions, ink: shape ? 'shape' : ink === yellow ? 'yellow' : 'white', bounds, edges, changes };
}
