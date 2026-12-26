import { IROPerfetto } from '@hs-src/hosanna-bridge-core/brs-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { IHosannaDevice } from '@hs-src/hosanna-bridge-core/api';
import { inject, injectFlag } from '@hs-src/hosanna-bridge-core/decorators';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { safeParseInt } from '@hs-src/hosanna-ui/views/lib/utils';

export class PerfettoUtil {
  @inject({ eager: true }) private hosannaDevice!: IHosannaDevice;
  @injectFlag('perfetto') private perfettoFlags!: JsonData;

  private tracer?: IROPerfetto;
  private isEnabledCache?: boolean;
  private hasCheckedEnabled = false;
  /** Counter for generating unique flow IDs within the same second. */
  private flowIdCounter = 0;
  /** Last second timestamp used for flow ID generation. */
  private lastFlowIdSecond = 0;

  /**
   * Records an instant event (point in time).
   * @param name - Event name
   * @param params - Optional parameters object
   */
  instantEvent(name: string, params?: JsonData): void {
    if (!this.isEnabled()) {
      return;
    }

    const tracer = this.getTracer();
    if (tracer) {
      try {
        if (params !== undefined) {
          console.debug('[PerfettoUtil] instantEvent:', name, 'params:', JSON.stringify(params));
          tracer.instantEvent(name, params);
        } else {
          console.debug('[PerfettoUtil] instantEvent:', name);
          tracer.instantEvent(name);
        }
      } catch (error) {
        console.warn('[PerfettoUtil] instantEvent failed:', error);
      }
    }
  }

  /**
   * Begins a duration event.
   * @param name - Event name
   * @param params - Optional parameters object
   */
  beginEvent(name: string, params?: JsonData): void {
    if (!this.isEnabled()) {
      return;
    }

    const tracer = this.getTracer();
    if (tracer) {
      try {
        if (params !== undefined) {
          console.debug('[PerfettoUtil] beginEvent:', name, 'params:', JSON.stringify(params));
          tracer.beginEvent(name, params);
        } else {
          console.debug('[PerfettoUtil] beginEvent:', name);
          tracer.beginEvent(name);
        }
      } catch (error) {
        console.warn('[PerfettoUtil] beginEvent failed:', error);
      }
    }
  }

  /**
   * Ends the current duration event.
   */
  endEvent(): void {
    if (!this.isEnabled()) {
      return;
    }

    const tracer = this.getTracer();
    if (tracer) {
      try {
        console.debug('[PerfettoUtil] endEvent');
        tracer.endEvent();
      } catch (error) {
        console.warn('[PerfettoUtil] endEvent failed:', error);
      }
    }
  }

  /**
   * Creates a scoped event that automatically ends when the returned object is disposed.
   * @param name - Event name
   * @param params - Optional parameters object
   * @returns Scoped event object with end method, or null if not enabled
   */
  createScopedEvent(name: string, params?: JsonData): { end: () => void } | null {
    if (!this.isEnabled()) {
      return null;
    }

    const tracer = this.getTracer();
    if (tracer) {
      try {
        if (params !== undefined) {
          console.debug('[PerfettoUtil] createScopedEvent:', name, 'params:', JSON.stringify(params));
          const scopedEvent = tracer.createScopedEvent(name, params);
          if (scopedEvent) {
            // Preserve this binding by calling scopedEvent.end() directly, not extracting the method
            return {
              end: () => {
                try {
                  scopedEvent.end();
                } catch (error) {
                  console.warn('[PerfettoUtil] createScopedEvent.end() failed:', error);
                }
              },
            };
          }
          return scopedEvent;
        } else {
          console.debug('[PerfettoUtil] createScopedEvent:', name);
          const scopedEvent = tracer.createScopedEvent(name);
          if (scopedEvent) {
            // Preserve this binding by calling scopedEvent.end() directly, not extracting the method
            return {
              end: () => {
                try {
                  scopedEvent.end();
                } catch (error) {
                  console.warn('[PerfettoUtil] createScopedEvent.end() failed:', error);
                }
              },
            };
          }
          return scopedEvent;
        }
      } catch (error) {
        console.warn('[PerfettoUtil] createScopedEvent failed:', error);
        return null;
      }
    }
    return null;
  }

