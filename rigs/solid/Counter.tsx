import { createSignal, type Component } from '@roku-sdk/solid';
import { SignalValue } from './SignalValue';

export interface CounterProps {
  title: string;
  initial: number;
  ready: (increment: () => void) => void;
}

export const Counter: Component<CounterProps> = props => {
  const [count, setCount] = createSignal(props.initial);
  props.ready(() => setCount((count() + 1) % 6));
  return (
    <group translation={[480, 246]}>
      <rectangle width={960} height={422} color="#122436" />
      <rectangle width={8} height={422} color="#67DDC0" />
      <label translation={[72, 58]} text="HOSANNA   /   SOLID TSX" />
      <label translation={[72, 126]} text={props.title} />
      <SignalValue count={count()} />
    </group>
  );
};
