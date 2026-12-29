import { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ViewStatus } from '../hosanna-api';
import {
  ComputedValue,
  CompiledConstraintOpKind,
  ConstraintAspectRatioSourceDimension,
  ConstraintEdge,
  ConstraintFunctionName,
  ConstraintProperty,
  ICompactCompiledConstraintOp,
  ICompiledConstraintNumberArg,
  ICompiledConstraintOps,
  ICompiledRef,
  ICompiledConstraintPlan,
  IConstraintRule,
  IViewFragment,
} from '../views/lib/AppConfig';
import { isComputedReference, resolveComputedNumberArg } from './FragmentComputed';
import {
  fragmentPerfInstrumentationActive,
  fragmentPerfNoteConstraintLayoutCacheHit,
  fragmentPerfNoteConstraintLayoutCacheMiss,
  fragmentPerfNoteConstraintNodeUpdate,
  fragmentPerfNoteGetMeasuredBounds,
  fragmentPerfNoteGetNodeBoundsCall,
  fragmentPerfNoteGetNodeBoundsCacheHit,
  fragmentPerfNoteGetNodeBoundsMiss,
  fragmentPerfWrapApplyFragmentConstraints,
} from './FragmentPerfInstrumentation';
import { compileRefForBounds } from './FragmentConstraintPlan';
import type { FragmentConstraintSession } from './FragmentConstraintSession';
import {
  clearFragmentConstraintLayoutCache,
  getCachedConstraintLayout,
  setCachedConstraintLayout,
  type ICachedConstraintLayout,
  type ICachedConstraintNodeLayout,
} from './FragmentConstraintLayoutCache';

export { clearFragmentConstraintLayoutCache };

export interface IFragmentConstraintHost {
  getCellWidth?: () => number;
  getCellHeight?: () => number;
  cellSize?: number[];
  width?: number;
  height?: number;
  calculatedWidth?: number;
  calculatedHeight?: number;
}

export interface IFragmentConstraintContext {
  host?: IFragmentConstraintHost;
  cellWidth?: number;
  cellHeight?: number;
  computed?: Record<string, ComputedValue>;
  viewStatus?: ViewStatus;
  /**
   * Per-pass memo of `getNodeBounds` results keyed by SG node id.
   * Reset at the start of each `applyFragmentConstraints` invocation unless `session` is set.
   */
  boundsCacheByNodeId?: Record<string, { x: number; y: number; width: number; height: number }>;
  /** Reused across static + dynamic passes within one cell bind. */
  session?: FragmentConstraintSession;
}

export interface IApplyFragmentConstraintsOptions {
  rules?: IConstraintRule[];
  plan?: ICompiledConstraintPlan;
}

interface IConstraintBounds extends I2DRectangle {
  node?: ISGNNode;
}

