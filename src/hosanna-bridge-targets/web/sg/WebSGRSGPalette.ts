import { copyOnReadForSGField } from '@hs-src/hosanna-bridge-lib/sg-field-copy';
import { WebSGNode } from './WebSGNode';

/** A nonvisual contextual node. Color names are case-insensitive, but
 * the map also retains application-defined entries and non-color values. */
export class WebSGRSGPalette extends WebSGNode {
  private readonly listeners = new Set<() => void>();

  constructor() {
    super();
    this.customFields.colors = undefined;
  }

  override get _subType(): string {
    return 'RSGPalette';
  }

  get colors(): Record<string, unknown> | undefined {
    return copyOnReadForSGField(this.customFields.colors);
  }

  set colors(value: Record<string, unknown> | undefined) {
    if (value === undefined && this.customFields.colors === undefined) return;
    const entries = value && Object.entries(value).map(([key, item]) => [key.toLowerCase(), item]);
    this.customFields.colors = entries && copyOnReadForSGField(Object.fromEntries(entries));
    this.nodeFieldObserverManager.notifyChange('colors', this.colors);
    this.listeners.forEach(listener => listener());
  }

  color(name: string): string | number | undefined {
    const value = this.customFields.colors?.[name.toLowerCase()];
    return typeof value === 'string' || typeof value === 'number' ? value : undefined;
  }

  onColorsChanged(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Scene and local palette fields notify on replacement and on edits to
 * the referenced palette, including edits made by a different owner. */
export class WebSGPaletteBinding {
  private palette?: WebSGRSGPalette;
  private detach?: () => void;

  constructor(private readonly changed: (palette?: WebSGRSGPalette) => void) {}

  get value() {
    return this.palette;
  }

  set value(palette: WebSGRSGPalette | undefined) {
    if (palette === this.palette) return;
    this.dispose();
    this.palette = palette;
    this.detach = palette?.onColorsChanged(() => this.changed(palette));
    this.changed(palette);
  }

  dispose() {
    this.detach?.();
    this.detach = undefined;
    this.palette = undefined;
  }
}
