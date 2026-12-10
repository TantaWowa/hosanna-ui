import { blendColors, colorToHex, colorToRgba } from '@hs-src/hosanna-bridge-core/color';
import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { JsonData } from '../async/AsyncApi';
import type { IFragmentFocusAnimation, IFragmentStyle, IViewFragment } from '../views/lib/AppConfig';
import { ViewStatus } from '../hosanna-api';
import { interpolatePoint, isHexColor } from './animation-utils';

type Endpoint = number | number[] | string;

enum FieldKind { Scalar, Vector, Color }

interface EndpointPair {
  start: Endpoint;
  target: Endpoint;
  startColor?: number;
  targetColor?: number;
}

interface FragmentFocusStyleTrack {
  progress: IFragmentFocusAnimation['progress'];
  kind: FieldKind;
  node: ISGNNode;
  field: string;
  normal: EndpointPair;
  selected?: EndpointPair;
  focusSelected?: EndpointPair;
  focusFootprint?: EndpointPair;
}

export interface FragmentFocusStyleTracks {
  // Lifecycle writes follow declaration order, including overlapping descriptors.
  all: FragmentFocusStyleTrack[];
  focusPercent: FragmentFocusStyleTrack[];
  rowFocusPercent: FragmentFocusStyleTrack[];
}

function compilePair(start: Endpoint, target: Endpoint): EndpointPair {
  if (typeof start === 'string') {
    return { start, target, startColor: colorToRgba(start), targetColor: colorToRgba(target as string) };
  }
  return { start, target };
}

function isEndpoint(field: string, value: unknown): value is Endpoint {
  if (field === 'opacity' || field === 'width') return typeof value === 'number' && Number.isFinite(value);
  if (field === 'scale' || field === 'translation') {
    return Array.isArray(value) && value.length === 2
      && typeof value[0] === 'number' && Number.isFinite(value[0])
      && typeof value[1] === 'number' && Number.isFinite(value[1]);
  }
  if (field === 'color' || field === 'blendColor') {
    return isHexColor(value) && value.startsWith('#');
  }
  return false;
}

/** Resolve static endpoints and nodes once per fragment, outside the focus tick. */
export function compileFragmentFocusStyle(style: IFragmentStyle, nodes: Record<string, ISGNNode>): FragmentFocusStyleTracks {
  const tracks: FragmentFocusStyleTracks = { all: [], focusPercent: [], rowFocusPercent: [] };
  const descriptors = Array.isArray(style.animated) ? style.animated : [style.animated];
  for (const descriptor of descriptors) {
    if (!descriptor || (descriptor.progress !== 'focusPercent' && descriptor.progress !== 'rowFocusPercent')) continue;
    for (const id in descriptor.properties) {
      const node = nodes[id];
      const fields = descriptor.properties[id];
      if (!node || !Array.isArray(fields)) continue;
      const normal = style.views.normal?.[id] as JsonData | undefined;
      const focused = style.views.focused?.[id] as JsonData | undefined;
      const footprint = style.views.focusFootprint?.[id] as JsonData | undefined;
      const selected = style.views.selected?.[id] as JsonData | undefined;
      const focusSelected = style.views.focusSelected?.[id] as JsonData | undefined;
      for (const field of fields) {
        if (__ROKU__) {
          // The shape status resolver owns Poster offsets and the matching load dimensions.
          if ((field === 'width' || field === 'translation') && (style as unknown as JsonData).hsShapeGeometryById?.[id]) continue;
        }
        const from = normal?.[field];
        const target = focused?.[field];
        if (!isEndpoint(field, from) || !isEndpoint(field, target)) continue;
        const selectedFrom = selected?.[field];
        const selectedTo = focusSelected?.[field];
        const normalPair = compilePair(from, target);
        const hasSelectedFrom = isEndpoint(field, selectedFrom);
        const hasSelectedTo = isEndpoint(field, selectedTo);
        let selectedPair = normalPair;
        if (hasSelectedFrom || hasSelectedTo) {
          selectedPair = compilePair(hasSelectedFrom ? selectedFrom : from, hasSelectedTo ? selectedTo : target);
        }
        let kind = FieldKind.Scalar;
        if (typeof from === 'string') kind = FieldKind.Color;
        else if (Array.isArray(from)) kind = FieldKind.Vector;
        const footprintFrom = footprint?.[field];
        let footprintPair: EndpointPair | undefined = normalPair;
        if (footprintFrom !== undefined) {
          // Leave a computed footprint override to the status resolver.
          footprintPair = isEndpoint(field, footprintFrom) ? compilePair(footprintFrom, target) : undefined;
        }
        // A nonliteral value belongs to the status resolver while that status is active.
        const track = {
          progress: descriptor.progress, node, field, kind, normal: normalPair,
          selected: selectedFrom === undefined || hasSelectedFrom ? selectedPair : undefined,
          focusSelected: selectedTo === undefined || hasSelectedTo ? selectedPair : undefined,
          focusFootprint: footprintPair,
        };
        tracks.all.push(track);
        tracks[descriptor.progress].push(track);
      }
    }
  }
  return tracks;
}

export function statusOverridesFragmentFocusStyle(status: ViewStatus): boolean {
  return status === ViewStatus.Disabled || status === ViewStatus.Error || status === ViewStatus.Interacted;
}

function applyTracks(tracks: FragmentFocusStyleTrack[], fragment: IViewFragment, status: ViewStatus, percent?: number): void {
  if (statusOverridesFragmentFocusStyle(status)) return;
  let pairKey: 'normal' | 'selected' | 'focusSelected' | 'focusFootprint' = 'normal';
  if (status === ViewStatus.Selected) pairKey = 'selected';
  else if (status === ViewStatus.FocusSelected) pairKey = 'focusSelected';
  else if (status === ViewStatus.FocusFootprint) pairKey = 'focusFootprint';
  for (const track of tracks) {
    const pair = track[pairKey];
    if (pair === undefined) continue;
    let fraction = percent;
    if (fraction === undefined) {
      fraction = fragment[track.progress] ?? (status === ViewStatus.Focused || status === ViewStatus.FocusSelected ? 1 : 0);
    }
    const start = pair.start;
    let value: Endpoint;
    if (fraction <= 0) value = start;
    else if (fraction >= 1) value = pair.target;
    else if (track.kind === FieldKind.Scalar) value = (start as number) + ((pair.target as number) - (start as number)) * fraction;
    else if (track.kind === FieldKind.Color) value = colorToHex(blendColors(pair.startColor!, pair.targetColor!, fraction));
    else value = interpolatePoint(start as number[], pair.target as number[], fraction);
    (track.node as JsonData)[track.field] = value;
  }
}

export function applyFragmentFocusStyle(fragment: IViewFragment, percent?: number, status = fragment.viewStatus): void {
  if (fragment.focusStyleTracks) applyTracks(fragment.focusStyleTracks.all, fragment, status, percent);
}

export function applyFragmentItemFocusStyle(fragment: IViewFragment, percent: number): void {
  applyTracks(fragment.focusStyleTracks!.focusPercent, fragment, fragment.viewStatus, percent);
}

export function applyFragmentRowFocusStyle(fragment: IViewFragment, percent: number): void {
  applyTracks(fragment.focusStyleTracks!.rowFocusPercent, fragment, fragment.viewStatus, percent);
}
