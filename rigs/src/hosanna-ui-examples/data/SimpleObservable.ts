import { HsObservable } from '@hs-src/hosanna-ui/hosanna-api';
import { observableField } from '@hs-src/hosanna-ui/lib/decorators';

export interface ISomeObservable {
  name: string;
  counter: number;
}

export class SimpleObservable extends HsObservable {
  @observableField
  counter = 0;

  @observableField
  name = 'John Doe';


  resetCounter() {
    this.counter = 0;
  }
}
