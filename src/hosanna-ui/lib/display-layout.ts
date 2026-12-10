import type { IHosannaDevice, IHosannaScreenInfo } from '@hs-src/hosanna-bridge-core/api';
import type { HosannaDisplayRect } from '@hs-src/hosanna-bridge-core/display-api';

/** Scene dimensions and scene-coordinate insets/reservations, independent of the host viewport. */
export interface HosannaDisplayLayoutMetrics {
  designWidth: number;
  designHeight: number;
  safeAreaInsets: IHosannaScreenInfo['safeAreaInsets'];
  interactionInsets?: IHosannaScreenInfo['interactionInsets'];
  displayEnvironment?: IHosannaScreenInfo['displayEnvironment'];
}

export function getDisplayLayoutMetrics(
  device: Pick<IHosannaDevice, 'resolutionInfo' | 'screenInfo'>,
): HosannaDisplayLayoutMetrics {
  return {
    designWidth: device.resolutionInfo.width,
    designHeight: device.resolutionInfo.height,
    safeAreaInsets: device.screenInfo.safeAreaInsets,
    interactionInsets: device.screenInfo.interactionInsets,
    displayEnvironment: device.screenInfo.displayEnvironment,
  };
}

export interface HosannaDisplayArrangementOptions {
  /** Scene coordinates. Omit to use the full scene. */
  bounds?: HosannaDisplayRect;
  /** Auto uses the size class; explicit axes apply when the panes fit. Divisions take precedence. */
  axis?: 'auto' | 'horizontal' | 'vertical';
  /** Which content survives when two panes do not fit. Stack keeps both. */
  compact?: 'stack' | 'primary' | 'secondary';
  minimumPaneWidth?: number;
  minimumPaneHeight?: number;
  gap?: number;
  padding?: number;
  primaryFraction?: number;
}

export interface HosannaDisplayArrangement {
  primary?: HosannaDisplayRect;
  secondary?: HosannaDisplayRect;
  axis: 'horizontal' | 'vertical' | 'single';
  reason: 'division' | 'space' | 'compact';
}

/**
 * Arranges two app-owned content panes. No device names, pose switches, or
 * physical orientation assumptions. Callers retain their views and semantic
 * state while these rectangles change. All returned coordinates are scene based.
 */
export function resolveDisplayArrangement(
  screen: HosannaDisplayLayoutMetrics,
  options: HosannaDisplayArrangementOptions = {},
): HosannaDisplayArrangement {
  const bounds = getDisplayContentBounds(screen, options.bounds, options.padding ?? 0);
  const gap = Math.max(0, options.gap ?? 16);
  const minWidth = Math.max(1, options.minimumPaneWidth ?? 280);
  const minHeight = Math.max(1, options.minimumPaneHeight ?? 160);
  const fraction = Math.max(0.1, Math.min(0.9, options.primaryFraction ?? 0.5));

  // A physical division takes precedence over an app's preferred split axis.
  for (const region of screen.displayEnvironment?.reservedRegions ?? []) {
    if (!region.active || region.kind !== 'division') continue;
    const cut = intersectDisplayRects(bounds, region.frame);
    if (cut.width <= 0 || cut.height <= 0) continue;
    if (cut.height >= bounds.height && cut.x > bounds.x && cut.x + cut.width < bounds.x + bounds.width) {
      const primary = { ...bounds, width: cut.x - bounds.x - gap / 2 };
      const secondary = { ...bounds, x: cut.x + cut.width + gap / 2, width: bounds.x + bounds.width - cut.x - cut.width - gap / 2 };
      return fitDividedPanes(primary, secondary, 'horizontal', options.compact, minWidth, minHeight);
    }
    if (cut.width >= bounds.width && cut.y > bounds.y && cut.y + cut.height < bounds.y + bounds.height) {
      const primary = { ...bounds, height: cut.y - bounds.y - gap / 2 };
      const secondary = { ...bounds, y: cut.y + cut.height + gap / 2, height: bounds.y + bounds.height - cut.y - cut.height - gap / 2 };
      return fitDividedPanes(primary, secondary, 'vertical', options.compact, minWidth, minHeight);
    }
  }

  const axis = options.axis ?? 'auto';
  const horizontalRegular = screen.displayEnvironment?.horizontalSizeClass !== 'compact';
  if ((axis === 'horizontal' || (axis === 'auto' && horizontalRegular)) && bounds.width >= minWidth * 2 + gap) {
    const width = Math.max(minWidth, Math.min(bounds.width - gap - minWidth, (bounds.width - gap) * fraction));
    return {
      primary: { ...bounds, width },
      secondary: { ...bounds, x: bounds.x + width + gap, width: bounds.width - width - gap },
      axis: 'horizontal', reason: 'space',
    };
  }
  if ((axis === 'vertical' || options.compact === 'stack') && bounds.height >= minHeight * 2 + gap) {
    const height = Math.max(minHeight, Math.min(bounds.height - gap - minHeight, (bounds.height - gap) * fraction));
    return {
      primary: { ...bounds, height },
      secondary: { ...bounds, y: bounds.y + height + gap, height: bounds.height - height - gap },
      axis: 'vertical', reason: axis === 'vertical' ? 'space' : 'compact',
    };
  }
  return options.compact === 'secondary'
    ? { secondary: bounds, axis: 'single', reason: 'compact' }
    : { primary: bounds, axis: 'single', reason: 'compact' };
}

