import { WebAirPlayCastController } from './WebAirPlayCastController';
import { WebChromecastCastController } from './WebChromecastCastController';
import { WebNoopCastController } from './WebNoopCastController';
import { IWebVideoCastController, WebVideoCastSourceProvider } from './WebVideoCastTypes';

export function createWebVideoCastController(
  video: HTMLVideoElement,
  sourceProvider: WebVideoCastSourceProvider
): IWebVideoCastController {
  const airPlay = new WebAirPlayCastController(video);
  if (airPlay.isSupported()) {
    return airPlay;
  }
  airPlay.destroy();

  const chromecast = new WebChromecastCastController(sourceProvider);
  if (chromecast.isSupported()) {
    return chromecast;
  }

  return new WebNoopCastController();
}
