/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules } from '@hs-src/hosanna-ui/lib/test-utils';
mockPlatformModules();

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { AggregateViewHibernationPolicy } from '@hs-src/hosanna-ui/hosanna-api';
import {
  getAggregateViewHibernationPolicyFromSettings,
  isNavControllerUnderTabController,
  parseAggregateViewHibernationPolicyFromJson,
  shouldApplyTransitionHibernation,
} from './aggregate-transition-hibernation-policy';
import { IHosannaView, ViewState } from '../lib/view-api';

vi.mock('@hs-src/hosanna-bridge-core/AppUtils', () => ({
  AppUtils: {
    resolve: vi.fn(),
  },
}));

describe('aggregate-transition-hibernation-policy', () => {
  beforeEach(() => {
    vi.mocked(AppUtils.resolve).mockReset();
  });

  describe('parseAggregateViewHibernationPolicyFromJson', () => {
    it('returns Never for missing or invalid values', () => {
      expect(parseAggregateViewHibernationPolicyFromJson(undefined)).toBe(AggregateViewHibernationPolicy.Never);
      expect(parseAggregateViewHibernationPolicyFromJson(null)).toBe(AggregateViewHibernationPolicy.Never);
      expect(parseAggregateViewHibernationPolicyFromJson('bad')).toBe(AggregateViewHibernationPolicy.Never);
      expect(parseAggregateViewHibernationPolicyFromJson(1)).toBe(AggregateViewHibernationPolicy.Never);
    });

    it('parses valid policy strings', () => {
      expect(parseAggregateViewHibernationPolicyFromJson('Never')).toBe(AggregateViewHibernationPolicy.Never);
      expect(parseAggregateViewHibernationPolicyFromJson('Light')).toBe(AggregateViewHibernationPolicy.Light);
      expect(parseAggregateViewHibernationPolicyFromJson('Balanced')).toBe(AggregateViewHibernationPolicy.Balanced);
      expect(parseAggregateViewHibernationPolicyFromJson('Aggressive')).toBe(AggregateViewHibernationPolicy.Aggressive);
    });
  });

  describe('getAggregateViewHibernationPolicyFromSettings', () => {
    it('returns Never when performanceSettings missing', () => {
      vi.mocked(AppUtils.resolve).mockReturnValue(undefined);
      expect(getAggregateViewHibernationPolicyFromSettings()).toBe(AggregateViewHibernationPolicy.Never);
    });

    it('returns Never when aggregateViewHibernationPolicy absent', () => {
      vi.mocked(AppUtils.resolve).mockReturnValue({ aggregateViewHibernationPolicy: undefined });
      expect(getAggregateViewHibernationPolicyFromSettings()).toBe(AggregateViewHibernationPolicy.Never);
    });

    it('returns parsed policy when present', () => {
      vi.mocked(AppUtils.resolve).mockReturnValue({ aggregateViewHibernationPolicy: 'Balanced' });
      expect(getAggregateViewHibernationPolicyFromSettings()).toBe(AggregateViewHibernationPolicy.Balanced);
    });
  });

  describe('shouldApplyTransitionHibernation', () => {
    it('returns false when under TabController regardless of policy', () => {
      expect(
        shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Aggressive, {
          navStackDepth: 99,
          isUnderTabController: true,
        }),
      ).toBe(false);
    });

    it('returns false when navStackDepth is undefined', () => {
      expect(
        shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Aggressive, {
          navStackDepth: undefined,
          isUnderTabController: false,
        }),
      ).toBe(false);
    });

    it('Never is always false when not under tab and depth set', () => {
      expect(
        shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Never, {
          navStackDepth: 99,
          isUnderTabController: false,
        }),
      ).toBe(false);
    });

    it('Aggressive applies when depth is set and not under tab', () => {
      expect(
        shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Aggressive, {
          navStackDepth: 1,
          isUnderTabController: false,
        }),
      ).toBe(true);
    });

    it('Light uses depth > 10', () => {
      const ctx = { navStackDepth: 11, isUnderTabController: false };
      expect(shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Light, ctx)).toBe(true);
      expect(shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Light, { ...ctx, navStackDepth: 10 })).toBe(false);
    });

    it('Balanced uses depth > 5', () => {
      const ctx = { navStackDepth: 6, isUnderTabController: false };
      expect(shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Balanced, ctx)).toBe(true);
      expect(shouldApplyTransitionHibernation(AggregateViewHibernationPolicy.Balanced, { ...ctx, navStackDepth: 5 })).toBe(false);
    });
  });

  describe('isNavControllerUnderTabController', () => {
    it('returns true when a TabController ancestor exists', () => {
      const tab = { isTabController: true as const, parent: undefined } as any;
      const nav = { parent: tab } as IHosannaView<ViewState>;
      expect(isNavControllerUnderTabController(nav)).toBe(true);
    });

    it('returns false when no TabController in chain', () => {
      const root = { parent: undefined } as any;
      const nav = { parent: root } as IHosannaView<ViewState>;
      expect(isNavControllerUnderTabController(nav)).toBe(false);
    });
  });
});
