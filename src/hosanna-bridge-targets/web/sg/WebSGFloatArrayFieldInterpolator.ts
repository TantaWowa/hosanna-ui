import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import type { ISGNNode } from '../../common/sg-api';
import { floatArrayTrack } from './sceneGraphMotion';
import { WebSGNode } from './WebSGNode';

type WriteArray = (value: number[]) => void;

export class WebSGFloatArrayFieldInterpolator extends WebSGNode {
  @sgField key: number[] = [];
  @sgField keyValue: number[][] = [];
  @sgField fieldToInterp = '';
  @sgField reverse = false;
  @sgField fraction = 0;

  // A compiled channel resolves targets in its own component scope and
  // dispatches observer notifications through the script field binding.
  resolveTarget?: (id: string, field: string) => WriteArray | undefined;
  private draw?: (fraction: number) => void;

  override get _subType(): string {
    return 'FloatArrayFieldInterpolator';
  }

  override setParent(parent: ISGNNode, index?: number) {
    this.draw = undefined;
    super.setParent(parent, index);
  }

  protected override prepareRenderAfterFieldChange(field?: string) {
    if (field !== 'fraction') {
      if (field !== 'reverse') this.draw = undefined;
      return;
    }
    if (!this.fieldToInterp) return;
    this.draw ??= this.bind();
    const t = Math.max(0, Math.min(1, this.fraction));
    this.draw?.(this.reverse ? 1 - t : t);
  }

  private bind() {
    const [id, field] = this.fieldToInterp.split('.');
    const write = this.resolveTarget ? this.resolveTarget(id, field) : this.target(id, field);
    const sample = floatArrayTrack(this.key, this.keyValue);
    if (!write || !sample) return undefined;
    return (fraction: number) => {
      const value = sample(fraction);
      if (value) write(value);
    };
  }

  private target(id: string, field: string): WriteArray | undefined {
    for (let root = this.getParent(); root; root = root.getParent()) {
      const node = root.findNode(id);
      if (node?.hasField(field)) return value => node.setField(field, value);
    }
    return undefined;
  }
}
