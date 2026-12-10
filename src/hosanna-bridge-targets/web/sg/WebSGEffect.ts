import { IColor } from '@hs-src/hosanna-bridge-core/brs-api';
import { sgField, sgFieldReadOnly } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNEffect, SGGradientStyle } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';

/** Effect fields are consumed by attached Posters; this node has no visual backing. */
export class WebSGEffect extends WebSGGroup implements ISGNEffect {
  @sgFieldReadOnly readonly supported = true;
  @sgField borderRadius: number[] = [];
  @sgField borderWidth = 0;
  @sgField borderPadding = 0;
  @sgField borderColor: IColor = 0xffffffff;
  @sgField gradientColors: IColor[] = [];
  @sgField gradientStops: number[] = [];
  @sgField gradientAngle = 0;
  @sgField gradientCentre: [number, number] = [0.5, 0.5];
  // Roku 3820EU2 OS 16.0.4/852 reports this default; the docs list scalar 1.0.
  @sgField gradientRadius: [number, number] = [0.5, 0.5];
  @sgField gradientStyle: SGGradientStyle = SGGradientStyle.None;
  @sgField gradientFillContent = true;
  @sgField gradientFillBorder = false;

  private readonly onChangeCallbacks = new Set<() => void>();
  private batchingChanges = false;
  private pendingChange = false;

  override get _subType(): string {
    return 'Effect';
  }

  /** A shared Effect lets each Poster release only its own subscription. */
  addOnChangeCallback(callback: () => void): () => void {
    this.onChangeCallbacks.add(callback);
    return () => {
      this.onChangeCallbacks.delete(callback);
    };
  }

  protected override prepareRenderAfterFieldChange(fieldName?: string): void {
    super.prepareRenderAfterFieldChange(fieldName);
    if (this.batchingChanges) {
      this.pendingChange = true;
      return;
    }
    // Group field initializers run before this class initializes its subscribers.
    this.onChangeCallbacks?.forEach(callback => callback());
  }

  override setFields(fields: Record<string, unknown>): boolean {
    const updates: Record<string, unknown> = {};
    for (const key in fields) {
      const current = this.getField(key);
      const next = fields[key];
      const unchanged = Array.isArray(current) && Array.isArray(next)
        ? current.length === next.length && current.every((value, index) => value === next[index])
        : current === next;
      if (!unchanged) updates[key] = next;
    }
    const wasBatching = this.batchingChanges;
    this.batchingChanges = true;
    try {
      return super.setFields(updates);
    } finally {
      this.batchingChanges = wasBatching;
      if (!wasBatching && this.pendingChange) {
        this.pendingChange = false;
        this.onChangeCallbacks.forEach(callback => callback());
      }
    }
  }

  override render(): void { }

  override mount(): void { }

  override unmount(): void { }
}
