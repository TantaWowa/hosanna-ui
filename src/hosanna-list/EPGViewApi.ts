import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { ICollectionView } from './CollectionViewAPI';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

/**
 * Interface for EPG View that extends ICollectionView.
 * Provides access to EPG-specific overlays for time and channel display.
 */
export interface IEPGView extends ICollectionView {
  /** Overlay for time and time indicator image */
  timeOverlay: ISGNGroup;

  /** Overlay for channel name and channel logo */
  channelOverlay: ISGNGroup;

  /** Time header row instance */
  timeHeaderRow: BaseCollectionViewRow<BaseCollectionViewLayout>;

  /** Function to handle timeline x changed event */
  onTimelineXChanged(x: number): void;

  /** EPG start time in UTC seconds. Must be set by parent component to define the timeline origin. */
  epgStartTimeInSeconds: roLongInteger;
  /** Optional fragment containing the Now badge and line, moved by the EPG timeline. */
  nowIndicatorSettingsKey?: string;
  nowIndicatorData?: JsonData;
  timeOverlayBgColor: string;
  timeOverlayOpacity: number;
  /** Positive whole minutes; invalid or omitted values use 30 minutes. */
  timeHeaderIntervalMinutes?: number;
  /** Explicit format settings label exact timestamps; omitted settings preserve legacy rounding. */
  timeHeaderUse24Hours?: boolean;
}


export interface IEPGProgramItem {
  id: string;
  title?: string;
  newLabelUri: string;
  isContentVisible: boolean;
  isNewLabelVisible: boolean;
  status: string;
  startSec: roLongInteger;
  originalStartSec: roLongInteger;
  endSec: roLongInteger;
  backgroundUri: string;
  imageUrl?: string;
}

export interface IChannel {
  id: string;
  label: string;
  programs: IEPGProgramItem[];
}

export interface IEPGTimeHeaderItem {
  id: string;
  text: string;
}
