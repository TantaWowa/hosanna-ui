/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AnimatedImageControl,
  AnimatedImageState,
  SGImageLoadDisplayMode,
} from '../../common/sg-api';
import { WebSGAnimatedImage } from './WebSGAnimatedImage';
import { WebSGGroup } from './WebSGGroup';

interface MockLottieAnimation {
  animation: any;
  callbacks: Record<string, Array<() => void>>;
  player: any;
}

function createMockLottieAnimation(): MockLottieAnimation {
  const callbacks: Record<string, Array<() => void>> = {};
  const animation = {
    isLoaded: false,
    currentFrame: 0,
    totalFrames: 60,
    play: vi.fn(),
    pause: vi.fn(),
    stop: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn(),
    setLoop: vi.fn(),
    goToAndPlay: vi.fn(),
    addEventListener: vi.fn((name: string, callback: () => void) => {
      callbacks[name] ??= [];
      callbacks[name].push(callback);
      return () => undefined;
    }),
  };
  const player = {
    loadAnimation: vi.fn(() => animation),
  };
  return { animation, callbacks, player };
}

function okJsonResponse(document: Record<string, unknown>): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue(document),
  } as unknown as Response;
}

function okBinaryResponse(bytes = new ArrayBuffer(1)): Response {
  return {
    ok: true,
    status: 200,
    arrayBuffer: vi.fn().mockResolvedValue(bytes),
  } as unknown as Response;
}

