import { chromium, type Page } from 'playwright';
import type { HosannaControlLocator, HosannaTestClient } from '@tantawowa/hosanna-tools/testing';

export async function clickWithPointer(
  hs: HosannaTestClient,
  locator: HosannaControlLocator,
): Promise<void> {
  if (!hs.descriptor.browserCdpEndpoint) {
    throw new Error('Pointer input requires an owned browser test target.');
  }
  const state = await locator.state();
  if (
    typeof state.x !== 'number' ||
    typeof state.y !== 'number' ||
    typeof state.width !== 'number' ||
    typeof state.height !== 'number'
  ) {
    throw new Error(`Control ${JSON.stringify(locator.query)} has no pointer-testable bounds.`);
  }
  const { x, y, width, height } = state;

  await withBrowserPage(hs, async page => {
    const point = await toBrowserViewportPoint(page, { x: x + width / 2, y: y + height / 2 });
    await page.mouse.click(point.x, point.y);
  });
}

export async function dragWithPointer(
  hs: HosannaTestClient,
  locator: HosannaControlLocator,
  fromFraction = 0.2,
  toFraction = 0.75,
): Promise<void> {
  const points = await dragPoints(locator, fromFraction, toFraction);
  await withBrowserPage(hs, async page => {
    const start = await toBrowserViewportPoint(page, points.start);
    const end = await toBrowserViewportPoint(page, points.end);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 4 });
    await page.mouse.up();
  });
}

export async function dragBetweenControlsWithPointer(
  hs: HosannaTestClient,
  source: HosannaControlLocator,
  target: HosannaControlLocator,
): Promise<void> {
  const points = await dragBetweenControlPoints(source, target);
  await withBrowserPage(hs, async page => {
    const start = await toBrowserViewportPoint(page, points.start);
    const end = await toBrowserViewportPoint(page, points.end);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 6 });
    await page.mouse.up();
  });
}

export async function tapWithTouch(
  hs: HosannaTestClient,
  locator: HosannaControlLocator,
): Promise<void> {
  await waitForTouchInputReady(hs);
  const state = await locator.state();
  if (
    typeof state.x !== 'number' ||
    typeof state.y !== 'number' ||
    typeof state.width !== 'number' ||
    typeof state.height !== 'number'
  ) {
    throw new Error(`Control ${JSON.stringify(locator.query)} has no touch-testable bounds.`);
  }
  const { x, y, width, height } = state;
  await dispatchTouchTap(hs, { x: x + width / 2, y: y + height / 2 });
}

export async function tapAtWithTouch(
  hs: HosannaTestClient,
  point: { x: number; y: number },
): Promise<void> {
  await waitForTouchInputReady(hs);
  await dispatchTouchTap(hs, point);
}

async function dispatchTouchTap(
  hs: HosannaTestClient,
  point: { x: number; y: number },
): Promise<void> {
  await withBrowserPage(hs, async page => {
    const viewportPoint = await toBrowserViewportPoint(page, point);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{
          ...viewportPoint,
          id: 1,
          radiusX: 8,
          radiusY: 8,
          force: 0.5,
        }],
      });
      await page.waitForTimeout(16);
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    } finally {
      await session.detach();
    }
  });
}

export async function dragWithTouch(
  hs: HosannaTestClient,
  locator: HosannaControlLocator,
  fromFraction = 0.2,
  toFraction = 0.75,
): Promise<void> {
  await waitForTouchInputReady(hs);
  const points = await dragPoints(locator, fromFraction, toFraction);
  await withBrowserPage(hs, async page => {
    const start = await toBrowserViewportPoint(page, points.start);
    const end = await toBrowserViewportPoint(page, points.end);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...start, id: 1, radiusX: 8, radiusY: 8, force: 0.5 }],
      });
      for (let step = 1; step <= 8; step++) {
        await page.waitForTimeout(16);
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{
            id: 1,
            x: start.x + (end.x - start.x) * step / 8,
            y: start.y + (end.y - start.y) * step / 8,
            radiusX: 8,
            radiusY: 8,
            force: 0.5,
          }],
        });
      }
      await page.waitForTimeout(16);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
  });
}

export async function dragBetweenControlsWithTouch(
  hs: HosannaTestClient,
  source: HosannaControlLocator,
  target: HosannaControlLocator,
): Promise<void> {
  await waitForTouchInputReady(hs);
  const points = await dragBetweenControlPoints(source, target);
  await withBrowserPage(hs, async page => {
    const start = await toBrowserViewportPoint(page, points.start);
    const end = await toBrowserViewportPoint(page, points.end);
    const session = await page.context().newCDPSession(page);
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...start, id: 1, radiusX: 8, radiusY: 8, force: 0.5 }],
      });
      for (let step = 1; step <= 8; step++) {
        await page.waitForTimeout(16);
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{
            id: 1,
            x: start.x + (end.x - start.x) * step / 8,
            y: start.y + (end.y - start.y) * step / 8,
            radiusX: 8,
            radiusY: 8,
            force: 0.5,
          }],
        });
      }
      await page.waitForTimeout(16);
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
    } finally {
      await session.detach();
    }
  });
}

