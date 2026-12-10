import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IVideoSubtitleTrackInfo } from '../../../../common/sg-api';
import { WebVideoSidecarCaptions } from './WebVideoSidecarCaptions';

function track(uri: string): IVideoSubtitleTrackInfo {
  return {
    TrackName: uri,
    Description: uri,
    Language: 'eng',
    HasAccessibilityDescription: false,
    HasAccessibilityCaption: true,
    HasAccessibilitySign: false,
  };
}

function response(text: string): Response {
  return { ok: true, status: 200, text: async () => text } as Response;
}

describe('WebVideoSidecarCaptions', () => {
  const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.textContent = '';
    if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden);
    else Reflect.deleteProperty(document, 'hidden');
  });

  it('rejects unsupported sidecar formats with a diagnostic', () => {
    const fetchMock = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', fetchMock);
    const captions = new WebVideoSidecarCaptions(document.body);

    captions.selectTrack(track('pkg:/captions/movie.srt'));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Unsupported sidecar caption format'));
    expect(captions.currentTrack).toBe('pkg:/captions/movie.srt');
  });

  it('guards asynchronous content switches from stale caption responses', async () => {
    let resolveFirst!: (value: Response) => void;
    let resolveSecond!: (value: Response) => void;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveSecond = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const captions = new WebVideoSidecarCaptions(document.body);

    captions.selectTrack(track('https://example.com/first.vtt'));
    captions.selectTrack(track('https://example.com/second.vtt'));
    resolveSecond(response('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nSecond'));

    await vi.waitFor(() => {
      captions.update(2, true, {});
      expect(captions.currentText).toBe('Second');
    });

    resolveFirst(response('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nStale'));
    await Promise.resolve();
    await Promise.resolve();
    captions.update(2, true, {});

    expect(captions.currentTrack).toBe('https://example.com/second.vtt');
    expect(captions.currentText).toBe('Second');
  });

  it('invalidates a pending load before reselecting the same URI', async () => {
    let resolveStale!: (value: Response) => void;
    let resolveReplacement!: (value: Response) => void;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveStale = resolve; }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveReplacement = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    const captions = new WebVideoSidecarCaptions(document.body);
    const sharedTrack = track('https://example.com/shared.vtt');

    captions.selectTrack(sharedTrack);
    captions.clear();
    captions.selectTrack(sharedTrack);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    resolveStale(response('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nStale content'));
    await Promise.resolve();
    await Promise.resolve();
    captions.update(2, true, {});
    expect(captions.currentText).toBe('');

    resolveReplacement(response('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nReplacement content'));
    await vi.waitFor(() => {
      captions.update(2, true, {});
      expect(captions.currentText).toBe('Replacement content');
    });

    expect(captions.currentTrack).toBe(sharedTrack.TrackName);
    captions.destroy();
  });

  it('renders overlapping multiline cues, Roku-style options, visibility, and cleanup', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(
      'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nFirst\nline\n\n00:00:02.000 --> 00:00:03.000\nSecond'
    )));
    const container = document.createElement('div');
    document.body.appendChild(container);
    const captions = new WebVideoSidecarCaptions(container);
    captions.selectTrack(track('captions/movie.webvtt?version=1'));

    await vi.waitFor(() => {
      captions.update(2.5, true, {
        'text/color': 'Yellow',
        'text/opacity': 'Opaque',
        'text/font': 'Monospaced serif',
        'text/effect': 'Uniform',
        'text/size': 'Large',
        'background/color': 'Blue',
        'background/opacity': 'Semi-transparent',
        'window/color': 'Black',
        'window/opacity': 'Transparent',
      });
      expect(captions.currentText).toBe('First\nline\nSecond');
    });

    const overlay = container.querySelector<HTMLElement>('.hosanna-video-sidecar-captions')!;
    const cue = container.querySelector<HTMLElement>('.hosanna-video-sidecar-caption-cue')!;
    const text = container.querySelector<HTMLElement>('.hosanna-video-sidecar-caption-text')!;
    expect(overlay.style.display).toBe('block');
    expect(text.textContent).toBe('First\nline\nSecond');
    expect(text.style.color).toBe('rgb(255, 255, 0)');
    expect(text.style.fontFamily).toBe('monospace');
    expect(text.style.fontSize).toBe('44px');
    expect(text.style.textShadow).toContain('-1px -1px');
    expect(cue.style.backgroundColor).toBe('rgba(0, 0, 255, 0.5)');
    expect(overlay.style.backgroundColor).toBe('rgba(0, 0, 0, 0)');

    captions.update(2.5, false, {});
    expect(overlay.style.display).toBe('none');
    expect(captions.currentText).toBe('');

    captions.destroy();
    expect(container.querySelector('.hosanna-video-sidecar-captions')).toBeNull();
  });

  it('invalidates pending loads and clears the retained overlay on suspend', async () => {
    let resolveCaption!: (value: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { resolveCaption = resolve; })));
    const onTextChanged = vi.fn();
    const captions = new WebVideoSidecarCaptions(document.body, onTextChanged);
    captions.selectTrack(track('https://example.com/suspend.vtt'));
    captions['setText']('Visible before suspend');
    captions['overlay'].style.display = 'block';

    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    resolveCaption(response('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nStale after suspend'));
    await Promise.resolve();
    await Promise.resolve();
    captions.update(2, true, {});

    expect(captions.currentTrack).toBe('');
    expect(captions.currentText).toBe('');
    expect(onTextChanged).toHaveBeenLastCalledWith('');
    expect(document.querySelector<HTMLElement>('.hosanna-video-sidecar-captions')?.style.display).toBe('none');
    captions.destroy();
  });
});
