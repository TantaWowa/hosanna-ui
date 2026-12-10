import { IDisplayStateChangeCallback, ISystemMessageManager, ISystemMessage, SystemMessageLevel } from './ISystemMessageManager';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGNGroup, ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { SystemEventType } from '@hs-src/hosanna-ui/hosanna-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { sendSystemEventToRenderThread } from '@hs-src/hosanna-ui/async/async-utils';

/**
 * The `SystemMessageManager` is a singleton that manages a queue of system messages with automatic cycling display.
 * It handles message queuing, timing, and display state changes.
 * It will be use by the HosannaAppUtils.sendSystemMessage method to display system messages.
 * @example
 * HosannaAppUtils.sendSystemMessage('INFO', 'Application started successfully');
 * HosannaAppUtils.sendSystemMessage('WARN', 'Network connection unstable');
 * HosannaAppUtils.sendSystemMessage('ERROR', 'Failed to load user data');
 */

export class SystemMessageManager implements ISystemMessageManager {
  /**
   * The queue of system messages to display.
   */
  queue: ISystemMessage[] = [];

  /** * Display duration for each message in milliseconds.*/
  time: number = 5000; // 5 seconds

  @inject({ eager: true }) private timerService!: TimerService;

  private isMessageCycleRunning = false;
  private currentTimerId: number | null = null;
  private isInitialized = false;
  private isAutoHide = false;

  /**
   * Callback for notifying display state changes.
   */
  private displayStateChangeCallback?: IDisplayStateChangeCallback;

  private systemMessageBackgroundRectangle?: ISGNRectangle;
  private systemMessageLabel?: ISGNLabel;

  /**
   * Adds a new system message to the queue.
   * If called from a task thread, sends the message via hs_onSystemEvent to the main thread.
   * If called from the main thread, adds the message directly to the queue.
   * @param level - The severity level of the message.
   * @param text - The message text to display.
   */
  public addMessage(level: SystemMessageLevel, text: string): void {
    // Check if we're on a task thread by attempting to send via hs_onSystemEvent
    // If SystemMessageManager is not initialized, we're likely in a task thread
    // and need to send via hs_onSystemEvent instead of accessing the queue directly
    if (!this.isInitialized) {
      let isAsyncManagerTask = false;
      try {
        isAsyncManagerTask = AppUtils.resolve<boolean>('isAsyncManagerTask', true);
      } catch (_error) {
        console.error('[SystemMessageManager] isAsyncManagerTask is not set, assuming not in an async manager task');
        isAsyncManagerTask = false;
      }

      if (isAsyncManagerTask) {
        console.warn('[SystemMessageManager] Adding message to queue from async manager task', level, text);
        sendSystemEventToRenderThread({
          type: SystemEventType.HsSystemMessageEvent,
          data: {
            level,
            text,
          }
        });
        return;
      } else {
        console.warn('[SystemMessageManager] addMessage called when SystemMessageManager is not initialized, and not in an async manager task');
        return;
      }
    }

    // We're on the main thread and SystemMessageManager is initialized - add message directly
    console.debug('[SystemMessageManager] Adding message to queue', level, text);
    const message: ISystemMessage = {
      level,
      text,
    }
    this.queue.push(message);

    this.notifyDisplayStateChange();
    if (!this.isMessageCycleRunning) {
      this.startMessageCycle();
    }
  }

  /**
   * Sets the callback for display state changes.
   * @param callback - The callback function to notify of display changes.
   */
  setDisplayStateChangeCallback(callback: IDisplayStateChangeCallback): void {
    this.displayStateChangeCallback = callback;
    this.notifyDisplayStateChange();
  }

  setIsAutoHide(isAutoHide: boolean): void {
    this.isAutoHide = isAutoHide;
    if (this.currentTimerId && !isAutoHide) {
      this.timerService.clearInterval(this.currentTimerId);
      this.currentTimerId = null;
    }
  }

