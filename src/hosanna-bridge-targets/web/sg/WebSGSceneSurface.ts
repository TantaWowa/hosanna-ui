import { HOSANNA_DEFAULT_DESIGN_HEIGHT, HOSANNA_DEFAULT_DESIGN_WIDTH } from '@hs-src/hosanna-bridge-core/api';
import { isLocalUri, resolveImageUri } from '@hs-src/hosanna-ui/lib/image-utils';
import { SGImageLoadStatus } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';
import { WebSGPoster } from './WebSGPoster';
import { WebSGPaletteBinding, type WebSGRSGPalette } from './WebSGRSGPalette';

interface SceneBindings {
  createPoster(): WebSGPoster;
  insert(poster: WebSGPoster): void;
  remove(poster: WebSGPoster): void;
  image(uri: string): ImageBitmap | Blob | undefined;
}

// An Ultra has a real Poster at child zero before XML children or init.
// Its initial 1x1 bitmap is independent of both readable Scene fields.
// Keep this surface separate from the JS app host and its window listeners.
export class WebSGSceneSurface extends WebSGGroup {
  readonly paletteBinding = new WebSGPaletteBinding(palette => {
    this.customFields.palette = palette;
    this.nodeFieldObserverManager.notifyChange('palette', palette);
  });
  private bindings?: SceneBindings;
  private backdrop?: WebSGPoster;
  private bitmapLayer?: HTMLCanvasElement;
  private initial = true;
  private generation = 0;

  constructor() {
    super();
    this.customFields.palette = undefined;
    this.customFields.backgroundColor = '#0b001bff';
    this.customFields.backgroundURI = '';
  }

  override get _subType(): string {
    return 'Scene';
  }

  get palette(): WebSGRSGPalette | undefined {
    return this.paletteBinding.value;
  }

  set palette(value: WebSGRSGPalette | undefined) {
    this.paletteBinding.value = value;
  }

  get backgroundColor(): string {
    return this.customFields.backgroundColor;
  }

  set backgroundColor(value: string) {
    if (this.backgroundColor === value) return;
    this.customFields.backgroundColor = value;
    this.paintUnderlay();
    this.nodeFieldObserverManager.notifyChange('backgroundColor', value);
  }

  get backgroundURI(): string {
    return this.customFields.backgroundURI;
  }

  set backgroundURI(value: string) {
    this.initial = false;
    this.customFields.backgroundURI = value;
    if (this.div) this.refreshBackground();
    // Even assigning "" to the initial empty field removes the Poster.
    this.nodeFieldObserverManager.notifyChange('backgroundURI', value);
  }

  mountBackground(bindings?: SceneBindings): void {
    this.bindings = bindings;
    this.refreshBackground();
  }

  protected hideDefaultPoster() {
    if (this.initial && this.backdrop) this.backdrop.visible = false;
  }

  private paintUnderlay() {
    if (!this.div) return;
    const color = this.backgroundColor.replace(/^0x/i, '#');
    // With an image, transparent pixels reveal black. With only a solid
    // fill, zero alpha disables the clear color but any nonzero alpha paints
    // the RGB channels in full. Keep the original alpha for field reads.
    this.div.style.backgroundColor =
      this.backdrop?.loadStatus === SGImageLoadStatus.Ready || (color.length === 9 && color.endsWith('00'))
        ? '#000'
        : color.slice(0, 7);
  }

  private refreshBackground() {
    const generation = ++this.generation;
    const uri = this.backgroundURI;
    let poster = this.backdrop;
    if (!this.initial && !uri) {
      this.bitmapLayer = undefined;
      this.backdrop = undefined;
      if (poster) {
        if (this.bindings) this.bindings.remove(poster);
        else this.removeChild(poster);
      }
      this.paintUnderlay();
      return;
    }

    if (!poster) {
      poster = this.backdrop = this.bindings?.createPoster() ?? new WebSGPoster();
      // The bitmap spans the design surface even on an HD channel. The
      // Poster fields are in display pixels on the 1080p device.
      poster.update({
        width: HOSANNA_DEFAULT_DESIGN_WIDTH,
        height: HOSANNA_DEFAULT_DESIGN_HEIGHT,
        loadDisplayMode: 'noscale',
      });
      if (this.bindings) this.bindings.insert(poster);
      else this.insertChild(poster, 0);
      if (generation !== this.generation) return;
      poster.render();
      const style = poster.div!.style;
      style.maxWidth = style.maxHeight = '100%';
    }
    if (this.initial) {
      poster.div!.style.backgroundColor = '#30303f';
      poster.bitmapWidth = poster.bitmapHeight = 1;
      poster.loadStatus = SGImageLoadStatus.Ready;
      this.paintUnderlay();
      return;
    }

    // Unlike Poster.uri, Scene supplies the bitmap directly. The same
    // Poster and its script observers survive nonempty URI replacements.
    poster.loadStatus = SGImageLoadStatus.Loading;
    if (generation !== this.generation) return;
    this.loadBitmap(uri, poster, generation);
  }

  private paintBitmap(poster: WebSGPoster, generation: number, image?: ImageBitmap | HTMLImageElement) {
    if (generation !== this.generation || !poster.div) return;
    const layer = poster.div;
    layer.style.backgroundColor = '';
    if (image) {
      const canvas = (this.bitmapLayer ??= document.createElement('canvas'));
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.style.width = canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      if (!canvas.parentNode) layer.prepend(canvas);
    } else {
      this.bitmapLayer?.remove();
      this.bitmapLayer = undefined;
    }
    poster.bitmapWidth = image?.width ?? 0;
    poster.bitmapHeight = image?.height ?? 0;
    poster.loadStatus = image ? SGImageLoadStatus.Ready : SGImageLoadStatus.Failed;
    this.paintUnderlay();
  }

  private loadBitmap(uri: string, poster: WebSGPoster, generation: number) {
    const paint = (image?: ImageBitmap | HTMLImageElement) => this.paintBitmap(poster, generation, image);
    if (this.bindings) {
      const image = this.bindings.image(uri);
      if (image instanceof Blob) {
        void createImageBitmap(image).then(
          bitmap => {
            try {
              paint(bitmap);
            } finally {
              bitmap.close();
            }
          },
          () => paint()
        );
      } else paint(image);
    } else {
      const source = resolveImageUri(uri);
      if (!isLocalUri(source)) return paint();
      const image = new Image();
      image.onload = () => paint(image);
      image.onerror = () => paint();
      image.src = source;
    }
  }

  override unmount(): void {
    this.paletteBinding.dispose();
    this.generation++;
    if (this.backdrop) {
      this.removeChild(this.backdrop);
      this.bitmapLayer = undefined;
      this.backdrop = undefined;
    }
    this.bindings = undefined;
    super.unmount();
  }
}