function fitDividedPanes(
  first: HosannaDisplayRect,
  second: HosannaDisplayRect,
  axis: 'horizontal' | 'vertical',
  compact: HosannaDisplayArrangementOptions['compact'],
  minimumWidth: number,
  minimumHeight: number,
): HosannaDisplayArrangement {
  if (first.width >= minimumWidth && first.height >= minimumHeight && second.width >= minimumWidth && second.height >= minimumHeight) {
    return { primary: first, secondary: second, axis, reason: 'division' };
  }
  const larger = first.width * first.height >= second.width * second.height ? first : second;
  const frame = { ...larger, width: Math.max(0, larger.width), height: Math.max(0, larger.height) };
  return compact === 'secondary'
    ? { secondary: frame, axis: 'single', reason: 'division' }
    : { primary: frame, axis: 'single', reason: 'division' };
}

/** Intersection with safe/interaction bounds prevents double-insetting nested content. */
export function getDisplayContentBounds(
  screen: HosannaDisplayLayoutMetrics,
  bounds?: HosannaDisplayRect,
  padding = 0,
): HosannaDisplayRect {
  const inset = screen.interactionInsets ?? screen.safeAreaInsets;
  const safe = {
    x: inset.left, y: inset.top,
    width: Math.max(0, screen.designWidth - inset.left - inset.right),
    height: Math.max(0, screen.designHeight - inset.top - inset.bottom),
  };
  const clipped = bounds ? intersectDisplayRects(safe, bounds) : safe;
  const horizontal = Math.min(Math.max(0, padding), clipped.width / 2);
  const vertical = Math.min(Math.max(0, padding), clipped.height / 2);
  return {
    x: clipped.x + horizontal, y: clipped.y + vertical,
    width: clipped.width - horizontal * 2, height: clipped.height - vertical * 2,
  };
}

/**
 * Places an app-owned overlay in unobstructed space, shrinking only if no region
 * fits. Returns undefined when nothing remains. Preferred side is app policy.
 */
export function placeDisplayOverlay(
  screen: HosannaDisplayLayoutMetrics,
  width: number,
  height: number,
  options: { bounds?: HosannaDisplayRect; preferred?: 'leading' | 'trailing'; padding?: number } = {},
): HosannaDisplayRect | undefined {
  let candidates = [getDisplayContentBounds(screen, options.bounds, options.padding ?? 12)];
  for (const region of screen.displayEnvironment?.reservedRegions ?? []) {
    if (!region.active) continue;
    const remaining: HosannaDisplayRect[] = [];
    for (const candidate of candidates) remaining.push(...subtractDisplayRect(candidate, region.frame));
    candidates = remaining;
  }
  const targetWidth = Math.max(0, width);
  const targetHeight = Math.max(0, height);
  let chosen: HosannaDisplayRect | undefined;
  let bestArea = -1;
  for (const candidate of candidates) {
    if (candidate.width <= 0 || candidate.height <= 0) continue;
    const area = Math.min(candidate.width, targetWidth) * Math.min(candidate.height, targetHeight);
    const candidateX = candidate.x + (candidate.width - Math.min(candidate.width, targetWidth)) / 2;
    const chosenX = chosen ? chosen.x + (chosen.width - Math.min(chosen.width, targetWidth)) / 2 : 0;
    const preferred = chosen && (options.preferred === 'trailing'
      ? candidateX > chosenX
      : candidateX < chosenX);
    if (area > bestArea || (area === bestArea && preferred)) {
      chosen = candidate;
      bestArea = area;
    }
  }
  if (!chosen) return undefined;
  const resultWidth = Math.min(chosen.width, targetWidth);
  const resultHeight = Math.min(chosen.height, targetHeight);
  return {
    x: chosen.x + (chosen.width - resultWidth) / 2,
    y: chosen.y + (chosen.height - resultHeight) / 2,
    width: resultWidth, height: resultHeight,
  };
}

export function intersectDisplayRects(first: HosannaDisplayRect, second: HosannaDisplayRect): HosannaDisplayRect {
  const x = Math.max(first.x, second.x);
  const y = Math.max(first.y, second.y);
  return {
    x, y,
    width: Math.max(0, Math.min(first.x + first.width, second.x + second.width) - x),
    height: Math.max(0, Math.min(first.y + first.height, second.y + second.height) - y),
  };
}

function subtractDisplayRect(bounds: HosannaDisplayRect, obstruction: HosannaDisplayRect): HosannaDisplayRect[] {
  const cut = intersectDisplayRects(bounds, obstruction);
  if (cut.width <= 0 || cut.height <= 0) return [bounds];
  return [
    { ...bounds, width: cut.x - bounds.x },
    { ...bounds, x: cut.x + cut.width, width: bounds.x + bounds.width - cut.x - cut.width },
    { ...bounds, height: cut.y - bounds.y },
    { ...bounds, y: cut.y + cut.height, height: bounds.y + bounds.height - cut.y - cut.height },
  ].filter(rect => rect.width > 0 && rect.height > 0);
}
