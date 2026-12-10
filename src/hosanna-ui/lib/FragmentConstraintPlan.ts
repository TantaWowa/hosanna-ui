import { isComputedReference } from './FragmentComputed';
import {
  CompiledConstraintOpKind,
  ConstraintAspectRatioSourceDimension,
  ConstraintEdge,
  ConstraintFunctionName,
  ConstraintProperty,
  ICompactCompiledConstraintOp,
  ICompiledConstraintOps,
  ICompiledConstraintPlan,
  ICompiledConstraintNumberArg,
  ICompiledRef,
  IConstraintRule,
} from '../views/lib/AppConfig';

const CELL_REF = 'cell';

function compileStringArg(rule: IConstraintRule, index: number): string {
  const value = rule.args[index];
  if (isComputedReference(value)) {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" does not allow computed arg ${index}`);
  }
  if (typeof value !== 'string') {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" expects string arg ${index}`);
  }
  return value;
}

/** Parses a constraint anchor string once (`cell`, `poster`, `poster.edge`). */
export function compileRefForBounds(ref: string): ICompiledRef {
  const dotIndex = ref.indexOf('.');
  const id = dotIndex < 0 ? ref : ref.slice(0, dotIndex);
  if (id === CELL_REF) {
    return { kind: 'cell' };
  }
  return { kind: 'view', id };
}

function compileEdgeArg(rule: IConstraintRule, index: number): ConstraintEdge {
  const edge = compileStringArg(rule, index) as ConstraintEdge;
  if (
    edge !== ConstraintEdge.Left &&
    edge !== ConstraintEdge.Right &&
    edge !== ConstraintEdge.Top &&
    edge !== ConstraintEdge.Bottom &&
    edge !== ConstraintEdge.CenterX &&
    edge !== ConstraintEdge.CenterY &&
    edge !== ConstraintEdge.Width &&
    edge !== ConstraintEdge.Height &&
    edge !== ConstraintEdge.X &&
    edge !== ConstraintEdge.Y
  ) {
    throw new Error(`Invalid constraint edge "${edge}" for view "${rule.viewId}"`);
  }
  return edge;
}

function compileSourceEdgeArg(rule: IConstraintRule, index: number): ConstraintEdge {
  const edge = compileEdgeArg(rule, index);
  if (edge === ConstraintEdge.Width || edge === ConstraintEdge.Height) {
    throw new Error(`Invalid source edge "${edge}" for view "${rule.viewId}"`);
  }
  return edge;
}

function compileNumberArg(rule: IConstraintRule, index: number): ICompiledConstraintNumberArg {
  const value = rule.args[index];
  if (isComputedReference(value)) {
    return { computed: value.slice('computed.'.length) };
  }
  if (typeof value !== 'number') {
    throw new Error(`Constraint "${rule.fn}" on view "${rule.viewId}" expects number arg ${index}`);
  }
  return value;
}

function compileOptionalNumberArg(rule: IConstraintRule, index: number, defaultValue: number): ICompiledConstraintNumberArg {
  if (rule.args[index] === undefined) {
    return defaultValue;
  }
  return compileNumberArg(rule, index);
}

function applyCompiledClamps(op: ICompactCompiledConstraintOp, rule: IConstraintRule): void {
  const options = rule.options;
  if (!options) {
    return;
  }
  if (rule.property === ConstraintProperty.X) {
    op.xMin = options.min;
    op.xMax = options.max;
  } else if (rule.property === ConstraintProperty.Y) {
    op.yMin = options.min;
    op.yMax = options.max;
  } else if (rule.property === ConstraintProperty.Width) {
    op.widthMin = options.min;
    op.widthMax = options.max;
  } else if (rule.property === ConstraintProperty.Height) {
    op.heightMin = options.min;
    op.heightMax = options.max;
  }
}

