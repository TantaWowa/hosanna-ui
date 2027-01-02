import type { AnimationItem, LottiePlayer } from 'lottie-web';
import { sgField, sgFieldReadOnly } from '@hs-src/hosanna-bridge-lib/decorators';
import {
  AnimatedImageControl,
  AnimatedImageLoadDisplayMode,
  AnimatedImageState,
  ISGNAnimatedImage,
  SGImageLoadDisplayMode,
} from '../../common/sg-api';
import { resolveImageUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { WebSGGroup } from './WebSGGroup';
import {
  decodeAnimatedWebP,
  type DecodedWebPAnimation,
  disposeDecodedWebPAnimation,
  WebPFrameRenderer,
} from './WebAnimatedImageWebP';

const LOTTIE_MIME_TYPE = 'video/lottie+json';
const NEVER_REQUESTED_KEY = '\u0000';

interface LottieDocument {
  w?: number;
  h?: number;
  [key: string]: unknown;
}

/** Web renderer for Roku OS 15.3's AnimatedImage SceneGraph node. */
export class WebSGAnimatedImage extends WebSGGroup implements ISGNAnimatedImage {
  @sgField audioGuideText = '';
  @sgField control = AnimatedImageControl.None;
  @sgFieldReadOnly error = '';
  @sgField failedBitmapOpacity = 1;
  @sgField failedBitmapUri = '';
  @sgField height = 0;
  @sgField loadDisplayMode: AnimatedImageLoadDisplayMode = 'noscale';
  @sgField loadHeight = 0;
  @sgField loadingBitmapOpacity = 1;
  @sgField loadingBitmapUri = '';
  @sgField loadWidth = 0;
  @sgFieldReadOnly mediaHeight = 0;
  @sgFieldReadOnly mediaWidth = 0;
  @sgField mimeType = '';
  @sgFieldReadOnly state = AnimatedImageState.None;
  // Keep the SDK load status separate from the Roku WebP decoder lifecycle.
  @sgFieldReadOnly playbackState = 'stop';
  @sgField uri = '';
  @sgField width = 0;

  // The JS host loads its optional Lottie player on demand. A compiled
  // channel cannot resolve external Lottie assets and needs no player.
  static loadPlayer?: () => Promise<LottiePlayer>;
  packageBytes?: (uri: string) => Uint8Array | undefined;
  private contentLayer: HTMLDivElement | undefined;
  private placeholderLayer: HTMLDivElement | undefined;
  private publicChildrenLayer: HTMLDivElement | undefined;
  private lottieAnimation: AnimationItem | undefined;
  private lottieEventCleanups: Array<() => void> = [];
  private webPFrameRenderer: WebPFrameRenderer | undefined;
  private loadAbortController: AbortController | undefined;
  private loadGeneration = 0;
  private requestedLoadKey = NEVER_REQUESTED_KEY;
  private controlRevision = 0;
  private appliedControlRevision = -1;
  private appliedPlaybackVisibility: boolean | undefined;
  private webPElapsedMs = 0;
  private webPLastFrameTime: number | undefined;
  private webPAnimationFrame = 0;
  private webPSingleShot = false;
  private renderedWidth = 0;
  private renderedHeight = 0;

  override get _subType(): string {
    return 'AnimatedImage';
  }

  override localBoundingRect() {
    const [width, height] = this.calculateRenderedDimensions();
    return { x: 0, y: 0, width, height };
  }

  // Translate the native option to the SDK's camel-case renderer value.
  static displayMode(value: string) {
    const normalized = value.toLowerCase().replace(/\s/g, '');
    return Object.values(SGImageLoadDisplayMode).find(mode => mode.toLowerCase() === normalized) ?? '';
  }

  get playbackControl(): string {
    return this.control === AnimatedImageControl.None || this.control === AnimatedImageControl.Stop ? '' : this.control;
  }

  set playbackControl(value: string) {
    const command = value.toLowerCase();
    if (command === AnimatedImageControl.Loop || command === AnimatedImageControl.Pause || command === AnimatedImageControl.Play) {
      this.control = command;
    } else {
      // Roku reads an unsupported command (including "stop") back as
      // empty. It does not rewind a completed single pass.
      this.control = AnimatedImageControl.None;
    }
  }

  private transition(next: string): void {
    if (this.playbackState !== next) this.playbackState = next;
  }

  protected override prepareRenderAfterFieldChange(fieldName?: string): void {
    super.prepareRenderAfterFieldChange(fieldName);
    if (fieldName === 'control') {
      this.controlRevision++;
    }
  }

  override mount(): void {
    const needsFreshBacking = !this.div;
    super.mount();
    if (needsFreshBacking) {
      this.requestedLoadKey = NEVER_REQUESTED_KEY;
      this.ensureLayers();
    }
  }

  override unmount(): void {
    this.invalidateCurrentLoad();
    this.destroyPlayback();
    super.unmount();
    this.contentLayer = undefined;
    this.placeholderLayer = undefined;
    this.publicChildrenLayer = undefined;
    this.requestedLoadKey = NEVER_REQUESTED_KEY;
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    super.render();
    this.ensureLayers();
    this.renderEffectiveLayout();
    this.renderAccessibility();

    const loadKey = `${this.uri}\n${this.mimeType}`;
    if (loadKey !== this.requestedLoadKey) {
      this.requestedLoadKey = loadKey;
      void this.loadCurrentSource(loadKey);
    }

    this.applyControlIfNeeded();
    this.renderPresentationState();
  }

  private ensureLayers(): void {
    if (!this.div) return;

    if (!this.placeholderLayer) {
      this.placeholderLayer = document.createElement('div');
      this.placeholderLayer.setAttribute('data-hosanna-animated-image-placeholder', '');
      this.setLayerBaseStyle(this.placeholderLayer);
      this.div.insertBefore(this.placeholderLayer, this.div.firstChild);
    }
    if (!this.contentLayer) {
      this.contentLayer = document.createElement('div');
      this.contentLayer.setAttribute('data-hosanna-animated-image-content', '');
      this.setLayerBaseStyle(this.contentLayer);
      const insertionPoint = this.placeholderLayer.nextSibling;
      this.div.insertBefore(this.contentLayer, insertionPoint);
    }
    if (!this.publicChildrenLayer) {
      this.publicChildrenLayer = document.createElement('div');
      this.publicChildrenLayer.id = `childrenDiv-${this._hid}`;
      this.publicChildrenLayer.setAttribute('data-hosanna-animated-image-children', '');
      this.setLayerBaseStyle(this.publicChildrenLayer);
      this.publicChildrenLayer.style.width = '100%';
      this.publicChildrenLayer.style.height = '100%';

      // AnimatedImage is a Group. Keep renderer-owned media behind a distinct
      // host so public SceneGraph children retain their own zero-based order
      // and always render above the animation.
      for (const child of Array.from(this.div.children)) {
        if (child !== this.placeholderLayer && child !== this.contentLayer) {
          this.publicChildrenLayer.appendChild(child);
        }
      }
      this.div.appendChild(this.publicChildrenLayer);
    }
  }

  private setLayerBaseStyle(layer: HTMLDivElement): void {
    layer.style.position = 'absolute';
    layer.style.left = '0px';
    layer.style.top = '0px';
    layer.style.pointerEvents = 'none';
  }

  private renderEffectiveLayout(): void {
    if (!this.div) return;
    const [renderedWidth, renderedHeight] = this.calculateRenderedDimensions();
    this.renderedWidth = renderedWidth;
    this.renderedHeight = renderedHeight;
    const dpiScale = this.getDpiScale();
    this._style.width = `${renderedWidth * dpiScale}px`;
    this._style.height = `${renderedHeight * dpiScale}px`;
    // Media cropping belongs to the private media layer. AnimatedImage is a
    // Group, so its public children must retain normal Group overflow unless
    // clippingRect explicitly says otherwise.
    this._style.overflow = '';
    if (this.contentLayer) {
      this.contentLayer.style.overflow = this.loadDisplayMode === SGImageLoadDisplayMode.ScaleToZoom
        ? 'hidden'
        : '';
    }
    this.applyContentGeometry();
    this.lottieAnimation?.resize();
  }

  private calculateRenderedDimensions(): [number, number] {
    const renderedWidth = this.width > 0 ? this.width : this.mediaWidth;
    const renderedHeight = this.height > 0 ? this.height : this.mediaHeight;
    return [Math.max(0, renderedWidth), Math.max(0, renderedHeight)];
  }

  private applyContentGeometry(): void {
    if (!this.contentLayer) return;
    const dpiScale = this.getDpiScale();
    let x = 0;
    let y = 0;
    let width = this.renderedWidth;
    let height = this.renderedHeight;

    if (
      this.mediaWidth > 0 &&
      this.mediaHeight > 0 &&
      this.renderedWidth > 0 &&
      this.renderedHeight > 0 &&
      (
        this.loadDisplayMode === SGImageLoadDisplayMode.ScaleToFit ||
        this.loadDisplayMode === SGImageLoadDisplayMode.ScaleToZoom
      )
    ) {
      const scaleX = this.renderedWidth / this.mediaWidth;
      const scaleY = this.renderedHeight / this.mediaHeight;
      const scale = this.loadDisplayMode === SGImageLoadDisplayMode.ScaleToFit
        ? Math.min(scaleX, scaleY)
        : Math.max(scaleX, scaleY);
      width = this.mediaWidth * scale;
      height = this.mediaHeight * scale;
      x = (this.renderedWidth - width) / 2;
      y = (this.renderedHeight - height) / 2;
    }

    this.contentLayer.style.left = `${x * dpiScale}px`;
    this.contentLayer.style.top = `${y * dpiScale}px`;
    this.contentLayer.style.width = `${width * dpiScale}px`;
    this.contentLayer.style.height = `${height * dpiScale}px`;
    const content = this.contentLayer.firstElementChild as HTMLElement | null;
    if (content) {
      content.style.width = '100%';
      content.style.height = '100%';
      content.style.display = 'block';
    }
  }

  private renderAccessibility(): void {
    if (!this.div) return;
    const audioGuideText = this.audioGuideText.trim();
    if (audioGuideText) {
      this.div.setAttribute('aria-label', audioGuideText);
      this.div.setAttribute('role', 'img');
    } else {
      this.div.removeAttribute('aria-label');
      this.div.removeAttribute('role');
    }
  }

  private async loadCurrentSource(loadKey: string): Promise<void> {
    const logicalUri = this.uri.trim();
    const mimeType = this.mimeType.trim().toLowerCase();
    const generation = this.beginNewLoad();
    if (!logicalUri) {
      this.setMediaDimensions(0, 0);
      this.setLoadResult(AnimatedImageState.None, '');
      return;
    }

    this.setMediaDimensions(0, 0);
    this.setLoadResult(AnimatedImageState.Downloading, '');
    const controller = new AbortController();
    this.loadAbortController = controller;

    try {
      if (this.packageBytes) {
        // Do not hand channel-provided URLs or Lottie asset references to
        // fetch. The package resolver also owns mapped, offline resources.
        const data = this.packageBytes(logicalUri);
        await Promise.resolve();
        if (!this.isCurrentLoad(generation, loadKey)) return;
        if (!data) throw Error('Missing local AnimatedImage resource');
        if (mimeType === LOTTIE_MIME_TYPE) throw Error('Lottie is unavailable in channel preview');
        await this.configureWebP(new Uint8Array(data).buffer, generation, loadKey, controller.signal);
        return;
      }
      const resolvedUri = resolveImageUri(logicalUri);
      const response = await fetch(resolvedUri, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }
      if (!this.isCurrentLoad(generation, loadKey)) return;

      if (mimeType === LOTTIE_MIME_TYPE) {
        const document = await response.json() as LottieDocument;
        if (!this.isCurrentLoad(generation, loadKey)) return;
        await this.configureLottie(document, resolvedUri, generation, loadKey);
      } else {
        const bytes = await response.arrayBuffer();
        if (!this.isCurrentLoad(generation, loadKey)) return;
        await this.configureWebP(bytes, generation, loadKey, controller.signal);
      }
    } catch (error) {
      if (!this.isCurrentLoad(generation, loadKey) || this.isAbortError(error)) return;
      this.failCurrentLoad(logicalUri, error);
    }
  }

  private beginNewLoad(): number {
    this.invalidateCurrentLoad();
    this.destroyPlayback();
    this.clearContentLayer();
    this.appliedControlRevision = -1;
    return this.loadGeneration;
  }

  private invalidateCurrentLoad(): void {
    this.loadGeneration++;
    this.loadAbortController?.abort();
    this.loadAbortController = undefined;
  }

  private isCurrentLoad(generation: number, loadKey: string): boolean {
    return generation === this.loadGeneration && loadKey === this.requestedLoadKey && !!this.div;
  }

  private async configureLottie(
    document: LottieDocument,
    resolvedUri: string,
    generation: number,
    loadKey: string,
  ): Promise<void> {
    if (!this.contentLayer || !document.w || !document.h) {
      throw new Error('The Lottie document has invalid dimensions');
    }

    const lottie = await this.loadLottiePlayer();
    if (!this.isCurrentLoad(generation, loadKey) || !this.contentLayer) return;
    this.setMediaDimensions(document.w, document.h);
    const animation = lottie.loadAnimation({
      container: this.contentLayer,
      renderer: 'svg',
      loop: false,
      autoplay: false,
      animationData: document,
      assetsPath: this.resolveAssetsPath(resolvedUri),
      rendererSettings: {
        preserveAspectRatio: 'none',
      },
    });
    this.lottieAnimation = animation;
    this.applyContentGeometry();

    const handleReady = (): void => {
      if (!this.isCurrentLoad(generation, loadKey) || this.lottieAnimation !== animation) return;
      this.setLoadResult(AnimatedImageState.Ready, '');
      this.appliedControlRevision = -1;
      this.applyControlIfNeeded();
    };
    const handleFailure = (): void => {
      if (!this.isCurrentLoad(generation, loadKey) || this.lottieAnimation !== animation) return;
      this.failCurrentLoad(this.uri, new Error('Lottie renderer rejected the document'));
    };
    this.lottieEventCleanups.push(
      animation.addEventListener('DOMLoaded', handleReady),
      animation.addEventListener('data_failed', handleFailure),
      animation.addEventListener('error', handleFailure),
    );
    if (animation.isLoaded) {
      queueMicrotask(handleReady);
    }
  }

  protected async loadLottiePlayer(): Promise<LottiePlayer> {
    if (!WebSGAnimatedImage.loadPlayer) throw Error('The JS host has no Lottie player');
    return WebSGAnimatedImage.loadPlayer();
  }

  private async configureWebP(
    bytes: ArrayBuffer,
    generation: number,
    loadKey: string,
    signal: AbortSignal,
  ): Promise<void> {
    if (!this.contentLayer) {
      throw new Error('AnimatedImage is not mounted');
    }
    this.transition('init');
    if (!this.isCurrentLoad(generation, loadKey)) return;
    const animation = await this.decodeWebPAnimation(bytes, signal);
    if (!this.isCurrentLoad(generation, loadKey)) {
      disposeDecodedWebPAnimation(animation);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    let renderer: WebPFrameRenderer;
    try {
      renderer = new WebPFrameRenderer(canvas, animation);
    } catch (error) {
      disposeDecodedWebPAnimation(animation);
      throw error;
    }
    this.webPFrameRenderer = renderer;
    this.contentLayer.appendChild(canvas);
    this.setMediaDimensions(animation.width, animation.height);
    if (!this.isCurrentLoad(generation, loadKey)) return;
    this.applyContentGeometry();
    renderer.renderAt(0, false);
    this.transition('first');
    if (!this.isCurrentLoad(generation, loadKey)) return;
    this.setLoadResult(AnimatedImageState.Ready, '');
    this.appliedControlRevision = -1;
    this.applyControlIfNeeded();
  }

  protected decodeWebPAnimation(
    bytes: ArrayBuffer,
    signal: AbortSignal,
  ): Promise<DecodedWebPAnimation> {
    return decodeAnimatedWebP(bytes, { signal });
  }

  private failCurrentLoad(uri: string, error: unknown): void {
    this.destroyPlayback();
    this.clearContentLayer();
    this.setMediaDimensions(0, 0);
    const detail = error instanceof Error ? error.message : String(error);
    this.setLoadResult(AnimatedImageState.Failed, `Unable to load/decode ${uri}: ${detail}`);
  }

  private setMediaDimensions(width: number, height: number): void {
    if (this.mediaWidth !== width) this.mediaWidth = width;
    if (this.mediaHeight !== height) this.mediaHeight = height;
    this.renderEffectiveLayout();
  }

  private setLoadResult(state: AnimatedImageState, error: string): void {
    if (this.error !== error) this.error = error;
    if (this.state !== state) this.state = state;
    if (state === AnimatedImageState.Downloading) this.transition('downloading');
    else if (state === AnimatedImageState.None) this.transition('stop');
    else if (state === AnimatedImageState.Failed) this.transition('error');
    this.renderPresentationState();
  }

  private renderPresentationState(): void {
    if (!this.placeholderLayer || !this.contentLayer) return;
    const isLoading = this.state === AnimatedImageState.Downloading;
    const isFailed = this.state === AnimatedImageState.Failed;
    const placeholderUri = isLoading ? this.loadingBitmapUri : isFailed ? this.failedBitmapUri : '';
    const placeholderOpacity = isLoading ? this.loadingBitmapOpacity : this.failedBitmapOpacity;
    this.placeholderLayer.style.display = placeholderUri ? 'block' : 'none';
    this.placeholderLayer.style.width = `${this.renderedWidth * this.getDpiScale()}px`;
    this.placeholderLayer.style.height = `${this.renderedHeight * this.getDpiScale()}px`;
    this.placeholderLayer.style.backgroundImage = placeholderUri ? `url(${resolveImageUri(placeholderUri)})` : '';
    this.placeholderLayer.style.backgroundPosition = 'center';
    this.placeholderLayer.style.backgroundRepeat = 'no-repeat';
    this.placeholderLayer.style.backgroundSize = this.placeholderBackgroundSize();
    this.placeholderLayer.style.opacity = String(placeholderOpacity);
    this.contentLayer.style.visibility = this.state === AnimatedImageState.Ready ? 'visible' : 'hidden';
  }

  private placeholderBackgroundSize(): string {
    if (this.loadDisplayMode === SGImageLoadDisplayMode.ScaleToFit) return 'contain';
    if (this.loadDisplayMode === SGImageLoadDisplayMode.ScaleToZoom) return 'cover';
    return '100% 100%';
  }

  private applyControlIfNeeded(): void {
    if (!this.lottieAnimation && !this.webPFrameRenderer) return;
    if (!this.visible) {
      if (
        this.appliedPlaybackVisibility !== false ||
        this.appliedControlRevision !== this.controlRevision
      ) {
        this.applySuspendedControl();
        this.appliedControlRevision = this.controlRevision;
      }
      this.appliedPlaybackVisibility = false;
      return;
    }
    if (this.appliedPlaybackVisibility === false) {
      // Visibility suspension must not mutate the declared control. Force it
      // back through the normal path when the node becomes visible again.
      this.appliedControlRevision = -1;
    }
    this.appliedPlaybackVisibility = true;
    if (this.appliedControlRevision === this.controlRevision) return;
    this.appliedControlRevision = this.controlRevision;

    if (this.lottieAnimation) {
      this.applyLottieControl(this.lottieAnimation);
      return;
    }
    this.applyWebPControl();
  }

  private applySuspendedControl(): void {
    const resetsPlayback =
      this.control === AnimatedImageControl.Stop ||
      this.control === AnimatedImageControl.None;
    if (this.lottieAnimation) {
      if (resetsPlayback) {
        this.lottieAnimation.stop();
      } else {
        this.lottieAnimation.pause();
      }
      return;
    }

    this.cancelWebPAnimationFrame();
    if (resetsPlayback) {
      this.webPElapsedMs = 0;
      this.webPFrameRenderer?.reset();
    }
  }

  private applyLottieControl(animation: AnimationItem): void {
    switch (this.control) {
      case AnimatedImageControl.Loop:
        animation.setLoop(true);
        animation.play();
        break;
      case AnimatedImageControl.Play:
        animation.setLoop(false);
        if (animation.currentFrame >= Math.max(0, animation.totalFrames - 1)) {
          animation.goToAndPlay(0, true);
        } else {
          animation.play();
        }
        break;
      case AnimatedImageControl.Pause:
        animation.pause();
        break;
      case AnimatedImageControl.Stop:
      case AnimatedImageControl.None:
      default:
        animation.stop();
        break;
    }
  }

  private applyWebPControl(): void {
    switch (this.control) {
      case AnimatedImageControl.Loop:
        this.webPSingleShot = false;
        this.startWebPPlayback();
        break;
      case AnimatedImageControl.Play:
        this.webPSingleShot = true;
        if (
          this.webPFrameRenderer &&
          this.webPElapsedMs >= this.webPFrameRenderer.durationMs
        ) return;
        this.startWebPPlayback();
        break;
      case AnimatedImageControl.Pause:
      case AnimatedImageControl.None:
        this.cancelWebPAnimationFrame();
        if (this.playbackState === 'decode') {
          const renderer = this.webPFrameRenderer;
          queueMicrotask(() => {
            if (this.webPFrameRenderer === renderer && !this.webPAnimationFrame) this.transition('stop');
          });
        }
        break;
      case AnimatedImageControl.Stop:
      default:
        this.cancelWebPAnimationFrame();
        this.webPElapsedMs = 0;
        this.webPFrameRenderer?.reset();
        this.transition('stop');
        break;
    }
  }

  private startWebPPlayback(): void {
    if (!this.webPFrameRenderer || this.webPAnimationFrame !== 0) return;
    this.webPLastFrameTime = undefined;
    this.webPAnimationFrame = this.requestFrame(this.onWebPAnimationFrame);
  }

  private readonly onWebPAnimationFrame = (timestamp: number): void => {
    this.webPAnimationFrame = 0;
    const renderer = this.webPFrameRenderer;
    if (!renderer || !this.div) return;
    if (this.webPLastFrameTime !== undefined) {
      this.webPElapsedMs += Math.max(0, timestamp - this.webPLastFrameTime);
    }
    this.webPLastFrameTime = timestamp;

    if (!this.webPSingleShot && renderer.durationMs > 0) this.webPElapsedMs %= renderer.durationMs;
    const reachedEnd = this.webPSingleShot && this.webPElapsedMs >= renderer.durationMs;
    if (reachedEnd) this.webPElapsedMs = renderer.durationMs;
    renderer.renderAt(this.webPElapsedMs, !this.webPSingleShot);
    if (!reachedEnd) {
      this.webPAnimationFrame = this.requestFrame(this.onWebPAnimationFrame);
      this.transition('decode');
    } else {
      this.webPLastFrameTime = undefined;
      this.transition('stop');
    }
  };

  private requestFrame(callback: FrameRequestCallback): number {
    if (typeof globalThis.requestAnimationFrame === 'function') {
      return globalThis.requestAnimationFrame(callback);
    }
    return globalThis.setTimeout(() => callback(performance.now()), 16) as unknown as number;
  }

  private cancelWebPAnimationFrame(): void {
    if (this.webPAnimationFrame !== 0) {
      if (typeof globalThis.cancelAnimationFrame === 'function') {
        globalThis.cancelAnimationFrame(this.webPAnimationFrame);
      } else {
        globalThis.clearTimeout(this.webPAnimationFrame);
      }
      this.webPAnimationFrame = 0;
    }
    this.webPLastFrameTime = undefined;
  }

  private destroyPlayback(): void {
    this.cancelWebPAnimationFrame();
    this.webPFrameRenderer?.dispose();
    this.webPFrameRenderer = undefined;
    this.webPElapsedMs = 0;
    this.webPSingleShot = false;
    this.appliedPlaybackVisibility = undefined;
    for (let index = 0; index < this.lottieEventCleanups.length; index++) {
      this.lottieEventCleanups[index]();
    }
    this.lottieEventCleanups.length = 0;
    this.lottieAnimation?.destroy();
    this.lottieAnimation = undefined;
  }

  private clearContentLayer(): void {
    if (!this.contentLayer) return;
    this.contentLayer.replaceChildren();
  }

  private resolveAssetsPath(resolvedUri: string): string {
    const slash = resolvedUri.lastIndexOf('/');
    return slash >= 0 ? resolvedUri.slice(0, slash + 1) : '';
  }

  private isAbortError(error: unknown): boolean {
    return typeof error === 'object' && error !== null &&
      'name' in error && error.name === 'AbortError';
  }
}