  private removeFirstMessage(): void {
    console.debug('[SystemMessageManager] Removing first message from queue');
    this.queue.shift();
  }

  /**
   * Starts the automatic message cycling process.
   */
  private startMessageCycle() {
    console.debug('[SystemMessageManager] Starting message cycle');

    if (this.queue.length > 0 && !this.isMessageCycleRunning) {
      this.isMessageCycleRunning = true;
      this.currentTimerId = this.timerService.setInterval(() => {
        this.cycleMessage();
      }, this.time);
    }
  }

  private stopMessageCycle() {
    console.debug('[SystemMessageManager] Stopping message cycle');
    this.isMessageCycleRunning = false;
    if (this.currentTimerId !== null) {
      this.timerService.clearInterval(this.currentTimerId);

      this.currentTimerId = null;
    }
  }

  /**
   * Cycles to the next message in the queue or stops cycling if empty.
   */
  private cycleMessage() {
    console.debug('[SystemMessageManager] Cycling message');
    if (this.queue.length === 0) {
      this.stopMessageCycle();
      this.notifyDisplayStateChange();
      return;
    }
    this.removeFirstMessage();
    this.notifyDisplayStateChange();

    if (this.queue.length === 0) {
      this.stopMessageCycle();
    }
  }


  private getCurrentDisplayText(): string {
    if (this.queue.length === 0) {
      console.debug('[SystemMessageManager] No messages remaining, returning empty string');
      return '';
    }
    const currentMessage = this.queue[0];

    const queueLength = this.queue.length;
    const queueIndicator = queueLength > 1 ? ` (${queueLength})` : '';

    return `SYSTEM${queueIndicator}: [${currentMessage.level}] ${currentMessage.text}`;
  }

  private shouldBeVisible(): boolean {
    return this.queue.length > 0;
  }

  /**
   * Notifies the display state change callback with current text and visibility.
   */
  private notifyDisplayStateChange(): void {
    if (this.displayStateChangeCallback) {
      this.displayStateChangeCallback(this.getCurrentDisplayText(), this.shouldBeVisible());
    }
  }

  /**
   * Initializes the system message manager with UI components.
   * @param appHolderGroup - The SceneGraph group to attach message components to.
   */
  public init(appHolderGroup: ISGNGroup): void {
    console.info('[SystemMessageManager] - initializing view')
    if (this.isInitialized) {
      console.warn(('[SystemMessageManager] tried to initialized when SystemMessageManager is already initilaized. ignoring.'));
      return;
    }

    this.systemMessageBackgroundRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    this.systemMessageBackgroundRectangle.id = 'hs_systemMessageBackgroundRectangle';
    this.systemMessageBackgroundRectangle.width = 1920;
    this.systemMessageBackgroundRectangle.height = 200;
    this.systemMessageBackgroundRectangle.color = '#f23d3d';
    this.systemMessageBackgroundRectangle.translation = [0, 880];
    this.systemMessageBackgroundRectangle.visible = false;
    appHolderGroup.appendChild(this.systemMessageBackgroundRectangle);

    this.systemMessageLabel = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.systemMessageLabel.id = 'hs_systemMessageLabel';
    this.systemMessageLabel.text = "";
    this.systemMessageLabel.width = 1920;
    this.systemMessageLabel.height = 200;
    this.systemMessageLabel.translation = [20, 20];
    this.systemMessageLabel.color = "#FFFF00";
    this.systemMessageLabel.visible = false;
    this.systemMessageBackgroundRectangle.appendChild(this.systemMessageLabel);

    this.setDisplayStateChangeCallback((displayText: string, visible: boolean) => {
      console.debug('[SystemMessageManager] System message display state change:', displayText, visible);
      this.systemMessageLabel!.text = displayText;
      this.systemMessageBackgroundRectangle!.visible = visible;
      this.systemMessageLabel!.visible = visible;
    });

    this.isInitialized = true;
  }
}
