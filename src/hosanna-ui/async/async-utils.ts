import { ISystemEvent } from '../hosanna-api';

/**
 * Sends a system message event to the main thread via hs_onSystemEvent.
 * This is used when addMessage is called from a task thread.
 * @param level - The severity level of the message.
 * @param text - The message text to display.
*/
export function sendSystemEventToRenderThread(systemEvent: ISystemEvent) {
  console.debug('[SystemMessageManager] Sending message to main thread via hs_onSystemEvent',);
  const scene = GetGlobalAA().top.getScene();
  if (__ROKU__) {
    if (__ROKU_RENDER_LOOP_MAIN_THREAD__) {
      scene.setField('systemEvent', systemEvent);
      return;
    }
  }
  scene.callFunc('hs_onSystemEvent', systemEvent);
}
