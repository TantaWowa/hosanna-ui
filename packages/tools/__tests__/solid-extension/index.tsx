import { createSignal, onCleanup } from '@roku-sdk/solid';
import { useService } from '@tantawowa/hosanna-solid';

interface Timer {
  setTimer(callback: () => void, ms: number, repeat: boolean): number;
  clearTimeout(id: number): void;
}

export function useElapsed() {
  const timer = useService<Timer>('timerService');
  const [seconds, update] = createSignal(0);
  const id = timer.setTimer(() => update(seconds() + 1), 1000, true);
  onCleanup(() => timer.clearTimeout(id));
  return seconds;
}

export interface MeterProps {
  count: number;
  seconds: number;
}

export function Meter(props: MeterProps) {
  return (
    <group>
      <rectangle width={800} height={12} color="#30445D" />
      <rectangle width={100 * (props.count % 8 + 1)} height={12} color="#67DDC0" />
      <label translation={[0, 60]} text={'Remote presses   ' + props.count} />
      <label translation={[0, 126]} text={'Screen time   ' + props.seconds + ' s'} />
    </group>
  );
}
