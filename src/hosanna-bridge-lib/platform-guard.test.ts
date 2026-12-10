import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  currentHsPlatformTarget,
  getHsPlatformRestrictions,
  hsPlatforms,
  isHsPlatformAllowed,
  setHsPlatformTargetForTesting,
  supportsCapability,
} from './platform-guard';
import { sgField } from './decorators';

describe('platform-guard', () => {
  beforeEach(() => {
    setHsPlatformTargetForTesting('web');
  });

  afterEach(() => {
    setHsPlatformTargetForTesting(undefined);
    vi.restoreAllMocks();
  });

  describe('isHsPlatformAllowed', () => {
    it('allows when the current platform is declared', () => {
      setHsPlatformTargetForTesting('roku');
      expect(isHsPlatformAllowed(['roku'])).toBe(true);
    });

    it('disallows when the current platform is not declared', () => {
      setHsPlatformTargetForTesting('web');
      expect(isHsPlatformAllowed(['roku'])).toBe(false);
    });

    it('fails open when the platform is not resolvable yet', () => {
      setHsPlatformTargetForTesting('unresolved');
      expect(currentHsPlatformTarget()).toBeUndefined();
      expect(isHsPlatformAllowed(['roku'])).toBe(true);
    });
  });

  describe('hsPlatforms on methods', () => {
    class CastThing {
      calls = 0;

      @hsPlatforms('roku')
      showPicker(): string {
        this.calls++;
        return 'shown';
      }
    }

    it('passes through and stays quiet on a declared platform', () => {
      setHsPlatformTargetForTesting('roku');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const thing = new CastThing();
      expect(thing.showPicker()).toBe('shown');
      expect(thing.calls).toBe(1);
      expect(warn).not.toHaveBeenCalled();
    });

    it('passes through but warns once per member on an undeclared platform', () => {
      setHsPlatformTargetForTesting('web');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const thing = new CastThing();
      expect(thing.showPicker()).toBe('shown');
      thing.showPicker();
      expect(thing.calls).toBe(2);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('CastThing.showPicker');
      expect(warn.mock.calls[0][0]).toContain('roku');
    });
  });

  describe('hsPlatforms on plain fields', () => {
    class VideoThing {
      @hsPlatforms('roku')
      enablePictureInPicture?: boolean;
    }

    it('writes pass through with a single warning on an undeclared platform', () => {
      setHsPlatformTargetForTesting('web');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const video = new VideoThing();
      video.enablePictureInPicture = true;
      video.enablePictureInPicture = false;
      expect(video.enablePictureInPicture).toBe(false);
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('hsPlatforms composing with @sgField', () => {
    class NodeThing {
      customFields: Record<string, unknown> = {};

      @hsPlatforms('roku')
      @sgField
      castState?: string;
    }

    it('keeps the sgField accessor behavior on a declared platform', () => {
      setHsPlatformTargetForTesting('roku');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const node = new NodeThing();
      node.castState = 'remote';
      expect(node.castState).toBe('remote');
      expect(node.customFields.castState).toBe('remote');
      expect(warn).not.toHaveBeenCalled();
    });

    it('still routes through sgField (with warning) on an undeclared platform', () => {
      setHsPlatformTargetForTesting('web');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const node = new NodeThing();
      node.castState = 'local';
      expect(node.castState).toBe('local');
      expect(node.customFields.castState).toBe('local');
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('getHsPlatformRestrictions', () => {
    class BaseThing {
      @hsPlatforms('roku')
      rokuOnly(): void {}
    }

    class SubThing extends BaseThing {
      @hsPlatforms('web')
      webOnly(): void {}
    }

    it('exposes declared restrictions including inherited ones', () => {
      const restrictions = getHsPlatformRestrictions(Object.getPrototypeOf(new SubThing()) as object);
      expect(restrictions.webOnly).toEqual(['web']);
      expect(restrictions.rokuOnly).toEqual(['roku']);
    });
  });

  describe('supportsCapability', () => {
    it('returns the fallback when capabilities are not resolvable', () => {
      setHsPlatformTargetForTesting('unresolved');
      // No IOC container in bare tests, so resolution fails -> fallback.
      expect(supportsCapability('casting.chromecastPicker')).toBe(false);
      expect(supportsCapability('casting.chromecastPicker', true)).toBe(true);
    });
  });
});
