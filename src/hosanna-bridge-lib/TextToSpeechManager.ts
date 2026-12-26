import { IROAudioGuide } from '@hs-src/hosanna-bridge-core/brs-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import {
  IAudioGuideItem,
  ISystemTextToSpeechEventData,
  ISystemEvent,
  SystemEventType,
  TextToSpeechEventType,
} from '@hs-src/hosanna-ui/hosanna-api';
import { IHosannaDevice, PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { RemoteDebugClient } from '@hs-src/hosanna-ui/lib/debugger/RemoteDebugClient';
import { RemoteDebugCommand } from '@hs-src/hosanna-ui/lib/debugger/remote-debug-types';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

export class TextToSpeechManager {
  @inject({ eager: true }) private hosannaDevice!: IHosannaDevice;

  private queue: IAudioGuideItem[] = [];
  private currentItem?: IAudioGuideItem;
  private nativeAudioGuide: IROAudioGuide;
  private isEnabled = false;
  private lastSpokenText = '';

  constructor() {
    this.nativeAudioGuide = CreateObject<IROAudioGuide>('roAudioGuide');
    // Guard against early-construction races where injection hasn't resolved yet
    try {
      const device = (this as unknown as { hosannaDevice?: IHosannaDevice }).hosannaDevice;
      this.isEnabled = !!(device && device.deviceInfo.IsAudioGuideEnabled());
    } catch {
      this.isEnabled = false;
    }
    console.info('[TextToSpeechManager] Initialized with enabled state:', this.isEnabled);
  }

  /**
   * Returns whether the audio guide is enabled.
   * @returns {boolean} True if enabled, false otherwise.
   */
  getEnabled(): boolean {
    return this.isEnabled;
  }

  /**
   * Enables or disables the audio guide.
   * @param value - True to enable, false to disable.
   */
  setEnabled(value: boolean): void {
    this.isEnabled = value;
    console.info('[TextToSpeechManager] Audio guide enabled state changed:', this.isEnabled, ' Everything needs flushing now.');
    this.flush(9999);
    this.setCurrentItem(undefined);
    this.queue = [];
    this.nativeAudioGuide.Flush();
  }

  /**
   * Queues an audio guide item to be spoken.
   * @param item - The audio guide item to speak.
   */
  sayAudioItem(item: IAudioGuideItem): void {
    if (!item) {
      console.warn('[TextToSpeechManager] No item provided.');
      return;
    }



    console.debug('[TextToSpeechManager] sayAudioItem called:', item.text, {
      dontRepeat: item.dontRepeat,
      flushPrevious: item.flushPrevious,
      priority: item.priority,
    });
    if (!this.isEnabled) {
      console.warn('[TextToSpeechManager] Audio guide is disabled. Item not spoken:', item.text);
      return;
    }

    let alreadyQueued = false;

    if (item.dontRepeat) {
      const isSameAsLast = item.text === this.lastSpokenText;
      const isInQueue = this.queue.some((q) => q.text === item.text);
      const isCurrent = this.currentItem?.text === item.text;

      alreadyQueued = isSameAsLast || isInQueue || isCurrent;
    }
    if (alreadyQueued) {
      console.debug('[TextToSpeechManager] Skipping repeated item:', item.text);
      return;
    }

    const priority = item.priority ?? 10;

    if (!Object.keys(item).includes('flushPrevious') || item.flushPrevious) {
      this.flush(priority);
    }

    console.debug('[TextToSpeechManager] Queuing item:', item.text, 'Priority:', priority);
    this.queue.push(item);

    if (!this.currentItem) {
      console.debug('[TextToSpeechManager] No current item, speaking next item immediately.');
      this.speakNextItem();
    } else {
      // The item is still waiting. Publish after updating the queue so the
      // debugger never receives it as both current and queued.
      this.notifyDebugger();
    }
  }

  _sayAudioItem(item: IAudioGuideItem): void {
    if (!item) {
      console.warn('[TextToSpeechManager] No item provided.');
      return;
    }
    if (!this.isEnabled) {
      console.warn('[TextToSpeechManager] Audio guide is disabled. Item not spoken:', item.text);
      return;
    }

    if (item.dontRepeat && item.text === this.lastSpokenText) {
      return;
    }

    const priority = item.priority ?? 10;

    if (!Object.keys(item).includes('flushPrevious') || item.flushPrevious) {
      this.flush(item.priority);
    }

    console.debug('[TextToSpeechManager] Queuing item:', item.text, 'Priority:', priority);
    this.queue.push(item);

    if (!this.currentItem) {
      console.debug('[AudioGuide] No current item, speaking next item immediately.');
      this.speakNextItem();
    }
  }

  /**
   * Removes items from the queue and flushes current speech based on priority.
   * @param priority - Items with priority less than or equal to this are flushed.
   */
  flush(priority = 0): void {
    // Remove queued items that have priority >= flush level (i.e., equal or lower actual priority)
    this.queue = this.queue.filter((item) => (item.priority ?? 10) < priority);

    // Interrupt the current item if it has priority >= flush level
    if (this.currentItem && (this.currentItem.priority ?? 10) >= priority) {
      this.nativeAudioGuide.Flush();
      this.setCurrentItem(undefined);
    }
  }

  /**
   * Clears the entire queue and stops current speech.
   */
  clearQueue(): void {
    console.info('[TextToSpeechManager] Clearing queue and stopping current speech');
    this.queue = [];

    // Stop current speech if any
    if (this.currentItem) {
      this.nativeAudioGuide.Flush();
      this.setCurrentItem(undefined);
    }

    this.notifyDebugger();
  }

  /**
   * Suppresses background audio for clarity during speech.
   * @param duration - Time in milliseconds to silence background audio.
   */
  silenceBackground(duration: number): void {
    if (!this.isEnabled) {
      console.warn('[TextToSpeechManager] Audio guide is disabled. Background silence not applied.');
      return;
    }

    this.nativeAudioGuide.Silence(duration);
  }

  /**
   * Pauses the current speech (Web only).
   * On Roku, this will be a no-op as pause is not supported.
   */
  pause(): void {
    if (!this.isEnabled) {
      console.warn('[TextToSpeechManager] Audio guide is disabled. Cannot pause.');
      return;
    }

    if (!this.nativeAudioGuide) {
      console.warn('[TextToSpeechManager] Native audio guide not available. Cannot pause.');
      return;
    }

    const platform = AppUtils.getPlatform();
    if (platform === PlatformType.Web) {
      try {
        // Type assertion needed because WebRoAudioGuide has Pause() but IROAudioGuide doesn't
        const webAudioGuide = this.nativeAudioGuide as IROAudioGuide & { Pause: () => void };
        webAudioGuide.Pause();
        console.info('[TextToSpeechManager] Speech paused');
        this.notifyDebugger();
      } catch (error) {
        console.error('[TextToSpeechManager] Error pausing speech:', error);
      }
    } else {
      console.warn('[TextToSpeechManager] Pause is not supported on Roku platform');
    }
  }

  /**
   * Resumes paused speech (Web only).
   * On Roku, this will be a no-op as resume is not supported.
   */
  resume(): void {
    if (!this.isEnabled) {
      console.warn('[TextToSpeechManager] Audio guide is disabled. Cannot resume.');
      return;
    }

    if (!this.nativeAudioGuide) {
      console.warn('[TextToSpeechManager] Native audio guide not available. Cannot resume.');
      return;
    }

    const platform = AppUtils.getPlatform();
    if (platform === PlatformType.Web) {
      try {
        // Type assertion needed because WebRoAudioGuide has Resume() but IROAudioGuide doesn't
        const webAudioGuide = this.nativeAudioGuide as IROAudioGuide & { Resume: () => void };
        webAudioGuide.Resume();
        console.info('[TextToSpeechManager] Speech resumed');
        this.notifyDebugger();
      } catch (error) {
        console.error('[TextToSpeechManager] Error resuming speech:', error);
      }
    } else {
      console.warn('[TextToSpeechManager] Resume is not supported on Roku platform');
    }
  }

  /**
   * Checks if speech is currently paused (Web only).
   * @returns True if paused, false otherwise. Always false on Roku.
   */
  isPaused(): boolean {
    if (!this.nativeAudioGuide) {
      return false;
    }

    const platform = AppUtils.getPlatform();
    if (platform === PlatformType.Web) {
      try {
        const webAudioGuide = this.nativeAudioGuide as IROAudioGuide & { IsPaused: () => boolean };
        return webAudioGuide.IsPaused();
      } catch (error) {
        console.error('[TextToSpeechManager] Error checking pause state:', error);
        return false;
      }
    }
    return false;
  }

  /**
   * Handles system events related to audio guide and device info.
   * @param event - The system event to process.
   */
  onSystemAudioGuideEvent(event: ISystemEvent): void {
    const systemType = event.type;
    console.debug('[TextToSpeechManager] Received system event:', systemType, 'Data:', event.data);

    if (systemType === SystemEventType.RoTextToSpeechEvent) {
      const speechType = (event.data as ISystemTextToSpeechEventData)?.eventType;
      console.debug('[TextToSpeechManager] Received TTS event:', speechType, 'Data:', event.data);

      if (speechType === TextToSpeechEventType.Started) {
        this.onStartItem();
      } else if (speechType === TextToSpeechEventType.Interrupted) {
        // this.onFlushItem();
      } else if (speechType === TextToSpeechEventType.Completed) {
        this.onFinishItem();
      } else {
        console.debug('[TextToSpeechManager] Unknown TTS event type:', speechType);
      }
    } else if (systemType === SystemEventType.RoDeviceInfoEvent) {
      console.debug('[TextToSpeechManager] Device info event received:', event.data);

      // event.data is a plain object now
      const enabled = (event.data as JsonData).textToSpeechEnabled;
      if (typeof enabled === 'boolean') {
        console.debug('[TextToSpeechManager] Audio guide enabled changed to:', enabled);
        this.setEnabled(enabled);
      }
    } else {
      console.debug('[TextToSpeechManager] Unhandled system event type:', systemType);
    }
  }

  /**
   * Speaks the next item in the queue, if any.
   * @private
   */
  private speakNextItem(): void {
    if (this.queue.length === 0) {
      console.debug('[TextToSpeechManager] No items in queue to speak.');
      this.notifyDebugger();
      return;
    }

    console.debug('[TextToSpeechManager] Speaking next item from queue:', this.queue.length, 'items remaining.');
    const nextItem = this.queue.shift()!;
    this.setCurrentItem(nextItem);
    // Publish only after shifting the item out of the queue. The debugger's
    // queue represents items waiting to be spoken, not the active item.
    this.notifyDebugger();

    const speechId = this.nativeAudioGuide.Say(
      nextItem.text,
      nextItem.flushPrevious ?? true,
      nextItem.dontRepeat ?? false
    );

    console.debug('[TextToSpeechManager] Speaking item:', nextItem.text, 'with ID:', speechId);
  }

  /**
   * Called when speech for the current item starts.
   * @private
   */
  private onStartItem(): void {
    if (!this.currentItem) {
      console.warn('[TextToSpeechManager] No current item to start.');
      return;
    }
    console.debug('[TextToSpeechManager] Started speaking item:', this.currentItem.text);
  }

  /**
   * Called when speech for the current item finishes.
   * @private
   */
  private onFinishItem(): void {
    console.debug('[TextToSpeechManager] Finished speaking item:', this.currentItem?.text);
    console.debug(
      '[TextToSpeechManager] Queue state after finish:',
      this.queue.map((i) => i.text)
    );
    if (this.currentItem?.dontRepeat) {
      this.lastSpokenText = this.currentItem.text;
    }

    this.setCurrentItem(undefined);
    this.speakNextItem();
  }

  /**
   * Called when speech is interrupted and flushed.
   * @private
   */
  private onFlushItem(): void {
    this.setCurrentItem(undefined);
    this.queue = [];
  }

  setCurrentItem(item?: IAudioGuideItem): void {
    this.currentItem = item;

    if (item) {
      console.debug('[TextToSpeechManager] Current item set:', item.text);
      this.lastSpokenText = item.text;
    } else {
      console.debug('[TextToSpeechManager] Current item cleared.');
    }
  }

  private notifyDebugger(data?: { currentItem?: IAudioGuideItem }): void {
    const remoteDebugClient = AppUtils.resolve<RemoteDebugClient>('remoteDebugClient');

    if (!this.isEnabled) {
      return;
    }

    // Safety check to ensure remoteDebugClient is available and connected
    if (!remoteDebugClient) {
      console.debug('[TextToSpeechManagerDebugger] RemoteDebugClient not available, skipping notification');
      return;
    }

    if (!remoteDebugClient.getIsConnected()) {
      console.debug('[TextToSpeechManagerDebugger] Debugger not connected, skipping notification');
      return;
    }

    const result = this.getDebugState(data);
    remoteDebugClient.sendExternalDebugResponse(RemoteDebugCommand.GetTextToSpeech, result);
  }

  /**
   * Gets comprehensive text-to-speech state for debugging.
   * @returns Complete state information.
   */
  getDebugState(data?: JsonData): JsonData {
    // Create a safe copy of currentItem to avoid circular references
    let currentItem: IAudioGuideItem | null = null;

    const payload: { currentItem?: JsonData } | undefined = data;
    if (payload?.currentItem) {
      // Create safe copy without problematic properties
      currentItem = {
        text: payload.currentItem.text,
        priority: payload.currentItem.priority,
        dontRepeat: payload.currentItem.dontRepeat,
        flushPrevious: payload.currentItem.flushPrevious,
      };
    } else if (this.currentItem) {
      // Create a safe copy of the internal currentItem
      currentItem = {
        text: this.currentItem.text,
        priority: this.currentItem.priority,
        dontRepeat: this.currentItem.dontRepeat,
        flushPrevious: this.currentItem.flushPrevious,
      };
    }

    const queue = this.queue.map((item) => {
      return {
        text: item?.text,
        priority: item?.priority,
        dontRepeat: item?.dontRepeat,
        flushPrevious: item?.flushPrevious,
      };
    });

    const state = {
      isEnabled: this.isEnabled,
      queue: queue,
      currentItem,
      lastSpokenText: this.lastSpokenText,
      queueLength: this.queue.length,
      hasCurrentItem: !!currentItem,
      isPaused: this.isPaused(),
    };

    return state;
  }
}