  /**
   * Records a flow event (for tracking async operations).
   * @param flowId - Unique flow identifier (must be > 0)
   * @param name - Event name
   */
  flowEvent(flowId: number, name: string): void {
    if (!this.isEnabled()) {
      return;
    }

    // Validate flowId
    if (flowId <= 0) {
      console.error(`[PerfettoUtil] flowEvent: Invalid flowId (${flowId}) for event: ${name} - flowId must be > 0`);
      return;
    }

    const tracer = this.getTracer();
    if (tracer) {
      try {
        console.debug(`[PerfettoUtil] flowEvent: flowId=${flowId}, name=${name}`);
        tracer.flowEvent(flowId, name);
      } catch (error) {
        console.warn('[PerfettoUtil] flowEvent failed:', error);
      }
    }
  }

  /**
   * Terminates a flow event.
   * @param flowId - Unique flow identifier (must be > 0)
   * @param name - Event name
   */
  terminateFlow(flowId: number, name: string): void {
    if (!this.isEnabled()) {
      return;
    }

    // Validate flowId
    if (flowId <= 0) {
      console.error(`[PerfettoUtil] terminateFlow: Invalid flowId (${flowId}) for event: ${name} - flowId must be > 0`);
      return;
    }

    const tracer = this.getTracer();
    if (tracer) {
      try {
        console.debug(`[PerfettoUtil] terminateFlow: flowId=${flowId}, name=${name}`);
        tracer.terminateFlow(flowId, name);
      } catch (error) {
        console.warn('[PerfettoUtil] terminateFlow failed:', error);
      }
    }
  }

  /**
   * Helper method for tracing player start.
   */
  tracePlayerStart(): void {
    this.instantEvent('player.start');
  }

  /**
   * Helper method for tracing data load operations.
   * @param operation - Operation name
   * @param params - Optional parameters
   */
  traceDataLoad(operation: string, params?: JsonData): void {
    const eventName = `data.load.${operation}`;
    this.instantEvent(eventName, params);
  }

  /**
   * Helper method for tracing render operations.
   * @param component - Component name
   * @param params - Optional parameters
   */
  traceRender(component: string, params?: JsonData): void {
    const eventName = `render.${component}`;
    this.instantEvent(eventName, params);
  }

  /**
   * Starts a playback flow tracking.
   * @param flowId - Unique flow identifier (must be > 0)
   * @param videoId - Optional video ID
   */
  startPlaybackFlow(flowId: number, videoId = ''): void {
    console.debug('========== PERFETTO PLAYBACK FLOW START ==========');
    console.debug(`  flowId: ${flowId}`);
    console.debug(`  videoId: ${videoId}`);

    if (!this.isEnabled()) {
      console.warn('[PerfettoUtil] startPlaybackFlow: Perfetto is not enabled');
      return;
    }
    if (flowId <= 0) {
      console.error(`[PerfettoUtil] startPlaybackFlow: Invalid flowId (${flowId}) - flowId must be > 0`);
      return;
    }

    this.flowEvent(flowId, 'video.playback.start');
    console.debug('==================================================');
  }

  /**
   * Ends a playback flow tracking.
   * @param flowId - Unique flow identifier (must be > 0)
   * @param reason - Reason for ending (default: "completed")
   */
  endPlaybackFlow(flowId: number, reason = 'completed'): void {
    console.debug('========== PERFETTO PLAYBACK FLOW END ==========');
    console.debug(`  flowId: ${flowId}`);
    console.debug(`  reason: ${reason}`);

    if (flowId <= 0) {
      console.error(`[PerfettoUtil] endPlaybackFlow: Invalid flowId (${flowId}) - flowId must be > 0`);
      return;
    }

    this.terminateFlow(flowId, `video.playback.${reason}`);
    console.debug('==================================================');
  }

  /**
   * Public getter for fast enabled check (cached after first call).
   * Use this for early exit optimization at call sites.
   * @returns True if enabled, false otherwise.
   */
  public get enabled(): boolean {
    return this.isEnabled();
  }