interface IConstraintWriteSet {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

const reusableConstraintUpdate: {
  translation?: [number, number];
  width?: number;
  height?: number;
} = {};

function initPassBoundsCache(context?: IFragmentConstraintContext): void {
  if (!context || context.session) {
    return;
  }
  context.boundsCacheByNodeId = {};
}

function getBoundsCache(context?: IFragmentConstraintContext): Record<string, { x: number; y: number; width: number; height: number }> | undefined {
  if (context?.session) {
    return context.session.boundsCacheByNodeId;
  }
  return context?.boundsCacheByNodeId;
}

function runFragmentConstraintsPass(
  fragment: IViewFragment,
  constraints: IConstraintRule[],
  plan: ICompiledConstraintPlan | undefined,
  compactOps: ICompactCompiledConstraintOp[] | undefined,
  context?: IFragmentConstraintContext,
): void {
  const createdPassBoundsCache = Boolean(context && !context.session);
  initPassBoundsCache(context);
  try {
    if (compactOps) {
      applyCompiledConstraintPlan(fragment, compactOps, context);
    } else {
      for (let i = 0; i < constraints.length; i++) {
        applyConstraint(fragment, constraints[i], context, plan?.ops[i]);
      }
    }
    fragment.refreshEffectStyles?.(true);
  } finally {
    if (createdPassBoundsCache && context) {
      context.boundsCacheByNodeId = undefined;
    }
  }
}

export function applyFragmentConstraints(
  fragment: IViewFragment | undefined,
  context?: IFragmentConstraintContext,
  options?: IApplyFragmentConstraintsOptions,
): void {
  const constraints = options?.rules ?? fragment?.dataMap?.constraints;
  if (!fragment || !constraints || constraints.length === 0) {
    return;
  }

  const plan = options?.plan ?? fragment.compiledConstraintPlan;
  const compactOps = plan?.compactOps;
  if (!fragmentPerfInstrumentationActive()) {
    runFragmentConstraintsPass(fragment, constraints, plan, compactOps, context);
    return;
  }
  const appliedCount = compactOps?.length ?? constraints.length;
  fragmentPerfWrapApplyFragmentConstraints(appliedCount, () => {
    runFragmentConstraintsPass(fragment, constraints, plan, compactOps, context);
  });
}

export function applyFragmentConstraintsWithLayoutCache(
  fragment: IViewFragment | undefined,
  context: IFragmentConstraintContext | undefined,
  cacheKey: string | undefined,
  rulesOverride?: IConstraintRule[],
  planOverride?: ICompiledConstraintPlan,
): boolean {
  const constraints = rulesOverride ?? fragment?.dataMap?.constraints;
  if (!fragment || !constraints || constraints.length === 0 || !cacheKey) {
    applyFragmentConstraints(fragment, context, { rules: rulesOverride, plan: planOverride });
    return false;
  }

  const resolvedCacheKey = fragment.constraintLayoutBindingSignature
    ? JSON.stringify([cacheKey, fragment.constraintLayoutBindingSignature])
    : cacheKey;
  if (fragment.lastAppliedLayoutCacheKey === resolvedCacheKey) {
    fragmentPerfNoteConstraintLayoutCacheHit();
    return true;
  }

  const cached = getCachedConstraintLayout(resolvedCacheKey);
  if (cached) {
    fragmentPerfNoteConstraintLayoutCacheHit();
    applyCachedConstraintLayout(fragment, cached);
    fragment.refreshEffectStyles?.(true);
    fragment.lastAppliedLayoutCacheKey = resolvedCacheKey;
    return true;
  }

  fragmentPerfNoteConstraintLayoutCacheMiss();
  applyFragmentConstraints(fragment, context, { rules: constraints, plan: planOverride });
  setCachedConstraintLayout(resolvedCacheKey, captureConstraintLayout(fragment, constraints));
  fragment.lastAppliedLayoutCacheKey = resolvedCacheKey;
  return false;
}

export function applyStaticAndDynamicFragmentConstraints(
  fragment: IViewFragment,
  context: IFragmentConstraintContext,
  keys: { geometryKey?: string; fullKey?: string },
): void {
  const staticRules = fragment.dataMap.staticConstraints;
  const dynamicRules = fragment.dataMap.dynamicConstraints;

  if (!staticRules?.length && !dynamicRules?.length) {
    applyFragmentConstraintsWithLayoutCache(fragment, context, keys.fullKey ?? keys.geometryKey);
    return;
  }

  if (staticRules?.length) {
    applyFragmentConstraintsWithLayoutCache(
      fragment,
      context,
      keys.geometryKey,
      staticRules,
      fragment.compiledStaticConstraintPlan,
    );
  }
  if (dynamicRules?.length) {
    applyFragmentConstraintsWithLayoutCache(
      fragment,
      context,
      keys.fullKey,
      dynamicRules,
      fragment.compiledDynamicConstraintPlan,
    );
  }
}

/** Tall synthetic cell height for the first constraint pass when deriving content-driven cell height. */
const CONTENT_HEIGHT_PROBE_CELL_HEIGHT = 10_000_000;

/**
 * Bottom edge (y + height) of a fragment subview after layout fields are resolved, in fragment coordinates.
 */
export function getFragmentSubviewBottomY(
  fragment: IViewFragment | undefined,
  viewId: string,
  context?: IFragmentConstraintContext,
): number {
  if (!fragment || !viewId) {
    return 0;
  }
  const node = fragment.viewsById?.[viewId] ?? fragment.dataMapViewsById?.[viewId];
  if (!node) {
    return 0;
  }
  const b = getNodeBounds(node, context);
  return b.y + b.height;
}

/**
 * Runs constraints once, or twice when `contentHeightAnchorViewId` is set: probe with a tall cell, then
 * returns `ceil(bottom)`, then final pass with that `cellHeight`.
 */
export function applyFragmentConstraintsWithContentHeight(
  fragment: IViewFragment | undefined,
  context: IFragmentConstraintContext | undefined,
  contentHeightAnchorViewId: string | undefined,
  finalPassCacheKey?: string,
): number | undefined {
  if (!fragment) {
    return undefined;
  }
  if (contentHeightAnchorViewId) {
    if (context) {
      const previousCellHeight = context.cellHeight;
      try {
        context.cellHeight = CONTENT_HEIGHT_PROBE_CELL_HEIGHT;
        applyFragmentConstraints(fragment, context);
        const bottom = getFragmentSubviewBottomY(fragment, contentHeightAnchorViewId, context);
        const h = Math.max(0, Math.ceil(bottom));
        context.cellHeight = h;
        if (finalPassCacheKey) {
          applyFragmentConstraintsWithLayoutCache(fragment, context, finalPassCacheKey);
        } else {
          applyFragmentConstraints(fragment, context);
        }
        return h;
      } finally {
        context.cellHeight = previousCellHeight;
      }
    }
    const probeCtx: IFragmentConstraintContext = { cellHeight: CONTENT_HEIGHT_PROBE_CELL_HEIGHT };
    applyFragmentConstraints(fragment, probeCtx);
    const bottom = getFragmentSubviewBottomY(fragment, contentHeightAnchorViewId, probeCtx);
    const h = Math.max(0, Math.ceil(bottom));
    probeCtx.cellHeight = h;
    if (finalPassCacheKey) {
      applyFragmentConstraintsWithLayoutCache(fragment, probeCtx, finalPassCacheKey);
    } else {
      applyFragmentConstraints(fragment, probeCtx);
    }
    return h;
  } else {
    applyFragmentConstraints(fragment, context);
  }
  return undefined;
}

function applyConstraint(
  fragment: IViewFragment,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  compiled?: ICompiledConstraintOps,
): void {
  const target = getConstraintNode(fragment, rule.viewId, rule);
  const fn = rule.fn as string;

  if (fn === ConstraintFunctionName.Pin) {
    writeConstraintValues(target, rule, applyPin(fragment, target, rule, context, compiled?.pin), context);
  } else if (fn === ConstraintFunctionName.FillX) {
    writeConstraintValues(target, rule, applyFillX(fragment, target, rule, context, compiled?.fillX), context);
  } else if (fn === ConstraintFunctionName.FillY) {
    writeConstraintValues(target, rule, applyFillY(fragment, target, rule, context, compiled?.fillY), context);
  } else if (fn === ConstraintFunctionName.Inset) {
    writeConstraintValues(target, rule, applyInset(fragment, target, rule, context, compiled?.inset), context);
  } else if (fn === ConstraintFunctionName.MatchSize) {
    writeConstraintValues(target, rule, applyMatchSize(fragment, target, rule, context, compiled?.matchSize), context);
  } else if (fn === ConstraintFunctionName.MatchFrame) {
    writeConstraintValues(target, rule, applyMatchFrame(fragment, target, rule, context, compiled?.matchFrame), context);
  } else if (fn === ConstraintFunctionName.AspectRatio) {
    writeConstraintValues(target, rule, applyAspectRatio(fragment, target, rule, context), context);
  } else {
    throw new Error(`Unknown constraint function "${fn}" for view "${rule.viewId}"`);
  }
}

function applyCompiledConstraintPlan(
  fragment: IViewFragment,
  ops: ICompactCompiledConstraintOp[],
  context?: IFragmentConstraintContext,
): void {
  for (let i = 0; i < ops.length; i++) {
    applyCompiledConstraint(fragment, ops[i], context);
  }
}

function applyCompiledConstraint(
  fragment: IViewFragment,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): void {
  const target = getConstraintNodeById(fragment, op.viewId, op.fn, op.viewId);
  if (op.kind === CompiledConstraintOpKind.Pin) {
    writeCompiledConstraintValues(target, op, applyCompiledPin(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.FillX) {
    writeCompiledConstraintValues(target, op, applyCompiledFillX(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.FillY) {
    writeCompiledConstraintValues(target, op, applyCompiledFillY(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.Inset) {
    writeCompiledConstraintValues(target, op, applyCompiledInset(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.MatchSize) {
    writeCompiledConstraintValues(target, op, applyCompiledMatchSize(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.MatchFrame) {
    writeCompiledConstraintValues(target, op, applyCompiledMatchFrame(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.FillFrame) {
    writeCompiledConstraintValues(target, op, applyCompiledFillFrame(fragment, target, op, context), context);
  } else if (op.kind === CompiledConstraintOpKind.AspectRatio) {
    writeCompiledConstraintValues(target, op, applyCompiledAspectRatio(target, op, context), context);
  } else {
    throw new Error(`Unknown compiled constraint op "${op.kind}" for view "${op.viewId}"`);
  }
}

function applyCachedConstraintLayout(fragment: IViewFragment, layout: ICachedConstraintLayout): void {
  for (let i = 0; i < layout.nodes.length; i++) {
    const cached = layout.nodes[i];
    const node = fragment.viewsById?.[cached.viewId] ?? fragment.dataMapViewsById?.[cached.viewId];
    if (!node) {
      continue;
    }
    const update: Record<string, unknown> = {};
    if (cached.translation !== undefined) {
      update.translation = cached.translation;
    }
    if (cached.width !== undefined) {
      update.width = cached.width;
    }
    if (cached.height !== undefined) {
      update.height = cached.height;
    }
    node.update(update, true);
    fragmentPerfNoteConstraintNodeUpdate();
  }
}

function captureConstraintLayout(fragment: IViewFragment, constraints: IConstraintRule[]): ICachedConstraintLayout {
  const seen: Record<string, boolean> = {};
  const nodes: ICachedConstraintNodeLayout[] = [];
  for (let i = 0; i < constraints.length; i++) {
    const viewId = constraints[i].viewId;
    if (seen[viewId]) {
      continue;
    }
    seen[viewId] = true;
    const node = fragment.viewsById?.[viewId] ?? fragment.dataMapViewsById?.[viewId];
    if (!node) {
      continue;
    }
    const translation = (node as { translation?: [number, number] }).translation;
    nodes.push({
      viewId,
      translation: translation !== undefined ? [translation[0], translation[1]] : undefined,
      width: (node as { width?: number }).width,
      height: (node as { height?: number }).height,
    });
  }
  return { nodes };
}

function applyCompiledPin(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const sourceEdge = op.sourceEdge!;
  const targetEdge = op.targetEdge!;
  const margin = getCompiledNumberArg(op.n0!, op, context);
  const sourceBounds = getNodeBounds(node, context);
  const targetBounds = resolveBoundsCompiled(fragment, op.targetRef!, op, context, node);
  const targetValue = getEdgeValueCompiled(targetBounds, targetEdge, op) + margin;
  const result = targetValue - getSourceEdgeOffsetCompiled(sourceBounds, sourceEdge, op);
  if (isHorizontalEdge(sourceEdge) || op.property === ConstraintProperty.X) {
    return { x: result };
  }
  return { y: result };
}

function applyCompiledFillX(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const leftMargin = getCompiledNumberArg(op.n0!, op, context);
  const rightMargin = getCompiledNumberArg(op.n1!, op, context);
  const leftBounds = resolveBoundsCompiled(fragment, op.leftRef!, op, context, node);
  const rightBounds = resolveBoundsCompiled(fragment, op.rightRef!, op, context, node);
  const x = getEdgeValueCompiled(leftBounds, op.leftEdge!, op) + leftMargin;
  const right = getEdgeValueCompiled(rightBounds, op.rightEdge!, op) - rightMargin;
  return { x: x, width: right - x };
}

function applyCompiledFillY(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const topMargin = getCompiledNumberArg(op.n0!, op, context);
  const bottomMargin = getCompiledNumberArg(op.n1!, op, context);
  const topBounds = resolveBoundsCompiled(fragment, op.topRef!, op, context, node);
  const bottomBounds = resolveBoundsCompiled(fragment, op.bottomRef!, op, context, node);
  const y = getEdgeValueCompiled(topBounds, op.topEdge!, op) + topMargin;
  const bottom = getEdgeValueCompiled(bottomBounds, op.bottomEdge!, op) - bottomMargin;
  return { y: y, height: bottom - y };
}

function applyCompiledInset(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const left = getCompiledNumberArg(op.n0!, op, context);
  const top = getCompiledNumberArg(op.n1!, op, context);
  const right = getCompiledNumberArg(op.n2!, op, context);
  const bottom = getCompiledNumberArg(op.n3!, op, context);
  const bounds = resolveBoundsCompiled(fragment, op.ref!, op, context, node);
  const x = bounds.x + left;
  const y = bounds.y + top;
  return { x: x, y: y, width: bounds.width - left - right, height: bounds.height - top - bottom };
}

function applyCompiledMatchSize(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const bounds = resolveBoundsCompiled(fragment, op.ref!, op, context, node);
  return { width: bounds.width, height: bounds.height };
}

function applyCompiledMatchFrame(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const left = getCompiledNumberArg(op.n0!, op, context);
  const top = getCompiledNumberArg(op.n1!, op, context);
  const right = getCompiledNumberArg(op.n2!, op, context);
  const bottom = getCompiledNumberArg(op.n3!, op, context);
  const bounds = resolveBoundsCompiled(fragment, op.ref!, op, context, node);
  const x = bounds.x + left;
  const y = bounds.y + top;
  return { x: x, y: y, width: bounds.width - left - right, height: bounds.height - top - bottom };
}

function applyCompiledFillFrame(
  fragment: IViewFragment,
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const leftMargin = getCompiledNumberArg(op.n0!, op, context);
  const topMargin = getCompiledNumberArg(op.n1!, op, context);
  const rightMargin = getCompiledNumberArg(op.n2!, op, context);
  const bottomMargin = getCompiledNumberArg(op.n3!, op, context);
  const leftBounds = resolveBoundsCompiled(fragment, op.leftRef!, op, context, node);
  const rightBounds = resolveBoundsCompiled(fragment, op.rightRef!, op, context, node);
  const topBounds = resolveBoundsCompiled(fragment, op.topRef!, op, context, node);
  const bottomBounds = resolveBoundsCompiled(fragment, op.bottomRef!, op, context, node);
  const x = leftBounds.x + leftMargin;
  const y = topBounds.y + topMargin;
  const right = rightBounds.x + rightBounds.width - rightMargin;
  const bottom = bottomBounds.y + bottomBounds.height - bottomMargin;
  return { x: x, y: y, width: right - x, height: bottom - y };
}

function applyCompiledAspectRatio(
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
): IConstraintWriteSet {
  const ratio = getCompiledNumberArg(op.n0!, op, context);
  if (ratio === 0) {
    throw new Error(`aspectRatio for view "${op.viewId}" cannot use ratio 0`);
  }
  const bounds = getNodeBounds(node, context);
  if (op.sourceDimension === ConstraintAspectRatioSourceDimension.Height) {
    if (bounds.height === 0) {
      throw new Error(`aspectRatio for view "${op.viewId}" cannot resolve width because height is 0`);
    }
    return { width: bounds.height * ratio };
  }
  if (bounds.width === 0) {
    throw new Error(`aspectRatio for view "${op.viewId}" cannot resolve height because width is 0`);
  }
  return { height: bounds.width / ratio };
}

function applyPin(
  fragment: IViewFragment,
  node: ISGNNode,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  pinCompiled?: ICompiledConstraintOps['pin'],
): IConstraintWriteSet {
  const sourceEdge = pinCompiled?.sourceEdge ?? getStringArg(rule, 1);
  const targetEdge = pinCompiled?.targetEdge ?? getStringArg(rule, 2);
  const margin = getNumberArg(rule, 3, context);
  const sourceBounds = getNodeBounds(node, context);
  const targetBounds = pinCompiled
    ? resolveBoundsCompiled(fragment, pinCompiled.targetRef, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 0), rule, context, node);
  const targetValue = getEdgeValue(targetBounds, targetEdge, rule) + margin;
  const result = targetValue - getSourceEdgeOffset(sourceBounds, sourceEdge, rule);

  if (isHorizontalEdge(sourceEdge) || rule.property === ConstraintProperty.X) {
    return { x: result };
  }
  return { y: result };
}

function applyFillX(
  fragment: IViewFragment,
  node: ISGNNode,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  fillXCompiled?: ICompiledConstraintOps['fillX'],
): IConstraintWriteSet {
  const leftEdge = fillXCompiled?.leftEdge ?? getStringArg(rule, 1);
  const rightEdge = fillXCompiled?.rightEdge ?? getStringArg(rule, 3);
  const leftMargin = getNumberArg(rule, 4, context);
  const rightMargin = getNumberArg(rule, 5, context);
  const leftBounds = fillXCompiled
    ? resolveBoundsCompiled(fragment, fillXCompiled.leftRef, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 0), rule, context, node);
  const rightBounds = fillXCompiled
    ? resolveBoundsCompiled(fragment, fillXCompiled.rightRef, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 2), rule, context, node);
  const x = getEdgeValue(leftBounds, leftEdge, rule) + leftMargin;
  const right = getEdgeValue(rightBounds, rightEdge, rule) - rightMargin;
  return { x: x, width: right - x };
}

function applyFillY(
  fragment: IViewFragment,
  node: ISGNNode,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  fillYCompiled?: ICompiledConstraintOps['fillY'],
): IConstraintWriteSet {
  const topEdge = fillYCompiled?.topEdge ?? getStringArg(rule, 1);
  const bottomEdge = fillYCompiled?.bottomEdge ?? getStringArg(rule, 3);
  const topMargin = getNumberArg(rule, 4, context);
  const bottomMargin = getNumberArg(rule, 5, context);
  const topBounds = fillYCompiled
    ? resolveBoundsCompiled(fragment, fillYCompiled.topRef, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 0), rule, context, node);
  const bottomBounds = fillYCompiled
    ? resolveBoundsCompiled(fragment, fillYCompiled.bottomRef, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 2), rule, context, node);
  const y = getEdgeValue(topBounds, topEdge, rule) + topMargin;
  const bottom = getEdgeValue(bottomBounds, bottomEdge, rule) - bottomMargin;
  return { y: y, height: bottom - y };
}

function applyInset(
  fragment: IViewFragment,
  node: ISGNNode,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  insetCompiled?: ICompiledConstraintOps['inset'],
): IConstraintWriteSet {
  const left = getNumberArg(rule, 1, context);
  const top = getNumberArg(rule, 2, context);
  const right = getNumberArg(rule, 3, context);
  const bottom = getNumberArg(rule, 4, context);
  const bounds = insetCompiled
    ? resolveBoundsCompiled(fragment, insetCompiled.ref, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 0), rule, context, node);
  const x = bounds.x + left;
  const y = bounds.y + top;
  return {
    x: x,
    y: y,
    width: bounds.width - left - right,
    height: bounds.height - top - bottom,
  };
}

function applyMatchSize(
  fragment: IViewFragment,
  node: ISGNNode,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  matchSizeCompiled?: ICompiledConstraintOps['matchSize'],
): IConstraintWriteSet {
  const bounds = matchSizeCompiled
    ? resolveBoundsCompiled(fragment, matchSizeCompiled.ref, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 0), rule, context, node);
  return {
    width: bounds.width,
    height: bounds.height,
  };
}

function applyMatchFrame(
  fragment: IViewFragment,
  node: ISGNNode,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  matchFrameCompiled?: ICompiledConstraintOps['matchFrame'],
): IConstraintWriteSet {
  const left = getOptionalNumberArg(rule, 1, 0, context);
  const top = getOptionalNumberArg(rule, 2, 0, context);
  const right = getOptionalNumberArg(rule, 3, 0, context);
  const bottom = getOptionalNumberArg(rule, 4, 0, context);
  const bounds = matchFrameCompiled
    ? resolveBoundsCompiled(fragment, matchFrameCompiled.ref, rule, context, node)
    : resolveBounds(fragment, getStringArg(rule, 0), rule, context, node);
  const x = bounds.x + left;
  const y = bounds.y + top;
  return {
    x: x,
    y: y,
    width: bounds.width - left - right,
    height: bounds.height - top - bottom,
  };
}

function applyAspectRatio(fragment: IViewFragment, node: ISGNNode, rule: IConstraintRule, context?: IFragmentConstraintContext): IConstraintWriteSet {
  const ratio = getNumberArg(rule, 0, context);
  if (ratio === 0) {
    throw new Error(`aspectRatio for view "${rule.viewId}" cannot use ratio 0`);
  }
  const sourceDimension = typeof rule.args[1] === 'string'
    ? rule.args[1] as string
    : ConstraintAspectRatioSourceDimension.Width;
  const bounds = getNodeBounds(node, context);

  if (sourceDimension === ConstraintAspectRatioSourceDimension.Height) {
    if (bounds.height === 0) {
      throw new Error(`aspectRatio for view "${rule.viewId}" cannot resolve width because height is 0`);
    }
    return { width: bounds.height * ratio };
  }
  if (bounds.width === 0) {
    throw new Error(`aspectRatio for view "${rule.viewId}" cannot resolve height because width is 0`);
  }
  return { height: bounds.width / ratio };
}

function resolveBounds(
  fragment: IViewFragment,
  ref: string,
  rule: IConstraintRule,
  context?: IFragmentConstraintContext,
  sourceNode?: ISGNNode,
): IConstraintBounds {
  return resolveBoundsCompiled(fragment, compileRefForBounds(ref), rule, context, sourceNode);
}

function resolveBoundsCompiled(
  fragment: IViewFragment,
  ref: ICompiledRef,
  rule: IConstraintRule | ICompactCompiledConstraintOp,
  context?: IFragmentConstraintContext,
  sourceNode?: ISGNNode,
): IConstraintBounds {
  if (ref.kind === 'cell') {
    return getCellBounds(fragment, context);
  }
  const node = getConstraintNodeById(fragment, ref.id, rule.fn, rule.viewId);
  if (sourceNode) {
    assertSameParent(sourceNode, node, rule, ref.id);
  }
  const bounds = getNodeBounds(node, context);
  bounds.node = node;
  return bounds;
}

function getConstraintNode(fragment: IViewFragment, id: string, rule: IConstraintRule): ISGNNode {
  return getConstraintNodeById(fragment, id, rule.fn, rule.viewId);
}

function getConstraintNodeById(fragment: IViewFragment, id: string, fn: string, viewId: string): ISGNNode {
  let node: ISGNNode | undefined = fragment.viewsById?.[id];
  if (node == undefined) {
    node = fragment.dataMapViewsById?.[id];
  }
  if (!node) {
    throw new Error(`Constraint "${fn}" on view "${viewId}" references missing view "${id}"`);
  }
  return node;
}

function getCellBounds(fragment: IViewFragment, context?: IFragmentConstraintContext): IConstraintBounds {
  const host = context?.host;
  let width = context?.cellWidth;
  let height = context?.cellHeight;
  let fragmentBounds: IConstraintBounds | undefined;

  // This runs in a Roku hot path. Keep the fallback chain explicit so HSC does
  // not emit expensive null-coalescing helper work per constrained fragment.
  if (width == undefined) {
    width = host?.getCellWidth?.();
    if (width == undefined) {
      width = host?.cellSize?.[0];
      if (width == undefined) {
        width = host?.width;
        if (width == undefined) {
          width = host?.calculatedWidth;
          if (width == undefined) {
            fragmentBounds = getNodeBounds(fragment.view, context);
            width = fragmentBounds.width;
          }
        }
      }
    }
  }

  if (height == undefined) {
    height = host?.getCellHeight?.();
    if (height == undefined) {
      height = host?.cellSize?.[1];
      if (height == undefined) {
        height = host?.height;
        if (height == undefined) {
          height = host?.calculatedHeight;
          if (height == undefined) {
            if (fragmentBounds == undefined) {
              fragmentBounds = getNodeBounds(fragment.view, context);
            }
            height = fragmentBounds.height;
          }
        }
      }
    }
  }

  return { x: 0, y: 0, width: numberOrZero(width), height: numberOrZero(height), node: fragment.view };
}

function getNodeBounds(node: ISGNNode, context?: IFragmentConstraintContext): IConstraintBounds {
  fragmentPerfNoteGetNodeBoundsCall();
  const id = (node as { id?: string }).id;
  const boundsCache = getBoundsCache(context);
  if (boundsCache != undefined && id) {
    const hit = boundsCache[id];
    if (hit) {
      fragmentPerfNoteGetNodeBoundsCacheHit();
      return {
        x: hit.x,
        y: hit.y,
        width: hit.width,
        height: hit.height,
        node: node,
      };
    }
  }

  fragmentPerfNoteGetNodeBoundsMiss();
  const visible = (node as { visible?: boolean }).visible;
  const measured = getMeasuredBounds(node);

  let result: IConstraintBounds;
  if (visible === false) {
    result = { x: measured.x, y: measured.y, width: 0, height: 0, node: node };
  } else {
    result = {
      x: measured.x,
      y: measured.y,
      width: numberOrZero(measured.width),
      height: numberOrZero(measured.height),
      node: node,
    };
  }

  if (boundsCache != undefined && id) {
    boundsCache[id] = {
      x: result.x,
      y: result.y,
      width: result.width,
      height: result.height,
    };
  }

  return result;
}

function getMeasuredBounds(node: ISGNNode): I2DRectangle {
  fragmentPerfNoteGetMeasuredBounds();
  const translation = (node as { translation?: [number, number] }).translation;
  const tx = numberOrZero(translation?.[0]);
  const ty = numberOrZero(translation?.[1]);

  const w = (node as { width?: number }).width;
  const h = (node as { height?: number }).height;
  if (typeof w === 'number' && w !== 0 && typeof h === 'number' && h !== 0) {
    return {
      x: tx,
      y: ty,
      width: w,
      height: h,
    };
  }

  // Prefer local + logical fields: web `WebSGGroup.boundingRect()` uses DOM client rects (CSS px) while
  // constraint `cell` bounds are design/logical px — mixing them breaks when __hs_dpi_scale ≠ 1 (e.g. phone presets).
  const localBounds = node.localBoundingRect?.();
  if (
    localBounds &&
    (localBounds.width !== 0 || localBounds.height !== 0 || localBounds.x !== 0 || localBounds.y !== 0)
  ) {
    return {
      x: tx,
      y: ty,
      width: numberOrZero(localBounds.width),
      height: numberOrZero(localBounds.height),
    };
  }

  if ((typeof w === 'number' && w !== 0) || (typeof h === 'number' && h !== 0)) {
    return {
      x: tx,
      y: ty,
      width: numberOrZero(w),
      height: numberOrZero(h),
    };
  }

  const bounds = node.boundingRect?.();
  if (bounds && (bounds.width !== 0 || bounds.height !== 0 || bounds.x !== 0 || bounds.y !== 0)) {
    return bounds;
  }

  return {
    x: tx,
    y: ty,
    width: 0,
    height: 0,
  };
}

function writeConstraintValues(
  node: ISGNNode,
  rule: IConstraintRule,
  values: IConstraintWriteSet,
  context?: IFragmentConstraintContext,
): void {
  let currentTranslation = (node as { translation?: [number, number] }).translation;
  if (currentTranslation == undefined) {
    currentTranslation = [0, 0];
  }

  let hasUpdate = false;
  delete reusableConstraintUpdate.translation;
  delete reusableConstraintUpdate.width;
  delete reusableConstraintUpdate.height;

  if (values.x !== undefined || values.y !== undefined) {
    reusableConstraintUpdate.translation = [
      values.x !== undefined ? clampConstraintPropertyValue(values.x, rule, ConstraintProperty.X) : currentTranslation[0],
      values.y !== undefined ? clampConstraintPropertyValue(values.y, rule, ConstraintProperty.Y) : currentTranslation[1],
    ];
    hasUpdate = true;
  }
  if (values.width !== undefined) {
    reusableConstraintUpdate.width = clampConstraintPropertyValue(values.width, rule, ConstraintProperty.Width);
    hasUpdate = true;
  }
  if (values.height !== undefined) {
    reusableConstraintUpdate.height = clampConstraintPropertyValue(values.height, rule, ConstraintProperty.Height);
    hasUpdate = true;
  }

  if (!hasUpdate) {
    return;
  }

  node.update(reusableConstraintUpdate, true);
  fragmentPerfNoteConstraintNodeUpdate();

  // Bounds memo must not survive geometry writes — later rules may read this node again.
  const id = (node as { id?: string }).id;
  const boundsCache = getBoundsCache(context);
  if (boundsCache != undefined && id) {
    delete boundsCache[id];
  }
}

function writeCompiledConstraintValues(
  node: ISGNNode,
  op: ICompactCompiledConstraintOp,
  values: IConstraintWriteSet,
  context?: IFragmentConstraintContext,
): void {
  let currentTranslation = (node as { translation?: [number, number] }).translation;
  if (currentTranslation == undefined) {
    currentTranslation = [0, 0];
  }

  let hasUpdate = false;
  delete reusableConstraintUpdate.translation;
  delete reusableConstraintUpdate.width;
  delete reusableConstraintUpdate.height;

  if (values.x !== undefined || values.y !== undefined) {
    reusableConstraintUpdate.translation = [
      values.x !== undefined ? clampCompiledConstraintPropertyValue(values.x, op.xMin, op.xMax) : currentTranslation[0],
      values.y !== undefined ? clampCompiledConstraintPropertyValue(values.y, op.yMin, op.yMax) : currentTranslation[1],
    ];
    hasUpdate = true;
  }
  if (values.width !== undefined) {
    reusableConstraintUpdate.width = clampCompiledConstraintPropertyValue(values.width, op.widthMin, op.widthMax);
    hasUpdate = true;
  }
  if (values.height !== undefined) {
    reusableConstraintUpdate.height = clampCompiledConstraintPropertyValue(values.height, op.heightMin, op.heightMax);
    hasUpdate = true;
  }

  if (!hasUpdate) {
    return;
  }

  node.update(reusableConstraintUpdate, true);
  fragmentPerfNoteConstraintNodeUpdate();

  const id = (node as { id?: string }).id;
  const boundsCache = getBoundsCache(context);
  if (boundsCache != undefined && id) {
    delete boundsCache[id];
  }
}

function clampConstraintPropertyValue(value: number, rule: IConstraintRule, property: ConstraintProperty): number {
  if (rule.property !== property) {
    return value;
  }
  const options = rule.options;
  if (options?.min !== undefined && value < options.min) {
    return options.min;
  }
  if (options?.max !== undefined && value > options.max) {
    return options.max;
  }
  return value;
}

function clampCompiledConstraintPropertyValue(value: number, min?: number, max?: number): number {
  if (min !== undefined && value < min) {
    return min;
  }
  if (max !== undefined && value > max) {
    return max;
  }
  return value;
}

function getEdgeValue(bounds: IConstraintBounds, edge: string, rule: IConstraintRule): number {
  if (edge === ConstraintEdge.Left || edge === ConstraintEdge.X) return bounds.x;
  if (edge === ConstraintEdge.Right) return bounds.x + bounds.width;
  if (edge === ConstraintEdge.Top || edge === ConstraintEdge.Y) return bounds.y;
  if (edge === ConstraintEdge.Bottom) return bounds.y + bounds.height;
  if (edge === ConstraintEdge.CenterX) return bounds.x + bounds.width / 2;
  if (edge === ConstraintEdge.CenterY) return bounds.y + bounds.height / 2;
  if (edge === ConstraintEdge.Width) return bounds.width;
  if (edge === ConstraintEdge.Height) return bounds.height;
  throw new Error(`Invalid constraint edge "${edge}" for view "${rule.viewId}"`);
}

function getEdgeValueCompiled(bounds: IConstraintBounds, edge: ConstraintEdge, op: ICompactCompiledConstraintOp): number {
  if (edge === ConstraintEdge.Left || edge === ConstraintEdge.X) return bounds.x;
  if (edge === ConstraintEdge.Right) return bounds.x + bounds.width;
  if (edge === ConstraintEdge.Top || edge === ConstraintEdge.Y) return bounds.y;
  if (edge === ConstraintEdge.Bottom) return bounds.y + bounds.height;
  if (edge === ConstraintEdge.CenterX) return bounds.x + bounds.width / 2;
  if (edge === ConstraintEdge.CenterY) return bounds.y + bounds.height / 2;
  if (edge === ConstraintEdge.Width) return bounds.width;
  if (edge === ConstraintEdge.Height) return bounds.height;
  throw new Error(`Invalid constraint edge "${edge}" for view "${op.viewId}"`);
}

function getSourceEdgeOffset(bounds: IConstraintBounds, edge: string, rule: IConstraintRule): number {
  if (edge === ConstraintEdge.Left || edge === ConstraintEdge.Top || edge === ConstraintEdge.X || edge === ConstraintEdge.Y) return 0;
  if (edge === ConstraintEdge.Right) return bounds.width;
  if (edge === ConstraintEdge.Bottom) return bounds.height;
  if (edge === ConstraintEdge.CenterX) return bounds.width / 2;
  if (edge === ConstraintEdge.CenterY) return bounds.height / 2;
  throw new Error(`Invalid source edge "${edge}" for view "${rule.viewId}"`);
}

function getSourceEdgeOffsetCompiled(bounds: IConstraintBounds, edge: ConstraintEdge, op: ICompactCompiledConstraintOp): number {
  if (edge === ConstraintEdge.Left || edge === ConstraintEdge.Top || edge === ConstraintEdge.X || edge === ConstraintEdge.Y) return 0;
  if (edge === ConstraintEdge.Right) return bounds.width;
  if (edge === ConstraintEdge.Bottom) return bounds.height;
  if (edge === ConstraintEdge.CenterX) return bounds.width / 2;
  if (edge === ConstraintEdge.CenterY) return bounds.height / 2;
  throw new Error(`Invalid source edge "${edge}" for view "${op.viewId}"`);
}

function assertSameParent(source: ISGNNode, target: ISGNNode, rule: IConstraintRule | ICompactCompiledConstraintOp, ref: string): void {
  const sourceParent = source.getParent?.();
  const targetParent = target.getParent?.();
  if (!sourceParent || !targetParent) {
    return;
  }
  const same = sourceParent.isSameNode(targetParent);
  if (!same) {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" references "${ref}" outside the same parent`);
  }
}

function getStringArg(rule: IConstraintRule, index: number): string {
  const value = rule.args[index];
  if (isComputedReference(value)) {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" does not allow computed arg ${index}`);
  }
  if (typeof value !== 'string') {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" expects string arg ${index}`);
  }
  return value;
}

function getNumberArg(rule: IConstraintRule, index: number, context?: IFragmentConstraintContext): number {
  const value = rule.args[index];
  if (isComputedReference(value)) {
    return resolveComputedNumberArg(value, context?.computed ?? {}, rule.viewId, rule.fn as string);
  }
  if (typeof value !== 'number') {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" expects number arg ${index}`);
  }
  return value;
}

function getCompiledNumberArg(arg: ICompiledConstraintNumberArg, op: ICompactCompiledConstraintOp, context?: IFragmentConstraintContext): number {
  if (typeof arg === 'number') {
    return arg;
  }
  const value = context?.computed?.[arg.computed];
  if (typeof value !== 'number') {
    throw new Error(`Constraint "${op.fn}" on view "${op.viewId}" computed arg "computed.${arg.computed}" did not resolve to a number`);
  }
  return value;
}

function getOptionalNumberArg(rule: IConstraintRule, index: number, defaultValue: number, context?: IFragmentConstraintContext): number {
  if (rule.args[index] === undefined) {
    return defaultValue;
  }
  return getNumberArg(rule, index, context);
}

function isHorizontalEdge(edge: string): boolean {
  return edge === ConstraintEdge.Left || edge === ConstraintEdge.Right || edge === ConstraintEdge.CenterX || edge === ConstraintEdge.X;
}

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && isFinite(value) ? value : 0;
}
