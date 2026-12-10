import { equalDisplayLayouts, equalHingeStates, type HosannaHingeState } from '@hs-src/hosanna-bridge-core/display-api';
import type { HosannaDeviceMetricsChangeEvent } from './device-metrics-api';

export const HOSANNA_DISPLAY_SETUP_DID_CHANGE_NOTIFICATION = 'HosannaDisplaySetupDidChange';
export const HOSANNA_HINGE_DID_CHANGE_NOTIFICATION = 'HosannaHingeDidChange';

/** Delivered after device metrics are updated, including appearance/loss of display observations. */
export type HosannaDisplaySetupChangeEvent = HosannaDeviceMetricsChangeEvent;

export interface HosannaHingeChangeEvent {
  previous?: HosannaHingeState;
  current?: HosannaHingeState;
  displayId?: string;
  source: HosannaDeviceMetricsChangeEvent['source'];
}

/** Native and emulated metrics use this same notification contract. Identical observations are silent. */
export function getDisplayChangeNotifications(event: HosannaDeviceMetricsChangeEvent): {
  setup?: HosannaDisplaySetupChangeEvent;
  hinge?: HosannaHingeChangeEvent;
} {
  const previous = event.previous;
  const current = event.current;
  const hasEnvironment = previous.displayEnvironment !== undefined || current.displayEnvironment !== undefined;
  let setupChanged = !equalDisplayLayouts(previous.displayEnvironment, current.displayEnvironment);
  if (previous.designWidth !== current.designWidth || previous.designHeight !== current.designHeight) setupChanged = true;
  if (previous.viewportWidth !== current.viewportWidth || previous.viewportHeight !== current.viewportHeight) setupChanged = true;
  if (previous.safeAreaTop !== current.safeAreaTop || previous.safeAreaRight !== current.safeAreaRight) setupChanged = true;
  if (previous.safeAreaBottom !== current.safeAreaBottom || previous.safeAreaLeft !== current.safeAreaLeft) setupChanged = true;
  const oldHinge = previous.displayEnvironment?.hinge;
  const newHinge = current.displayEnvironment?.hinge;
  return {
    setup: hasEnvironment && setupChanged ? event : undefined,
    hinge: equalHingeStates(oldHinge, newHinge) ? undefined : {
      previous: oldHinge ? { ...oldHinge } : undefined,
      current: newHinge ? { ...newHinge } : undefined,
      displayId: current.displayEnvironment?.displayId,
      source: event.source,
    },
  };
}
