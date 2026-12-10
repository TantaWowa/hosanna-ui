import { afterEach, describe, expect, it, vi } from 'vitest';
import { ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addImageRetryObserver, removeImageRetryObserver } from './image-retry-utils';

describe('image-retry-utils', () => {
  let posterId = 0;

  afterEach(() => {
    vi.useRealTimers();
  });

  function createPoster(uri = 'tmp:/poster.jpg'): ISGNPoster & {
    uri: string;
    uriHistory: string[];
    clearObserver(): void;
    emit(status: SGImageLoadStatus): void;
  } {
    const observers: Array<(event: { getData: () => SGImageLoadStatus }) => void> = [];
    let currentUri = uri;
    posterId++;
    const poster = {
      id: `poster-${posterId}`,
      uriHistory: [uri],
      get uri() {
        return currentUri;
      },
      set uri(value: string) {
        currentUri = value;
        poster.uriHistory.push(value);
      },
      loadStatus: SGImageLoadStatus.None,
      observeField: vi.fn((_field: string, handler: (event: { getData: () => SGImageLoadStatus }) => void) => {
        observers.push(handler);
        return true;
      }),
      clearObserver() {
        observers.length = 0;
      },
      emit(status: SGImageLoadStatus) {
        poster.loadStatus = status;
        observers.forEach((observer) => observer({ getData: () => status }));
      },
    };
    return poster as unknown as ISGNPoster & {
      uri: string;
      uriHistory: string[];
      clearObserver(): void;
      emit(status: SGImageLoadStatus): void;
    };
  }

  it('reapplies the uri once after a failed load', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.uri).toBe('tmp:/poster.jpg');
    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
    expect(poster.observeField).toHaveBeenCalledWith('loadStatus', expect.any(Function));
  });

  it('stops retrying after retryCount failures', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(500);

    expect(poster.uri).toBe('tmp:/poster.jpg');
    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('retries if the poster does not resolve before timeout', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 25, 5000);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(25);

    expect(poster.uri).toBe('tmp:/poster.jpg');
    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('schedules immediately when attached after the poster has already failed', async () => {
    vi.useFakeTimers();
    const poster = createPoster();
    poster.loadStatus = SGImageLoadStatus.Failed;

    addImageRetryObserver(poster, 1, 100);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('ignores Ready from failed bitmap while a retry is pending', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    poster.emit(SGImageLoadStatus.Ready);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('clears pending retry when removed', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    removeImageRetryObserver(poster);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.uri).toBe('tmp:/poster.jpg');
    expect(poster.uriHistory).toEqual(['tmp:/poster.jpg']);
  });

  it('reuses attached observer state if retry is enabled again on the same poster', () => {
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    removeImageRetryObserver(poster);
    addImageRetryObserver(poster, 1, 100);

    expect(poster.observeField).toHaveBeenCalledTimes(1);
  });

  it('does not reuse stale observer state for a later poster with the same key', async () => {
    vi.useFakeTimers();
    const releasedPoster = createPoster();
    const reusedKeyPoster = createPoster();
    reusedKeyPoster.id = releasedPoster.id;

    addImageRetryObserver(releasedPoster, 1, 100);
    removeImageRetryObserver(releasedPoster, true);
    releasedPoster.clearObserver();
    addImageRetryObserver(reusedKeyPoster, 1, 100);
    reusedKeyPoster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);

    expect(releasedPoster.uriHistory).toEqual(['tmp:/poster.jpg']);
    expect(reusedKeyPoster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('reattaches when pooled poster observers were cleared', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    removeImageRetryObserver(poster, true);
    poster.clearObserver();
    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.observeField).toHaveBeenCalledTimes(2);
    expect(poster.uriHistory).toContain('tmp:/poster.jpg__hs_image_retry_broken_1');
  });

  it('attaches later if observeField was initially unavailable', () => {
    const poster = createPoster();
    const observeField = poster.observeField;
    poster.observeField = undefined as unknown as typeof poster.observeField;

    addImageRetryObserver(poster, 1, 100);
    poster.observeField = observeField;
    addImageRetryObserver(poster, 1, 100);

    expect(observeField).toHaveBeenCalledTimes(1);
  });

  it('resets exhausted attempts when retry is enabled again', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);
    poster.emit(SGImageLoadStatus.Failed);
    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('does not register duplicate observers across repeated render calls', async () => {
    vi.useFakeTimers();
    const poster = createPoster();

    addImageRetryObserver(poster, 1, 100);
    addImageRetryObserver(poster, 1, 100);
    addImageRetryObserver(poster, 1, 100);
    poster.emit(SGImageLoadStatus.Failed);
    await vi.advanceTimersByTimeAsync(100);

    expect(poster.observeField).toHaveBeenCalledTimes(1);
    expect(poster.uriHistory).toEqual([
      'tmp:/poster.jpg',
      'tmp:/poster.jpg__hs_image_retry_broken_1',
      'tmp:/poster.jpg',
    ]);
  });

  it('prefers observeFieldScoped when available and skips empty poster URIs', () => {
    const emptyPoster = createPoster('');
    const observeFieldScoped = vi.fn(() => true);
    (emptyPoster as unknown as { observeFieldScoped: typeof observeFieldScoped }).observeFieldScoped = observeFieldScoped;

    addImageRetryObserver(emptyPoster, 1, 100);
    expect(observeFieldScoped).not.toHaveBeenCalled();

    emptyPoster.uri = 'https://cdn.example/art.jpg';
    addImageRetryObserver(emptyPoster, 1, 100);
    expect(observeFieldScoped).toHaveBeenCalledWith('loadStatus', expect.any(Function));
    expect(emptyPoster.observeField).not.toHaveBeenCalled();

    removeImageRetryObserver(emptyPoster, true);
  });
});
