import { WebBrsComponent } from './WebBrsComponent';
import { WebRoBitmap } from './WebRoBitmap';
import { WebRoRegion } from './WebRoRegion';
import { WebRoScreen } from './WebRoScreen';
import { WebRoSprite, WebRoSpriteCompositorHost } from './WebRoSprite';

type DrawTarget = Pick<WebRoScreen | WebRoBitmap, 'Clear' | 'DrawObject'>;

export class WebRoCompositor extends WebBrsComponent implements WebRoSpriteCompositorHost {
  private drawTarget?: DrawTarget;
  private backgroundColor = 0;
  private readonly sprites: WebRoSprite[] = [];
  private readonly dirtySprites = new Set<WebRoSprite>();

  constructor() {
    super('roCompositor');
  }

  SetDrawTo(destBitmap: DrawTarget, rgbaBackground: number): void {
    this.drawTarget = destBitmap;
    this.backgroundColor = rgbaBackground;
  }

  NewSprite(x: number, y: number, region: WebRoRegion, z = 0): WebRoSprite {
    const sprite = new WebRoSprite(this, x, y, region, z);
    this.sprites.push(sprite);
    this.markDirty(sprite);
    return sprite;
  }

  NewAnimatedSprite(x: number, y: number, regionArray: WebRoRegion[], z = 0): WebRoSprite {
    const firstRegion = regionArray[0];
    if (!firstRegion) {
      throw new Error('WebRoCompositor.NewAnimatedSprite requires at least one region');
    }
    const sprite = new WebRoSprite(this, x, y, firstRegion, z, [...regionArray]);
    this.sprites.push(sprite);
    this.markDirty(sprite);
    return sprite;
  }

  Draw(): void {
    this.DrawAll();
  }

  DrawAll(): void {
    if (!this.drawTarget) {
      return;
    }
    this.drawTarget.Clear(this.backgroundColor);
    const drawableSprites = this.sprites
      .filter((sprite) => sprite.canDraw())
      .sort((left, right) => left.GetZ() - right.GetZ());
    for (let i = 0; i < drawableSprites.length; i++) {
      const sprite = drawableSprites[i];
      this.drawTarget.DrawObject(sprite.GetX(), sprite.GetY(), sprite.GetRegion());
    }
    this.dirtySprites.clear();
  }

  AnimationTick(duration: number): void {
    for (let i = 0; i < this.sprites.length; i++) {
      this.sprites[i].advanceAnimation(duration);
    }
  }

  ChangeMatchingRegions(oldRegion: WebRoRegion, newRegion: WebRoRegion): void {
    for (let i = 0; i < this.sprites.length; i++) {
      this.sprites[i].replaceRegion(oldRegion, newRegion);
    }
  }

  getSprites(): WebRoSprite[] {
    return this.sprites;
  }

  markDirty(sprite: WebRoSprite): void {
    this.dirtySprites.add(sprite);
  }

  removeSprite(sprite: WebRoSprite): void {
    const index = this.sprites.indexOf(sprite);
    if (index >= 0) {
      this.sprites.splice(index, 1);
    }
    this.dirtySprites.delete(sprite);
  }
}

(globalThis as unknown as { WebRoCompositor?: typeof WebRoCompositor }).WebRoCompositor = WebRoCompositor;
