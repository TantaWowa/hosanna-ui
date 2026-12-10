/** Scene/design coordinates, including reserved regions. Never physical pixels. */
export interface HosannaDisplayRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type HosannaDisplaySizeClass = 'compact' | 'regular';

export interface HosannaReservedRegion {
  /** Stable identity, unique within a display observation. Array order has no meaning. */
  id: string;
  kind: 'division' | 'occlusion';
  frame: HosannaDisplayRect;
  active: boolean;
}

export interface HosannaHingeState {
  status: 'closed' | 'partially-open' | 'fully-open';
  /** Degrees, 0 closed and 180 flat. Optional if the host exposes only status. */
  angle?: number;
}

/**
 * Host observations for the active app window. This is not a device model or a
 * request to open another window. Missing data means the host does not expose it.
 * Layout consumes regions and size classes; hinge angle is for interactions.
 */
export interface HosannaDisplayEnvironment {
  displayId: string;
  horizontalSizeClass: HosannaDisplaySizeClass;
  verticalSizeClass: HosannaDisplaySizeClass;
  reservedRegions: HosannaReservedRegion[];
  hinge?: HosannaHingeState;
}

export function copyDisplayEnvironment(
  value: HosannaDisplayEnvironment | undefined,
): HosannaDisplayEnvironment | undefined {
  if (!value) return undefined;
  return {
    displayId: value.displayId,
    horizontalSizeClass: value.horizontalSizeClass,
    verticalSizeClass: value.verticalSizeClass,
    reservedRegions: value.reservedRegions.map(region => ({ ...region, frame: { ...region.frame } })),
    hinge: value.hinge ? { ...value.hinge } : undefined,
  };
}

export function equalDisplayEnvironments(
  first: HosannaDisplayEnvironment | undefined,
  second: HosannaDisplayEnvironment | undefined,
): boolean {
  return equalDisplayLayouts(first, second) && equalHingeStates(first?.hinge, second?.hinge);
}

export function equalHingeStates(first: HosannaHingeState | undefined, second: HosannaHingeState | undefined): boolean {
  return first?.status === second?.status && first?.angle === second?.angle;
}

/** Compares setup geometry without treating an angle-only input as a new setup. */
export function equalDisplayLayouts(
  first: HosannaDisplayEnvironment | undefined,
  second: HosannaDisplayEnvironment | undefined,
): boolean {
  if (!first) return !second;
  if (!second) return false;
  if (first.displayId !== second.displayId) return false;
  if (first.horizontalSizeClass !== second.horizontalSizeClass) return false;
  if (first.verticalSizeClass !== second.verticalSizeClass) return false;
  if (first.reservedRegions.length !== second.reservedRegions.length) return false;
  for (let i = 0; i < first.reservedRegions.length; i++) {
    const a = first.reservedRegions[i];
    let b: HosannaReservedRegion | undefined = undefined;
    for (let j = 0; j < second.reservedRegions.length; j++) {
      if (second.reservedRegions[j].id === a.id) {
        b = second.reservedRegions[j];
        break;
      }
    }
    if (!b) return false;
    if (a.kind !== b.kind || a.active !== b.active) return false;
    if (a.frame.x !== b.frame.x || a.frame.y !== b.frame.y) return false;
    if (a.frame.width !== b.frame.width || a.frame.height !== b.frame.height) return false;
  }
  return true;
}
