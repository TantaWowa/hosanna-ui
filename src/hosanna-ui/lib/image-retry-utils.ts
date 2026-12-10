import { IROSGNodeEvent, ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';

const DEFAULT_IMAGE_RETRY_TIMEOUT_MS = 5000;

interface ImageRetryState {
  active: boolean;
  attempts: number;
  observer: (event: IROSGNodeEvent<SGImageLoadStatus>) => void;
  observerAttached: boolean;
  ignoreReadyUntilRetry: boolean;
  retryCount: number;
  retryDelayMs: number;
  timeoutMs: number;
  sourceUri: string;
  retryTimer?: ReturnType<typeof setTimeout>;
  timeoutTimer?: ReturnType<typeof setTimeout>;
}

const retryStateByPosterKey: Record<string, ImageRetryState> = {};

export function addImageRetryObserver(
  poster: ISGNPoster | undefined,
  retryCount: number,
  retryDelayMs: number,
  timeoutMs = DEFAULT_IMAGE_RETRY_TIMEOUT_MS
): void {
  if (!poster || retryCount <= 0 || !poster.uri) {
    removeImageRetryObserver(poster);
    return;
  }

  const posterKey = getImageRetryPosterKey(poster);
  if (!posterKey) return;

  let state = retryStateByPosterKey[posterKey];
  if (!state) {
    state = {
      active: true,
      attempts: 0,
      observer: (event) => handleImageRetryLoadStatus(poster, event.getData()),
      observerAttached: false,
      ignoreReadyUntilRetry: false,
      retryCount,
      retryDelayMs,
      timeoutMs,
      sourceUri: poster.uri ?? '',
    };
    retryStateByPosterKey[posterKey] = state;
  }

  const retryConfigChanged = state.retryCount !== Math.max(0, retryCount) ||
    state.retryDelayMs !== Math.max(0, retryDelayMs) ||
    state.timeoutMs !== Math.max(0, timeoutMs);
  const wasInactive = !state.active;
  if (!state.observerAttached) {
    if (__ROKU__) {
      const observeFieldResult = poster.observeFieldScoped('loadStatus', state.observer);
      state.observerAttached = observeFieldResult !== false;
    }
    if (!__ROKU__) {
      if (typeof poster.observeFieldScoped === 'function') {
        const observeFieldResult = poster.observeFieldScoped('loadStatus', state.observer);
        state.observerAttached = observeFieldResult !== false;
      } else if (typeof poster.observeField === 'function') {
        const observeFieldResult = poster.observeField('loadStatus', state.observer);
        state.observerAttached = observeFieldResult !== false;
      }
    }
  }
  state.active = true;
  state.retryCount = Math.max(0, retryCount);
  state.retryDelayMs = Math.max(0, retryDelayMs);
  state.timeoutMs = Math.max(0, timeoutMs);

  const sourceUri = poster.uri ?? '';
  if (state.sourceUri !== sourceUri || wasInactive || retryConfigChanged || state.attempts >= state.retryCount) {
    clearImageRetryTimers(state);
    state.ignoreReadyUntilRetry = false;
    state.sourceUri = sourceUri;
    state.attempts = 0;
  }

  if (poster.loadStatus === SGImageLoadStatus.Failed) {
    scheduleImageRetry(poster, state);
    return;
  }

  scheduleImageRetryTimeout(poster, state);
}

export function removeImageRetryObserver(poster: ISGNPoster | undefined, observerDetached = false): void {
  if (!poster) return;
  const posterKey = getImageRetryPosterKey(poster);
  if (!posterKey) return;
  const state = retryStateByPosterKey[posterKey];
  if (!state) return;
  state.active = false;
  if (observerDetached) {
    if (state.observerAttached) {
      if (__ROKU__) {
        poster.unobserveFieldScoped('loadStatus');
      }
      if (!__ROKU__) {
        if (typeof poster.unobserveFieldScoped === 'function') {
          poster.unobserveFieldScoped('loadStatus');
        } else if (typeof poster.unobserveField === 'function') {
          poster.unobserveField('loadStatus');
        }
      }
    }
    state.observerAttached = false;
    clearImageRetryTimers(state);
    state.attempts = 0;
    state.ignoreReadyUntilRetry = false;
    state.sourceUri = '';
    delete retryStateByPosterKey[posterKey];
    return;
  }
  clearImageRetryTimers(state);
}

function handleImageRetryLoadStatus(poster: ISGNPoster, status: SGImageLoadStatus): void {
  const posterKey = getImageRetryPosterKey(poster);
  if (!posterKey) return;
  const state = retryStateByPosterKey[posterKey];
  if (!state?.active) return;

  if (status === SGImageLoadStatus.Ready) {
    if (state.ignoreReadyUntilRetry) return;
    removeImageRetryObserver(poster);
    return;
  }

  if (status === SGImageLoadStatus.Failed) {
    state.ignoreReadyUntilRetry = true;
    scheduleImageRetry(poster, state);
    return;
  }

  scheduleImageRetryTimeout(poster, state);
}

function scheduleImageRetryTimeout(poster: ISGNPoster, state: ImageRetryState): void {
  clearTimeoutTimer(state);
  if (!state.active || state.timeoutMs <= 0 || !state.sourceUri) return;
  if (poster.loadStatus === SGImageLoadStatus.Ready) return;

  state.timeoutTimer = setTimeout(() => {
    state.timeoutTimer = undefined;
    if (!state.active || poster.uri !== state.sourceUri) return;
    if (poster.loadStatus === SGImageLoadStatus.Ready) {
      removeImageRetryObserver(poster);
      return;
    }
    scheduleImageRetry(poster, state);
  }, state.timeoutMs);
}

function scheduleImageRetry(poster: ISGNPoster, state: ImageRetryState): void {
  clearTimeoutTimer(state);
  if (!state.active || state.retryTimer || !state.sourceUri) return;
  if (state.attempts >= state.retryCount) {
    removeImageRetryObserver(poster);
    return;
  }

  state.attempts += 1;
  const retrySourceUri = state.sourceUri;
  state.retryTimer = setTimeout(() => {
    state.retryTimer = undefined;
    if (!state.active || poster.uri !== retrySourceUri) return;
    state.ignoreReadyUntilRetry = false;
    poster.uri = `${retrySourceUri}__hs_image_retry_broken_${state.attempts}`;
    poster.uri = retrySourceUri;
    scheduleImageRetryTimeout(poster, state);
  }, state.retryDelayMs);
}

function clearImageRetryTimers(state: ImageRetryState): void {
  clearRetryTimer(state);
  clearTimeoutTimer(state);
}

function clearRetryTimer(state: ImageRetryState): void {
  if (!state.retryTimer) return;
  clearTimeout(state.retryTimer);
  state.retryTimer = undefined;
}

function clearTimeoutTimer(state: ImageRetryState): void {
  if (!state.timeoutTimer) return;
  clearTimeout(state.timeoutTimer);
  state.timeoutTimer = undefined;
}

function getImageRetryPosterKey(poster: ISGNPoster): string {
  const identifiablePoster = poster as ISGNPoster & { _hid?: string; id?: string };
  return identifiablePoster._hid || identifiablePoster.id || '';
}
