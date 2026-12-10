import { AsyncCommand } from '../async/AsyncApi';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IAudioGuideItem, IInstancePool, ITextToSpeechManager } from '../hosanna-api';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import { SystemMessageManager } from '@hs-src/hosanna-bridge-lib/SystemMessageManager';
import { BaseApp } from './BaseApp';
import { IHosannaView, ViewState } from '../views/lib/view-api';

export class HosannaAppUtils {
  static getAsyncCommand() {
    return AppUtils.resolve<IInstancePool>('instancePool').get(
      'asyncCommand',
      AsyncCommand
    );
  }

  static getApp(): BaseApp {
    return AppUtils.resolve<BaseApp>('rootView');
  }

  static sayAudioGuideItem(item: IAudioGuideItem | undefined): void {
    if (item) {
      const tts = AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager');
      tts.sayAudioItem(item);
    }
  }

  static sayText(text: string, priority?: number, _origin?: IHosannaView<ViewState>, flushPrevious?: boolean): void {
    if (priority === undefined) priority = 10;
    if (flushPrevious === undefined) flushPrevious = false;
    const tts = AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager');
    tts.sayAudioItem({
      text,
      priority,
      flushPrevious,
    });
  }

  static sendSystemMessage(level: SystemMessageLevel, text: string) {
    const systemMessageManager = AppUtils.resolve<SystemMessageManager>('systemMessageManager');
    systemMessageManager.addMessage(level, text);
  }
}