function compileCompactRule(rule: IConstraintRule): ICompactCompiledConstraintOp {
  const fn = rule.fn as string;
  let op: ICompactCompiledConstraintOp;
  if (fn === ConstraintFunctionName.Pin) {
    op = {
      kind: 1 as CompiledConstraintOpKind.Pin,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      targetRef: compileRefForBounds(compileStringArg(rule, 0)),
      sourceEdge: compileSourceEdgeArg(rule, 1),
      targetEdge: compileEdgeArg(rule, 2),
      n0: compileNumberArg(rule, 3),
    };
  } else if (fn === ConstraintFunctionName.FillX) {
    op = {
      kind: 2 as CompiledConstraintOpKind.FillX,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      leftRef: compileRefForBounds(compileStringArg(rule, 0)),
      leftEdge: compileEdgeArg(rule, 1),
      rightRef: compileRefForBounds(compileStringArg(rule, 2)),
      rightEdge: compileEdgeArg(rule, 3),
      n0: compileNumberArg(rule, 4),
      n1: compileNumberArg(rule, 5),
    };
  } else if (fn === ConstraintFunctionName.FillY) {
    op = {
      kind: 3 as CompiledConstraintOpKind.FillY,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      topRef: compileRefForBounds(compileStringArg(rule, 0)),
      topEdge: compileEdgeArg(rule, 1),
      bottomRef: compileRefForBounds(compileStringArg(rule, 2)),
      bottomEdge: compileEdgeArg(rule, 3),
      n0: compileNumberArg(rule, 4),
      n1: compileNumberArg(rule, 5),
    };
  } else if (fn === ConstraintFunctionName.Inset) {
    op = {
      kind: 4 as CompiledConstraintOpKind.Inset,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      ref: compileRefForBounds(compileStringArg(rule, 0)),
      n0: compileNumberArg(rule, 1),
      n1: compileNumberArg(rule, 2),
      n2: compileNumberArg(rule, 3),
      n3: compileNumberArg(rule, 4),
    };
  } else if (fn === ConstraintFunctionName.MatchSize) {
    op = {
      kind: 6 as CompiledConstraintOpKind.MatchSize,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      ref: compileRefForBounds(compileStringArg(rule, 0)),
    };
  } else if (fn === ConstraintFunctionName.MatchFrame) {
    op = {
      kind: 7 as CompiledConstraintOpKind.MatchFrame,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      ref: compileRefForBounds(compileStringArg(rule, 0)),
      n0: compileOptionalNumberArg(rule, 1, 0),
      n1: compileOptionalNumberArg(rule, 2, 0),
      n2: compileOptionalNumberArg(rule, 3, 0),
      n3: compileOptionalNumberArg(rule, 4, 0),
    };
  } else if (fn === ConstraintFunctionName.AspectRatio) {
    op = {
      kind: 5 as CompiledConstraintOpKind.AspectRatio,
      viewId: rule.viewId,
      fn: rule.fn,
      property: rule.property,
      n0: compileNumberArg(rule, 0),
      sourceDimension: typeof rule.args[1] === 'string'
        ? rule.args[1] as ConstraintAspectRatioSourceDimension
        : ConstraintAspectRatioSourceDimension.Width,
    };
  } else {
    throw new Error(`Unknown constraint function "${fn}" for view "${rule.viewId}"`);
  }
  applyCompiledClamps(op, rule);
  return op;
}

function isSameCompiledRef(a: ICompiledRef | undefined, b: ICompiledRef | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) {
    return false;
  }
  return a.kind === 'cell' || a.id === (b as { id: string }).id;
}

function canFuseFillFrame(x: ICompactCompiledConstraintOp, y: ICompactCompiledConstraintOp): boolean {
  if (x.kind !== CompiledConstraintOpKind.FillX) return false;
  if (y.kind !== CompiledConstraintOpKind.FillY) return false;
  if (x.viewId !== y.viewId) return false;
  if (x.property !== ConstraintProperty.Width) return false;
  if (y.property !== ConstraintProperty.Height) return false;
  if (!isSameCompiledRef(x.leftRef, y.topRef)) return false;
  if (!isSameCompiledRef(x.rightRef, y.bottomRef)) return false;
  if (x.leftEdge !== ConstraintEdge.Left) return false;
  if (x.rightEdge !== ConstraintEdge.Right) return false;
  if (y.topEdge !== ConstraintEdge.Top) return false;
  if (y.bottomEdge !== ConstraintEdge.Bottom) return false;
  return true;
}

