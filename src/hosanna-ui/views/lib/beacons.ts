import type { ISGNScene } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

export enum BeaconType {
  AppLaunchComplete = 'AppLaunchComplete',
  AppDialogInitiate = 'AppDialogInitiate',
  AppDialogComplete = 'AppDialogComplete',
  EPGLaunchInitiate = 'EPGLaunchInitiate',
  EPGLaunchComplete = 'EPGLaunchComplete',
}

const firedBeacons: Record<string, true> = {};

export function fireSignalBeacon(beaconType: BeaconType): void {
  const platform = AppUtils.getPlatform();
  let needToStoreFiredBeacon = false;

  if (platform === 'roku') {
    console.info(`ASKED TO FIRE BEACON : '${beaconType}'`);
    const scene: ISGNScene = GetGlobalAA().scene;
    switch (beaconType) {
      case BeaconType.AppLaunchComplete:

        if (Object.keys(firedBeacons).includes(BeaconType.AppLaunchComplete)) {
          console.warn(`Attempted to fire beacon "${beaconType}" multiple times. Ignoring subsequent calls.`);
          return;
        }

        scene.signalBeacon('AppLaunchComplete');
        needToStoreFiredBeacon = true;
        break;

      case BeaconType.AppDialogInitiate:
        if (Object.keys(firedBeacons).includes(BeaconType.AppDialogInitiate)) {
          console.warn(`Attempted to fire beacon "${BeaconType.AppDialogInitiate}" multiple times. Ignoring subsequent calls.`);
        } else {
          scene.signalBeacon('AppDialogInitiate');
          needToStoreFiredBeacon = true;
        }
        break;

      case BeaconType.AppDialogComplete:
        if (Object.keys(firedBeacons).includes(BeaconType.AppDialogInitiate)) {
          scene.signalBeacon('AppDialogComplete');
          delete firedBeacons[BeaconType.AppDialogInitiate];
        } else {
          console.warn(`Attempted to fire beacon "${BeaconType.AppDialogComplete}" without initiating it first. Ignoring.`);
        }
        break;

      case BeaconType.EPGLaunchInitiate:
        scene.signalBeacon('EPGLaunchInitiate');
        needToStoreFiredBeacon = true;
        break;

      case BeaconType.EPGLaunchComplete:
        scene.signalBeacon('EPGLaunchComplete');
        needToStoreFiredBeacon = true;
        break;

      default:
        console.warn(`Unknown beacon type: "${beaconType}". Unable to signal this beacon.`)
        break;
    }

    if (needToStoreFiredBeacon) {
      firedBeacons[beaconType] = true;
    }
  }
}
