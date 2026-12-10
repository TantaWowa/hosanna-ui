import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import {
  SystemEventType, TextToSpeechEventType, ISystemTextToSpeechEventData, ISystemEvent,
  ISystemDeviceInfoEventData,
} from '@hs-src/hosanna-ui/hosanna-api';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { IROAudioGuide } from '@hs-src/hosanna-bridge-core/brs-api';
import { RokuDevice } from '../../roku/lib/RokuDevice';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoDeviceInfo } from './WebRoDeviceInfo';

export class WebRoAudioGuide extends WebBrsComponent implements IROAudioGuide {
  private utteranceIdCounter = 0;
  private lastSaidText = '';
  private synth = window.speechSynthesis;
  private pendingUtterances = new Map<number, SpeechSynthesisUtterance>();

  @inject() developerUtils!: IDeveloperUtils;

  constructor() {
    super('roAudioGuide');
    if (!this.synth) {
      console.warn('Speech synthesis not supported in this browser.');
    }
  }

  Say(text: string, flushSpeech: boolean, dontRepeat: boolean): number {
    if (dontRepeat && text === this.lastSaidText) {
      return -1;
    }

    if (flushSpeech) {
      this.Flush();
    }

    const id = ++this.utteranceIdCounter;
    const utterance = new SpeechSynthesisUtterance(text);

    utterance.onstart = () => {
      this.emitAudioGuideEvent(TextToSpeechEventType.Started, id, utterance);
    };

    utterance.onend = () => {
      this.emitAudioGuideEvent(TextToSpeechEventType.Completed, id, utterance);
      this.pendingUtterances.delete(id);
      // Reset pause state when speech completes naturally
      if (this.synth.paused) {
        this.synth.resume();
      }
    };

    utterance.onerror = () => {
      this.emitAudioGuideEvent(TextToSpeechEventType.Interrupted, id, utterance);
      this.pendingUtterances.delete(id);
    };

    utterance.volume = this.developerUtils.getFlag<number>('textToSpeech.volume') || 1.0;

    this.pendingUtterances.set(id, utterance);
    this.lastSaidText = text;

    this.synth.speak(utterance);

    return id;
  }

  Flush(): void {
    // Resume if paused before canceling
    if (this.synth.paused) {
      this.synth.resume();
    }
    this.synth.cancel();
    for (const [id] of this.pendingUtterances) {
      this.emitAudioGuideEvent(TextToSpeechEventType.Interrupted, id);
    }
    this.pendingUtterances.clear();
  }

  /**
   * Pauses the current speech (Web only).
   * On Roku, this will be a no-op as pause is not supported.
   */
  Pause(): void {
    if (!this.synth) {
      console.warn('[WebRoAudioGuide] Speech synthesis not available. Cannot pause.');
      return;
    }

    try {
      if (this.synth.speaking && !this.synth.paused) {
        this.synth.pause();
        console.info('[WebRoAudioGuide] Speech paused');
      }
    } catch (error) {
      console.error('[WebRoAudioGuide] Error pausing speech:', error);
    }
  }

  /**
   * Resumes paused speech (Web only).
   * On Roku, this will be a no-op as resume is not supported.
   */
  Resume(): void {
    if (!this.synth) {
      console.warn('[WebRoAudioGuide] Speech synthesis not available. Cannot resume.');
      return;
    }

    try {
      if (this.synth.paused) {
        this.synth.resume();
        console.info('[WebRoAudioGuide] Speech resumed');
      }
    } catch (error) {
      console.error('[WebRoAudioGuide] Error resuming speech:', error);
    }
  }

  /**
   * Checks if speech is currently paused (Web only).
   */
  IsPaused(): boolean {
    if (!this.synth) {
      return false;
    }

    try {
      return this.synth.paused;
    } catch (error) {
      console.error('[WebRoAudioGuide] Error checking pause state:', error);
      return false;
    }
  }

  Silence(duration: number): number {
    if (!this.synth || !this.synth.speaking) return 0;

    // Simulate silence with a blank utterance
    const silentUtterance = new SpeechSynthesisUtterance(' ');
    silentUtterance.volume = 0;
    silentUtterance.rate = 10; // Very fast to effectively silence
    this.synth.speak(silentUtterance);

    return duration;
  }
  private emitAudioGuideEvent(
    eventType: TextToSpeechEventType,
    id?: number,
    utterance?: SpeechSynthesisUtterance
  ): void {
    const data: ISystemTextToSpeechEventData = {
      eventType,
      id,
      voice: utterance?.voice?.name,
      language: utterance?.lang,
      rate: utterance?.rate,
      volume: utterance?.volume,
    };

    const event: ISystemEvent<ISystemTextToSpeechEventData> = {
      type: SystemEventType.RoTextToSpeechEvent,
      data,
    };

    HosannaAppUtils.getApp().onSystemEvent(event);

    // ➕ VISUAL POPUP LOGIC
    if (this.showPopup && eventType === TextToSpeechEventType.Started && utterance?.text) {
      this.showSpeechPopup(utterance.text);
    }

    if (this.showPopup && (eventType === TextToSpeechEventType.Completed || eventType === TextToSpeechEventType.Interrupted)) {
      this.hideSpeechPopup();
    }
  }

  updateEnabled(enabled: boolean): void {
    console.warn('[WebRoAudioGuide] Emulating updateAudioGuideEnabled:', enabled);
    //synchronozie the web envirnoment deviceInfo
    (AppUtils.resolve<RokuDevice>('hosannaDevice').deviceInfo as WebRoDeviceInfo)._isAudioGuideEnabled = enabled;

    //emulate the event that would have come through main.brs
    const event: ISystemEvent<ISystemDeviceInfoEventData> = {
      type: SystemEventType.RoDeviceInfoEvent,
      data: {
        textToSpeechEnabled: enabled,
      }
    }
    try {
      HosannaAppUtils.getApp().onSystemEvent(event);
    } catch (error) {
      console.error(error, 'race condition caused IOC access before rootView registered');
      console.error(error);
    }
  }

  private get showPopup(): boolean {
    try {
      const developerUtils = AppUtils.resolve<IDeveloperUtils>('developerUtils');
      return developerUtils.getFlag<boolean>('textToSpeech.showAudioGuidePopup') !== false;

    } catch (error) {
      console.warn(error, 'could not retrieve  showAudioGuidePopup defaulting to false');
      return false;
    }
  }

  private showSpeechPopup(text: string) {
    const popup = document.getElementById('audio-guide-popup');
    if (popup) {
      popup.innerText = text;
      popup.style.display = 'block';

      // Auto-hide after 5 seconds
      setTimeout(() => this.hideSpeechPopup(), 50000);
    }
  }

  private hideSpeechPopup() {
    const popup = document.getElementById('audio-guide-popup');
    if (popup) {
      popup.style.display = 'none';
    }
  }
}

export { WebRoAudioGuide as PlatformRoAudioGuide };