function fuseFillFrame(x: ICompactCompiledConstraintOp, y: ICompactCompiledConstraintOp): ICompactCompiledConstraintOp {
  let sameFrameRef = false;
  if (isSameCompiledRef(x.leftRef, x.rightRef) && isSameCompiledRef(x.leftRef, y.topRef)) {
    sameFrameRef = isSameCompiledRef(x.leftRef, y.bottomRef);
  }
  if (sameFrameRef) {
    return {
      kind: 7 as CompiledConstraintOpKind.MatchFrame,
      viewId: x.viewId,
      fn: ConstraintFunctionName.MatchFrame,
      property: ConstraintProperty.X,
      ref: x.leftRef,
      n0: x.n0,
      n1: y.n0,
      n2: x.n1,
      n3: y.n1,
      xMin: x.xMin,
      xMax: x.xMax,
      widthMin: x.widthMin,
      widthMax: x.widthMax,
      yMin: y.yMin,
      yMax: y.yMax,
      heightMin: y.heightMin,
      heightMax: y.heightMax,
    };
  }
  return {
    kind: 8 as CompiledConstraintOpKind.FillFrame,
    viewId: x.viewId,
    fn: ConstraintFunctionName.MatchFrame,
    property: ConstraintProperty.X,
    leftRef: x.leftRef,
    rightRef: x.rightRef,
    topRef: y.topRef,
    bottomRef: y.bottomRef,
    n0: x.n0,
    n1: y.n0,
    n2: x.n1,
    n3: y.n1,
    xMin: x.xMin,
    xMax: x.xMax,
    widthMin: x.widthMin,
    widthMax: x.widthMax,
    yMin: y.yMin,
    yMax: y.yMax,
    heightMin: y.heightMin,
    heightMax: y.heightMax,
  };
}

function compileCompactPlan(constraints: IConstraintRule[]): ICompactCompiledConstraintOp[] {
  const ops: ICompactCompiledConstraintOp[] = [];
  let pending: ICompactCompiledConstraintOp | undefined;
  for (let i = 0; i < constraints.length; i++) {
    const op = pending ?? compileCompactRule(constraints[i]);
    pending = undefined;
    if (i + 1 < constraints.length) {
      const following = compileCompactRule(constraints[i + 1]);
      if (canFuseFillFrame(op, following)) {
        ops.push(fuseFillFrame(op, following));
        i++;
        continue;
      }
      pending = following;
    }
    ops.push(op);
  }
  return ops;
}

function compileOneRule(rule: IConstraintRule): ICompiledConstraintOps {
  const fn = rule.fn as string;
  if (fn === ConstraintFunctionName.Pin) {
    return {
      pin: {
        targetRef: compileRefForBounds(compileStringArg(rule, 0)),
        sourceEdge: compileEdgeArg(rule, 1),
        targetEdge: compileEdgeArg(rule, 2),
      },
    };
  }
  if (fn === ConstraintFunctionName.FillX) {
    return {
      fillX: {
        leftRef: compileRefForBounds(compileStringArg(rule, 0)),
        rightRef: compileRefForBounds(compileStringArg(rule, 2)),
        leftEdge: compileEdgeArg(rule, 1),
        rightEdge: compileEdgeArg(rule, 3),
      },
    };
  }
  if (fn === ConstraintFunctionName.FillY) {
    return {
      fillY: {
        topRef: compileRefForBounds(compileStringArg(rule, 0)),
        bottomRef: compileRefForBounds(compileStringArg(rule, 2)),
        topEdge: compileEdgeArg(rule, 1),
        bottomEdge: compileEdgeArg(rule, 3),
      },
    };
  }
  if (fn === ConstraintFunctionName.Inset) {
    return {
      inset: { ref: compileRefForBounds(compileStringArg(rule, 0)) },
    };
  }
  if (fn === ConstraintFunctionName.MatchSize) {
    return {
      matchSize: { ref: compileRefForBounds(compileStringArg(rule, 0)) },
    };
  }
  if (fn === ConstraintFunctionName.MatchFrame) {
    return {
      matchFrame: { ref: compileRefForBounds(compileStringArg(rule, 0)) },
    };
  }
  if (fn === ConstraintFunctionName.AspectRatio) {
    return {};
  }
  throw new Error(`Unknown constraint function "${fn}" for view "${rule.viewId}"`);
}

/**
 * Compile constraint rules once when the fragment is created (same semantics as runtime parsing).
 * {@link applyFragmentConstraints} uses {@link ICompiledConstraintPlan} when present.
 */
export function compileConstraintPlan(constraints: IConstraintRule[]): ICompiledConstraintPlan {
  const ops: ICompiledConstraintOps[] = [];
  for (let i = 0; i < constraints.length; i++) {
    ops.push(compileOneRule(constraints[i]));
  }
  return { ops, compactOps: compileCompactPlan(constraints) };
}
