import { node } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface IStarterCounter extends ISGNNode {
  value: number;
  increment(): number;
  reset(): void;
}

/** Public fields and functions come from IStarterCounter. */
@node('StarterCounter', 'Node')
export class StarterCounter extends HsSGNode<IStarterCounter> {
  start(): void {
    this.top.value = 0;
  }

  increment(): number {
    this.top.value += 1;
    return this.top.value;
  }

  reset(): void {
    this.top.value = 0;
  }
}
