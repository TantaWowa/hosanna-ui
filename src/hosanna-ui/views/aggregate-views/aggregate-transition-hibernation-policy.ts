import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  AggregateViewHibernationPolicy,
  IAppPerformanceSettings,
} from '@hs-src/hosanna-ui/hosanna-api';
import { IHosannaView, ITabController, ViewState } from '../lib/view-api';

const POLICY_VALUES = new Set<string>(Object.values(AggregateViewHibernationPolicy));

/**
 * Parses aggregateViewHibernationPolicy from app.config JSON; invalid or missing → Never.
 */
export function parseAggregateViewHibernationPolicyFromJson(value: unknown): AggregateViewHibernationPolicy {
  if (typeof value !== 'string' || !POLICY_VALUES.has(value)) {
    return AggregateViewHibernationPolicy.Never;
  }
  return value as AggregateViewHibernationPolicy;
}

/**
 * Reads active performance settings policy; defaults to Never when settings are missing or invalid.
 */
export function getAggregateViewHibernationPolicyFromSettings(): AggregateViewHibernationPolicy {
  const settings = AppUtils.resolve<IAppPerformanceSettings | undefined>('performanceSettings', false);
  const raw = settings?.aggregateViewHibernationPolicy;
  if (raw === undefined) {
    return AggregateViewHibernationPolicy.Never;
  }
  if (typeof raw === 'string') {
    return parseAggregateViewHibernationPolicyFromJson(raw);
  }
  return raw;
}

export interface ITransitionHibernationPolicyContext {
  /** NavController stack depth hint for this transition; undefined if not a NavController transition. */
  navStackDepth: number | undefined;
  /** True when the NavController is nested under a TabController (per-tab stacks — policy never applies). */
  isUnderTabController: boolean;
}

/**
 * Whether AggregateViewTransition.finish may call hibernate on the source for memory optimization.
 * Light: depth > 10; Balanced: depth > 5; Aggressive: always (when not under TabController).
 * Always false when under TabController. When navStackDepth is undefined (non-Nav aggregate), false.
 */
export function shouldApplyTransitionHibernation(
  policy: AggregateViewHibernationPolicy,
  ctx: ITransitionHibernationPolicyContext,
): boolean {
  if (ctx.isUnderTabController) {
    return false;
  }
  if (ctx.navStackDepth === undefined) {
    return false;
  }
  switch (policy) {
    case AggregateViewHibernationPolicy.Never:
      return false;
    case AggregateViewHibernationPolicy.Aggressive:
      return true;
    case AggregateViewHibernationPolicy.Light:
      return ctx.navStackDepth > 10;
    case AggregateViewHibernationPolicy.Balanced:
      return ctx.navStackDepth > 5;
    default:
      return false;
  }
}

/**
 * Walks parents to find a TabController ancestor.
 */
export function isNavControllerUnderTabController(view: IHosannaView<ViewState>): boolean {
  let p: IHosannaView<ViewState> | undefined = view.parent;
  while (p != null) {
    if ((p as ITabController).isTabController === true) {
      return true;
    }
    p = p.parent;
  }
  return false;
}
