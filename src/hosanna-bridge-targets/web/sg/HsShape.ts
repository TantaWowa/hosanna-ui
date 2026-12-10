import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { ISGNShape } from '../../common/sg-api';
import { WebSGGroup } from './WebSGGroup';
import { normalizeCornerRadius, resolveShapeSpecFields, scaleCornerRadii } from '@hs-src/hosanna-ui/lib/shapes/ShapePatchResolver';
import { resolveShapeStyleSpec } from '@hs-src/hosanna-ui/lib/shapes/ShapeLoader';
import { ShapeCornerRadius, ShapeShadow } from '@hs-src/hosanna-ui/lib/shapes/ShapeTypes';

export class HsShape extends WebSGGroup implements ISGNShape {
  @sgField kind = 'roundRect' as const;
  @sgField fillColor = '#00000000';
  @sgField cornerRadius: ShapeCornerRadius = 0;
  @sgField strokeColor?: string;
  @sgField strokeWidth = 0;
  @sgField shadows: ShapeShadow[] = [];
  @sgField shapeStyleKey?: string;
  @sgField fallbackUri?: string;
  @sgField height = 0;
  @sgField width = 0;

  override get _subType(): string {
    return 'hs_shape';
  }

  override render(): void {
    if (!this.div) {
      this.mount();
    }
    if (!this.div) {
      return;
    }

    const style = this._style;
    const d = this.getDpiScale();
    style.left = this.translation[0] * d + 'px';
    style.top = this.translation[1] * d + 'px';
    style.position = 'absolute';
    style.width = `${this.width * d}px`;
    style.height = `${this.height * d}px`;
    const spec = resolveShapeSpecFields(resolveShapeStyleSpec(this.shapeStyleKey) ?? {
      kind: this.kind,
      fillColor: this.fillColor,
      cornerRadius: this.cornerRadius,
      strokeColor: this.strokeColor,
      strokeWidth: this.strokeWidth,
      shadows: this.shadows,
    });
    style.backgroundColor = spec.fillColor;
    style.opacity = this.opacity.toString();
    style.boxSizing = 'border-box';
    style.borderRadius = toCssBorderRadius(spec.cornerRadius, this.width, this.height, d);
    style.border = spec.strokeColor && spec.strokeWidth > 0
      ? `${spec.strokeWidth * d}px solid ${spec.strokeColor}`
      : 'none';
    style.boxShadow = toCssBoxShadow(spec.shadows, d);
    style.transform = `
      rotate(${(-this.rotation * 180) / Math.PI}deg)
      scale(${this.scale[0]}, ${this.scale[1]})`;
    style.visibility = this.visible ? 'visible' : 'hidden';
    style.display = this.visible ? 'block' : 'none';
    style.overflow = 'visible';
  }
}

function toCssBorderRadius(radius: ShapeCornerRadius, width: number, height: number, scale: number): string {
  const scaled = scaleCornerRadii(normalizeCornerRadius(radius, width, height), width, height);
  return `${scaled[0] * scale}px ${scaled[1] * scale}px ${scaled[2] * scale}px ${scaled[3] * scale}px`;
}

function toCssBoxShadow(shadows: ShapeShadow[] | undefined, scale: number): string {
  if (!Array.isArray(shadows) || shadows.length === 0) {
    return 'none';
  }
  return shadows.map((shadow) => {
    const inset = shadow.inset ? 'inset ' : '';
    const spread = shadow.spread ?? 0;
    return `${inset}${shadow.x * scale}px ${shadow.y * scale}px ${shadow.blur * scale}px ${spread * scale}px ${shadow.color}`;
  }).join(', ');
}