describe('WebSGAnimatedImage', () => {
  let node: WebSGAnimatedImage;

  beforeEach(() => {
    node = new WebSGAnimatedImage();
    node.mount();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('matches the device-confirmed field defaults', () => {
    expect(node.uri).toBe('');
    expect(node.mimeType).toBe('');
    expect(node.control).toBe(AnimatedImageControl.None);
    expect(node.state).toBe(AnimatedImageState.None);
    expect(node.error).toBe('');
    expect(node.width).toBe(0);
    expect(node.height).toBe(0);
    expect(node.loadWidth).toBe(0);
    expect(node.loadHeight).toBe(0);
    expect(node.loadDisplayMode).toBe('noscale');
    expect(node.mediaWidth).toBe(0);
    expect(node.mediaHeight).toBe(0);
    expect(node.loadingBitmapOpacity).toBe(1);
    expect(node.failedBitmapOpacity).toBe(1);
  });

  it('keeps load dimensions as decoder hints rather than layout fallbacks', () => {
    node.loadWidth = 320;
    node.loadHeight = 180;

    expect(node.div?.style.width).toBe('0px');
    expect(node.div?.style.height).toBe('0px');
  });

  it('keeps private media behind zero-based public Group children', () => {
    const first = new WebSGGroup();
    const second = new WebSGGroup();

    first.setParent(node, 0);
    second.setParent(node, 0);

    const childrenLayer = node.div?.querySelector(
      '[data-hosanna-animated-image-children]',
    ) as HTMLElement;
    const contentLayer = node.div?.querySelector(
      '[data-hosanna-animated-image-content]',
    ) as HTMLElement;

    expect(childrenLayer).toBeTruthy();
    expect(childrenLayer.parentElement).toBe(node.div);
    expect(contentLayer.nextElementSibling).toBe(childrenLayer);
    expect(Array.from(childrenLayer.children)).toEqual([second.div, first.div]);
  });

  it('crops zoomed media without clipping inherited Group children', () => {
    node.loadDisplayMode = SGImageLoadDisplayMode.ScaleToZoom;

    const contentLayer = node.div?.querySelector(
      '[data-hosanna-animated-image-content]',
    ) as HTMLElement;
    const childrenLayer = node.div?.querySelector(
      '[data-hosanna-animated-image-children]',
    ) as HTMLElement;

    expect(contentLayer.style.overflow).toBe('hidden');
    expect(childrenLayer.style.overflow).toBe('');
    expect(node.div?.style.overflow).toBe('');
  });

  it('loads Lottie, exposes natural dimensions, and applies loop/pause/stop commands', async () => {
    const mock = createMockLottieAnimation();
    vi.spyOn(node as any, 'loadLottiePlayer').mockResolvedValue(mock.player);
    vi.mocked(fetch).mockResolvedValue(okJsonResponse({ w: 200, h: 100, layers: [] }));

    node.update({
      width: 300,
      height: 300,
      loadDisplayMode: SGImageLoadDisplayMode.ScaleToFit,
      control: AnimatedImageControl.Loop,
      mimeType: 'video/lottie+json',
      uri: 'pkg:/images/animation.json',
    });

    expect(node.state).toBe(AnimatedImageState.Downloading);
    await vi.waitFor(() => expect(mock.player.loadAnimation).toHaveBeenCalledOnce());
    expect(node.state).toBe(AnimatedImageState.Downloading);
    mock.callbacks.DOMLoaded[0]();

    expect(node.state).toBe(AnimatedImageState.Ready);
    expect(node.error).toBe('');
    expect(node.mediaWidth).toBe(200);
    expect(node.mediaHeight).toBe(100);
    expect(mock.animation.setLoop).toHaveBeenCalledWith(true);
    expect(mock.animation.play).toHaveBeenCalled();
    const content = node.div?.querySelector('[data-hosanna-animated-image-content]') as HTMLElement;
    expect(content.style.width).toBe('300px');
    expect(content.style.height).toBe('150px');
    expect(content.style.top).toBe('75px');

    node.control = AnimatedImageControl.Pause;
    expect(mock.animation.pause).toHaveBeenCalledOnce();
    node.control = AnimatedImageControl.Stop;
    expect(mock.animation.stop).toHaveBeenCalled();
  });

  it('pauses Lottie while hidden and resumes the declared control when visible', async () => {
    const mock = createMockLottieAnimation();
    vi.spyOn(node as any, 'loadLottiePlayer').mockResolvedValue(mock.player);
    vi.mocked(fetch).mockResolvedValue(okJsonResponse({ w: 64, h: 64, layers: [] }));

    node.update({
      control: AnimatedImageControl.Loop,
      mimeType: 'video/lottie+json',
      uri: 'pkg:/images/visibility.json',
    });
    await vi.waitFor(() => expect(mock.player.loadAnimation).toHaveBeenCalledOnce());
    mock.callbacks.DOMLoaded[0]();
    expect(mock.animation.play).toHaveBeenCalledOnce();

    node.visible = false;
    expect(mock.animation.pause).toHaveBeenCalledOnce();
    expect(node.control).toBe(AnimatedImageControl.Loop);

    node.visible = true;
    expect(mock.animation.setLoop).toHaveBeenCalledTimes(2);
    expect(mock.animation.play).toHaveBeenCalledTimes(2);
    expect(node.control).toBe(AnimatedImageControl.Loop);
  });

  it('stops WebP frame time while hidden and resumes without counting hidden time', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', undefined);
    vi.stubGlobal('cancelAnimationFrame', undefined);
    node.render();

    const renderer = {
      animation: { durationMs: 200 },
      renderAt: vi.fn(),
      reset: vi.fn(),
      dispose: vi.fn(),
    };
    (node as any).webPFrameRenderer = renderer;

    node.control = AnimatedImageControl.Loop;
    vi.advanceTimersByTime(48);
    const callsBeforeHide = renderer.renderAt.mock.calls.length;
    expect(callsBeforeHide).toBeGreaterThan(0);

    node.visible = false;
    vi.advanceTimersByTime(160);
    expect(renderer.renderAt).toHaveBeenCalledTimes(callsBeforeHide);
    expect(node.control).toBe(AnimatedImageControl.Loop);

    node.visible = true;
    vi.advanceTimersByTime(32);
    expect(renderer.renderAt.mock.calls.length).toBeGreaterThan(callsBeforeHide);
    const firstResumedElapsed = renderer.renderAt.mock.calls[callsBeforeHide][0] as number;
    expect(firstResumedElapsed).toBeLessThan(100);
  });

  it('renders configured loading and failure placeholders with observable state/error', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, status: 404 } as Response);
    const observedStates: AnimatedImageState[] = [];
    node.observeField('state', (event: any) => observedStates.push(event.getData()));

    node.update({
      width: 120,
      height: 80,
      loadDisplayMode: SGImageLoadDisplayMode.ScaleToZoom,
      loadingBitmapUri: 'pkg:/images/loading.png',
      loadingBitmapOpacity: 0.4,
      failedBitmapUri: 'pkg:/images/fail.png',
      failedBitmapOpacity: 0.7,
      uri: 'https://example.test/missing.webp',
    });

    const placeholder = node.div?.querySelector('[data-hosanna-animated-image-placeholder]') as HTMLElement;
    expect(node.state).toBe(AnimatedImageState.Downloading);
    expect(placeholder.style.backgroundImage).toContain('/images/loading.png');
    expect(placeholder.style.backgroundSize).toBe('cover');
    expect(placeholder.style.opacity).toBe('0.4');

    await vi.waitFor(() => expect(node.state).toBe(AnimatedImageState.Failed));
    expect(node.error).toContain('status 404');
    expect(placeholder.style.backgroundImage).toContain('/images/fail.png');
    expect(placeholder.style.opacity).toBe('0.7');
    expect(observedStates).toEqual([
      AnimatedImageState.Downloading,
      AnimatedImageState.Failed,
    ]);
  });

  it('aborts superseded work and ignores its stale completion', async () => {
    let resolveFirst!: (response: Response) => void;
    const firstResponse = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });
    vi.mocked(fetch)
      .mockReturnValueOnce(firstResponse)
      .mockRejectedValueOnce(new Error('second request failed'));

    node.update({
      mimeType: 'video/lottie+json',
      uri: 'https://example.test/first.json',
    });
    const firstSignal = vi.mocked(fetch).mock.calls[0][1]?.signal;
    expect(firstSignal?.aborted).toBe(false);

    node.uri = 'https://example.test/second.json';
    await vi.waitFor(() => expect(node.state).toBe(AnimatedImageState.Failed));
    expect(firstSignal?.aborted).toBe(true);
    const secondError = node.error;

    resolveFirst(okJsonResponse({ w: 999, h: 999 }));
    await Promise.resolve();
    await Promise.resolve();
    expect(node.state).toBe(AnimatedImageState.Failed);
    expect(node.error).toBe(secondError);
    expect(node.mediaWidth).toBe(0);
  });

  it('does not decode a local request cleared by an init observer or fetch missing assets', async () => {
    const decode = vi.spyOn(node as any, 'decodeWebPAnimation');
    node.packageBytes = uri => uri === 'pkg:/first.webp' ? new Uint8Array([1]) : undefined;
    node.observeField('playbackState', () => {
      if (node.playbackState === 'init') node.uri = '';
    });
    node.uri = 'pkg:/first.webp';
    await vi.waitFor(() => expect(node.playbackState).toBe('stop'));
    expect(decode).not.toHaveBeenCalled();
    node.uri = 'https://example.test/missing.webp';
    await vi.waitFor(() => expect(node.playbackState).toBe('error'));
    expect(fetch).not.toHaveBeenCalled();
    expect(node.mediaWidth).toBe(0);
  });

  it('releases decoded WebP patches when an asynchronous decode is superseded', async () => {
    let resolveDecode!: (animation: any) => void;
    const pendingDecode = new Promise<any>((resolve) => {
      resolveDecode = resolve;
    });
    const decode = vi.spyOn(node as any, 'decodeWebPAnimation').mockReturnValue(pendingDecode);
    vi.mocked(fetch)
      .mockResolvedValueOnce(okBinaryResponse())
      .mockRejectedValueOnce(new Error('replacement request failed'));

    node.uri = 'https://example.test/first.webp';
    await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce());
    const decodeSignal = decode.mock.calls[0][1] as AbortSignal;
    const patch = { width: 1, height: 1 } as HTMLCanvasElement;

    node.uri = 'https://example.test/replacement.webp';
    await vi.waitFor(() => expect(node.state).toBe(AnimatedImageState.Failed));
    expect(decodeSignal.aborted).toBe(true);
    const replacementError = node.error;

    resolveDecode({
      width: 1,
      height: 1,
      durationMs: 100,
      loopCount: 0,
      backgroundColor: [0, 0, 0, 0],
      frames: [{
        canvas: patch,
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        durationMs: 100,
        dispose: false,
        blend: true,
      }],
    });
    await vi.waitFor(() => expect(patch.width).toBe(0));
    expect(node.state).toBe(AnimatedImageState.Failed);
    expect(node.error).toBe(replacementError);
  });

  it('destroys playback and aborts pending ownership when unmounted for pooling', async () => {
    const mock = createMockLottieAnimation();
    vi.spyOn(node as any, 'loadLottiePlayer').mockResolvedValue(mock.player);
    vi.mocked(fetch).mockResolvedValue(okJsonResponse({ w: 64, h: 64 }));
    node.update({
      control: AnimatedImageControl.Loop,
      mimeType: 'video/lottie+json',
      uri: 'pkg:/images/reusable.json',
    });
    const signal = vi.mocked(fetch).mock.calls[0][1]?.signal;
    await vi.waitFor(() => expect(mock.player.loadAnimation).toHaveBeenCalledOnce());
    mock.callbacks.DOMLoaded[0]();

    node.unmount();

    expect(signal?.aborted).toBe(true);
    expect(mock.animation.destroy).toHaveBeenCalledOnce();
    expect((node as any).lottieAnimation).toBeUndefined();
    expect((node as any).contentLayer).toBeUndefined();
  });
});
