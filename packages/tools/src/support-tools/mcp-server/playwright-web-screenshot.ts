/**
 * Web-only: capture a PNG via Playwright (Chromium).
 * - CDP attach: same browser tab the user drives with remote debug (Edge/Chrome --remote-debugging-port).
 * - Headless URL: cold navigation — not the live remote-debug session.
 */
import { chromium, type Browser, type Page } from 'playwright';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { buildCdpEndpointCandidates, DEFAULT_CDP_ENDPOINTS } from './playwright-cdp-endpoints.js';

export { buildCdpEndpointCandidates };

export interface TakePlaywrightWebScreenshotOptions {
  /** Chrome DevTools Protocol endpoint, e.g. http://127.0.0.1:9223 (Edge) or http://127.0.0.1:9222 (Chrome) */
  cdpUrl?: string;
  /** Prefer a tab whose URL contains this string (e.g. "5170", "localhost") */
  pageUrlIncludes?: string;
  /** Full URL for headless-only capture when not using CDP */
  url?: string;
  fullPage?: boolean;
  outputPath: string;
}

function ensureDir(filePath: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** Try each endpoint in order; used for merged env + default list. */
async function connectOverCdp(candidates: string[]): Promise<Browser> {
  if (candidates.length === 0) {
    candidates = [...DEFAULT_CDP_ENDPOINTS];
  }
  let lastErr: Error | undefined;
  for (const endpoint of candidates) {
    try {
      return await chromium.connectOverCDP(endpoint);
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw new Error(
    `Could not connect to CDP (tried ${candidates.join(', ')}). ` +
      `Start Edge with the VS Code launch "[WEB] Edge + CDP" (port 9223), or Chrome with --remote-debugging-port=9222, ` +
      `or pass take_web_screenshot cdpUrl. Last error: ${lastErr?.message ?? 'unknown'}`
  );
}

/**
 * Capture screenshot. Web content only — do not use for Roku/device.
 */
export async function takePlaywrightWebScreenshot(options: TakePlaywrightWebScreenshotOptions): Promise<void> {
  const fullPage = options.fullPage !== false;
  const out = options.outputPath;
  ensureDir(out);

  const envCdp = process.env.HOSANNA_PLAYWRIGHT_CDP?.trim();
  const headlessUrl = options.url?.trim();

  // Cold headless load only when `url` is set and there is no CDP intent (no tool cdpUrl, no env).
  if (headlessUrl && !options.cdpUrl?.trim() && !envCdp) {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.goto(headlessUrl, { waitUntil: 'networkidle', timeout: 60000 });
      await page.screenshot({ path: out, fullPage, type: 'png' });
    } finally {
      await browser.close();
    }
    return;
  }

  const candidates = buildCdpEndpointCandidates(options.cdpUrl);
  const browser = await connectOverCdp(candidates);
  try {
    const needle = options.pageUrlIncludes?.trim();
    let chosen: Page | undefined;

    for (const context of browser.contexts()) {
      for (const p of context.pages()) {
        const u = p.url();
        if (!needle || u.includes(needle)) {
          chosen = p;
          break;
        }
      }
      if (chosen) break;
    }

    if (!chosen) {
      const ctx = browser.contexts()[0];
      const pages = ctx?.pages() ?? [];
      chosen = pages[0];
    }

    if (!chosen) {
      throw new Error(
        'No page found in the CDP browser. Open http://localhost:5170/ in Edge (Edge + CDP launch) or Chrome with remote debugging, or pass headless `url`.'
      );
    }

    await chosen.screenshot({ path: out, fullPage, type: 'png' });
  } finally {
    await browser.close();
  }
}
