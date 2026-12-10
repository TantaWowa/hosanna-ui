import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { ISGNNode, ISGNTask, TaskControl } from './sg-api';

/**
 * `ISGNYBPluginGeneric` defines a generic interface for SGN plugins.
 * It includes properties for managing video players, events, options, logging, and monitoring.
 */
export interface ISGNYBPluginGeneric extends ISGNTask {
  /**
   * The video player node associated with the plugin.
   */
  videoplayer?: ISGNNode;

  /**
   * The event data associated with the plugin.
   */
  event?: JsonData;

  /**
   * Configuration options for the plugin.
   */
  options?: JsonData;

  /**
   * Data for updating the video player.
   */
  updateplayer?: JsonData;

  /**
   * Indicates whether logging is enabled for the plugin.
   */
  logging?: boolean;

  /**
   * Data for handling ad events.
   */
  adevent?: JsonData;

  /**
   * Data for handling IMA ad events.
   */
  imaadevent?: JsonData;

  /**
   * Session data associated with the plugin.
   */
  session?: JsonData;

  /**
   * Data for product analytics.
   */
  productAnalytics?: JsonData;

  /**
   * The ping time interval for monitoring, in milliseconds.
   */
  pingTime?: number;

  /**
   * Indicates whether monitoring is enabled for the plugin.
   */
  monitoring?: boolean;

  /**
   * Control mechanism for the beat timer (start/stop).
   */
  beatTimerControl?: string;
}

/**
 * `ISGNYBPluginRokuVideo` extends `ISGNYBPluginGeneric` to include properties specific to Roku video plugins.
 * It adds support for task state and task control.
 */
export interface ISGNYBPluginRokuVideo extends ISGNYBPluginGeneric {
  /**
   * The current state of the task.
   */
  taskState?: string;

  /**
   * The control mechanism for the task.
   */
  control?: TaskControl;
}