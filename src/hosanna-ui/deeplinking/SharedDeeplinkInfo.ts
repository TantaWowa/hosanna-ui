import { DeeplinkAction, DeeplinkMediaType, DeeplinkStatus, HsObservable, IDeeplinkArgs } from '../hosanna-api'
import { observableField } from '../lib/decorators'

export class SharedDeeplinkInfo extends HsObservable {

  @observableField status: DeeplinkStatus = DeeplinkStatus.None
  isHandled: boolean = false;
  mediaType: DeeplinkMediaType = DeeplinkMediaType.None
  contentId: string = ''

  configure(args: IDeeplinkArgs) {
    if (this.isDeeplinkingActive()) {
      this.status = DeeplinkStatus.Cancelled;
    }
    this.resetDeeplink();
    const supportedTypes: Record<string, boolean> = {
      [DeeplinkMediaType.Season]: true,
      [DeeplinkMediaType.Movie]: true,
      [DeeplinkMediaType.ShortForm]: true,
      [DeeplinkMediaType.ShortFormVideo]: true,
      [DeeplinkMediaType.Live]: true,
      [DeeplinkMediaType.TvSpecial]: true,
      [DeeplinkMediaType.Episode]: true,
      [DeeplinkMediaType.Series]: true,
    }
    if (
      args &&
      typeof args.mediaType === 'string' &&
      args.mediaType.trim() !== '' &&
      typeof args.contentId === 'string' &&
      args.contentId.trim() !== '' &&
      supportedTypes[args.mediaType.trim()] !== undefined
    ) {
      this.contentId = args.contentId;
      this.mediaType = args.mediaType.trim() as DeeplinkMediaType
    }

    this.validate();
  }

  cancel() {
    this.resetDeeplink();
    if (this.status !== DeeplinkStatus.None &&
      this.status !== DeeplinkStatus.Invalid &&
      this.status !== DeeplinkStatus.Finished && this.status !== DeeplinkStatus.Cancelled) {
      if (this.status === DeeplinkStatus.Executing) {
        console.warn('Deeplink cancelled while executing');
        this.status = DeeplinkStatus.Cancelled;
      } else if (this.status === DeeplinkStatus.Resolving) {
        console.warn('Deeplink cancelled while resolving');
        this.status = DeeplinkStatus.Cancelled;
      } else {
        console.warn('Deeplink cancelled while in status:', this.status);
        this.status = DeeplinkStatus.Cancelled;
      }
      this.isHandled = false;
    }
  }

  private resetDeeplink() {
    //this might not be needed
    this.mediaType = DeeplinkMediaType.None
    this.contentId = ''
  }

  //sets status to Invalid, or Pending, depending on the contentId and mediaType
  private validate() {
    this.isHandled = false;
    if (this.contentId.trim() === '' || this.mediaType?.toLowerCase() === DeeplinkMediaType.None.toLowerCase()) {
      console.error(
        `Deeplink validation failed: contentId is '${this.contentId}' and mediaType is '${this.mediaType}'`);
      this.status = DeeplinkStatus.Invalid
    } else {
      console.info(
        `Deeplink validation succeeded: contentId is '${this.contentId}' and mediaType is '${this.mediaType}'`);
      this.status = DeeplinkStatus.Resolving;
    }
  }

  getAction(): DeeplinkAction {
    const mt = this.mediaType.trim()?.toLowerCase();
    if (mt === DeeplinkMediaType.Series.toLowerCase()) {
      return DeeplinkAction.DisplayAndPlay
    } else if (mt === DeeplinkMediaType.Season.toLowerCase()) {
      return DeeplinkAction.Display
    } else if (
      mt === DeeplinkMediaType.Movie.toLowerCase() ||
      mt === DeeplinkMediaType.ShortForm.toLowerCase() ||
      mt === DeeplinkMediaType.ShortFormVideo.toLowerCase() ||
      mt === DeeplinkMediaType.TvSpecial.toLowerCase() ||
      mt === DeeplinkMediaType.Episode.toLowerCase()
    ) {
      return DeeplinkAction.Play;
    } else if (mt === DeeplinkMediaType.Live.toLowerCase()) {
      return DeeplinkAction.PlayLive;
    }
    return DeeplinkAction.None;
  }

  isDeeplinkingActive() {
    return this.status === DeeplinkStatus.Resolving ||
      this.status === DeeplinkStatus.Executing;
  }
}
