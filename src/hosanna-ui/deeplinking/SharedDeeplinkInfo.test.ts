import { describe, expect, it, vi } from 'vitest';

import { DeeplinkAction, DeeplinkMediaType, DeeplinkStatus } from '../hosanna-api';
import { SharedDeeplinkInfo } from './SharedDeeplinkInfo';

const observerOwner = { _hid: 'shared-deeplink-info-test', id: 'shared-deeplink-info-test' };

describe('SharedDeeplinkInfo', () => {
  it('accepts the short-form video media type', () => {
    const deeplinkInfo = new SharedDeeplinkInfo();

    expect(DeeplinkMediaType.ShortFormVideo).toBe('shortFormVideo');

    deeplinkInfo.configure({
      contentId: 'supplement-id',
      mediaType: 'shortFormVideo',
    });

    expect(deeplinkInfo.mediaType).toBe(DeeplinkMediaType.ShortFormVideo);
    expect(deeplinkInfo.status).toBe(DeeplinkStatus.Resolving);
    expect(deeplinkInfo.getAction()).toBe(DeeplinkAction.Play);
  });

  it('accepts the short-form media type', () => {
    const deeplinkInfo = new SharedDeeplinkInfo();

    expect(DeeplinkMediaType.ShortForm).toBe('shortForm');

    deeplinkInfo.configure({
      contentId: 'supplement-id',
      mediaType: 'shortForm',
    });

    expect(deeplinkInfo.mediaType).toBe(DeeplinkMediaType.ShortForm);
    expect(deeplinkInfo.status).toBe(DeeplinkStatus.Resolving);
    expect(deeplinkInfo.getAction()).toBe(DeeplinkAction.Play);
  });

  it('rejects the previous nonstandard short-form media type', () => {
    const deeplinkInfo = new SharedDeeplinkInfo();

    deeplinkInfo.configure({
      contentId: 'supplement-id',
      mediaType: 'short-form',
    });

    expect(deeplinkInfo.status).toBe(DeeplinkStatus.Invalid);
  });

  it.each([DeeplinkStatus.Resolving, DeeplinkStatus.Executing])(
    'notifies observers about a replacement deeplink while %s',
    (activeStatus) => {
      const deeplinkInfo = new SharedDeeplinkInfo();
      const statusObserver = vi.fn();

      deeplinkInfo.status = activeStatus;
      deeplinkInfo.addObserver('status', observerOwner, statusObserver);

      deeplinkInfo.configure({
        contentId: 'https://media.example.test/collections/example/movie',
        mediaType: DeeplinkMediaType.Movie,
      });

      expect(statusObserver).toHaveBeenNthCalledWith(1, 'status', DeeplinkStatus.Cancelled);
      expect(statusObserver).toHaveBeenNthCalledWith(2, 'status', DeeplinkStatus.Resolving);
      expect(deeplinkInfo.status).toBe(DeeplinkStatus.Resolving);
      expect(deeplinkInfo.isHandled).toBe(false);
    },
  );
});