  /**
   * Checks if Perfetto is enabled (cached after first check for performance).
   * @returns True if enabled, false otherwise.
   * @private
   */
  private isEnabled(): boolean {
    // Return cached value if already checked
    if (this.hasCheckedEnabled) {
      return this.isEnabledCache || false;
    }

    try {
      if (!this.perfettoFlags) {
        this.isEnabledCache = false;
        this.hasCheckedEnabled = true;
        return false;
      }

      const enabled = this.perfettoFlags.enabled;
      if (typeof enabled !== 'boolean' || !enabled) {
        this.isEnabledCache = false;
        this.hasCheckedEnabled = true;
        return false;
      }

      // Check if OS version is 15.1 or higher (only once)
      if (!this.isOSVersionSupported()) {
        console.warn('[PerfettoUtil] Perfetto is not supported on this OS version');
        this.isEnabledCache = false;
        this.hasCheckedEnabled = true;
        return false;
      }

      this.isEnabledCache = true;
      this.hasCheckedEnabled = true;
      return true;
    } catch (error) {
      console.warn('[PerfettoUtil] Error checking if Perfetto is enabled:', error);
      this.isEnabledCache = false;
      this.hasCheckedEnabled = true;
      return false;
    }
  }

  /**
   * Checks if the OS version supports Perfetto (requires Roku OS 15.1+).
   * @returns True if supported, false otherwise.
   * @private
   */
  private isOSVersionSupported(): boolean {
    try {
      if (!this.hosannaDevice?.deviceInfo) {
        console.warn('[PerfettoUtil] Cannot determine OS version. Perfetto requires Roku OS 15.1+');
        return false;
      }

      const osVersion: { major?: string | number; minor?: string | number } | undefined = this.hosannaDevice.deviceInfo.GetOSVersion();
      if (!osVersion || typeof osVersion !== 'object') {
        console.warn('[PerfettoUtil] Cannot determine OS version. Perfetto requires Roku OS 15.1+');
        return false;
      }

      const major = typeof osVersion.major === 'string' ? safeParseInt(osVersion.major, 10) : osVersion.major;
      const minor = typeof osVersion.minor === 'string' ? safeParseInt(osVersion.minor, 10) : osVersion.minor;

      // Perfetto requires Roku OS 15.1 or higher
      // Check: major > 15 OR (major = 15 AND minor >= 1)
      if (major !== undefined && major > 15) {
        return true;
      } else if (major === 15 && minor !== undefined && minor >= 1) {
        return true;
      } else {
        console.warn(`[PerfettoUtil] Perfetto requires Roku OS 15.1+. Current version: ${major}.${minor}`);
        return false;
      }
    } catch {
      console.warn('[PerfettoUtil] Error checking OS version. Perfetto requires Roku OS 15.1+');
      return false;
    }
  }

  /**
   * Generates a unique flow ID with millisecond-level precision.
   * Uses a counter to ensure uniqueness within the same second since HsDate.now() only has second-level precision.
   * @returns A unique flow ID (always > 0)
   */
  generateFlowId(): number {
    const now = HsDate.now();
    const currentSecond = Math.floor(now / 1000);

    // Reset counter if we've moved to a new second
    if (currentSecond !== this.lastFlowIdSecond) {
      this.flowIdCounter = 0;
      this.lastFlowIdSecond = currentSecond;
    }

    // Increment counter and add to base timestamp to ensure uniqueness
    this.flowIdCounter++;
    // Use counter as milliseconds offset (max 999 to stay within same second)
    const millisecondOffset = Math.min(this.flowIdCounter, 999);

    // Return base timestamp + millisecond offset to ensure uniqueness
    // This ensures flow IDs are always unique even when multiple operations occur in the same second
    return now + millisecondOffset;
  }

  /**
   * Gets the Perfetto tracer instance, creating it if necessary.
   * @returns The tracer instance, or undefined if not available.
   * @private
   */
  private getTracer(): IROPerfetto | undefined {
    if (!this.isEnabled()) {
      return undefined;
    }

    if (!this.tracer) {
      try {
        this.tracer = CreateObject<IROPerfetto>('roPerfetto');
        if (!this.tracer) {
          console.warn('[PerfettoUtil] Failed to create roPerfetto instance. Perfetto requires Roku OS 15.1+');
          return undefined;
        }
      } catch (error) {
        console.warn('[PerfettoUtil] Failed to create roPerfetto instance:', error);
        return undefined;
      }
    }

    return this.tracer;
  }
}