async function waitForTouchInputReady(hs: HosannaTestClient): Promise<void> {
  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'browser touch input target to settle',
  });
}

async function dragPoints(
  locator: HosannaControlLocator,
  fromFraction: number,
  toFraction: number,
): Promise<{ start: { x: number; y: number }; end: { x: number; y: number } }> {
  const state = await locator.state();
  if (
    typeof state.x !== 'number' ||
    typeof state.y !== 'number' ||
    typeof state.width !== 'number' ||
    typeof state.height !== 'number'
  ) {
    throw new Error(`Control ${JSON.stringify(locator.query)} has no drag-testable bounds.`);
  }
  const y = state.y + state.height / 2;
  return {
    start: { x: state.x + state.width * fromFraction, y },
    end: { x: state.x + state.width * toFraction, y },
  };
}

async function dragBetweenControlPoints(
  source: HosannaControlLocator,
  target: HosannaControlLocator,
): Promise<{ start: { x: number; y: number }; end: { x: number; y: number } }> {
  const sourceState = await source.state();
  const targetState = await target.state();
  const sourceBounds = controlBounds(source, sourceState);
  const targetBounds = controlBounds(target, targetState);
  return {
    start: {
      x: sourceBounds.x + sourceBounds.width / 2,
      y: sourceBounds.y + sourceBounds.height / 2,
    },
    end: {
      x: targetBounds.x + targetBounds.width / 2,
      y: targetBounds.y + targetBounds.height / 2,
    },
  };
}

function controlBounds(
  locator: HosannaControlLocator,
  state: Awaited<ReturnType<HosannaControlLocator['state']>>,
): { x: number; y: number; width: number; height: number } {
  if (
    typeof state.x !== 'number' ||
    typeof state.y !== 'number' ||
    typeof state.width !== 'number' ||
    typeof state.height !== 'number'
  ) {
    throw new Error(`Control ${JSON.stringify(locator.query)} has no drag-testable bounds.`);
  }
  return {
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
  };
}

async function toBrowserViewportPoint(page: Page, point: { x: number; y: number }): Promise<{ x: number; y: number }> {
  return page.locator('#mainScene').evaluate((scene, designPoint) => {
    const rect = scene.getBoundingClientRect();
    const getGlobalAa = (
      globalThis as unknown as {
        GetGlobalAA?: () => Record<string, unknown>;
      }
    ).GetGlobalAA;
    const globalAa = getGlobalAa?.();
    const rawDpiScale = globalAa?.__hs_dpi_scale;
    const dpiScale = typeof rawDpiScale === 'number' && rawDpiScale > 0
      ? rawDpiScale
      : 1;
    const sceneElement = scene as HTMLElement;
    const rendererDesignWidth = sceneElement.offsetWidth / dpiScale;
    const rendererDesignHeight = sceneElement.offsetHeight / dpiScale;
    if (
      rendererDesignWidth <= 0 ||
      rendererDesignHeight <= 0 ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      throw new Error('Cannot map design coordinates through #mainScene bounds.');
    }
    return {
      x: rect.left + (designPoint.x / rendererDesignWidth) * rect.width,
      y: rect.top + (designPoint.y / rendererDesignHeight) * rect.height,
    };
  }, point);
}

export async function hideBrowserElementById(
  hs: HosannaTestClient,
  elementId: string,
): Promise<void> {
  await withBrowserPage(hs, async page => {
    await page.evaluate((id) => {
      const removeElement = (): void => globalThis.document.getElementById(id)?.remove();
      removeElement();
      new globalThis.MutationObserver(removeElement).observe(globalThis.document.documentElement, {
        childList: true,
        subtree: true,
      });
    }, elementId);
  });
}

export async function withBrowserPage<T>(
  hs: HosannaTestClient,
  action: (page: Page) => Promise<T>,
): Promise<T> {
  if (!hs.descriptor.browserCdpEndpoint) {
    throw new Error('Browser input requires an owned browser test target.');
  }
  const browser = await chromium.connectOverCDP(hs.descriptor.browserCdpEndpoint);
  try {
    const page = findTestPage(browser.contexts().flatMap(context => context.pages()), hs.descriptor.url);
    return await action(page);
  } finally {
    await browser.close();
  }
}

function findTestPage(pages: Page[], expectedUrl?: string): Page {
  const expectedOrigin = expectedUrl ? new URL(expectedUrl).origin : undefined;
  const page = pages.find(candidate => !expectedOrigin || candidate.url().startsWith(expectedOrigin));
  if (!page) {
    throw new Error('The owned Hosanna test page is not available.');
  }
  return page;
}
