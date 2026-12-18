import { createEffect, createResource, createSignal, onCleanup, type Component } from '@roku-sdk/solid';
import { SignalValue } from './SignalValue';

export interface CounterProps {
  launchArgs: { contentId?: string };
  onKey: (handler: (key: string, pressed: boolean) => boolean) => void;
  dismiss: (options?: { animated: boolean }) => void;
  load: (count: number) => Promise<string>;
  cover: () => void;
  dialog: () => void;
  report: (event: string) => void;
}

export const Counter: Component<CounterProps> = props => {
  const [count, setCount] = createSignal(0);
  const [title] = createResource(() => count() || false, async value => await props.load(value));
  const [ready, setReady] = createSignal(false);
  props.report('mount');
  onCleanup(() => props.report('cleanup'));
  setTimeout(() => {
    setReady(true);
    props.report('timer');
  }, 80);
  createEffect(() => {
    if (title()) props.report('update');
  });
  props.onKey((key, pressed) => {
    if (!pressed) return false;
    if (key === 'ok' || key === 'play') {
      props.report('press');
      setCount(count() + 1);
      if (key === 'play') props.dismiss({ animated: false });
    } else if (key === 'back') props.dismiss({ animated: false });
    else if (key === 'right') props.cover();
    else if (key === 'left') props.dialog();
    else return false;
    return true;
  });
  return (
    <group>
      <rectangle width={1920} height={1080} color="#091521" />
      <group translation={[390, 186]}>
        <rectangle width={1140} height={570} color="#122436" />
        <rectangle width={8} height={570} color="#67DDC0" />
        <label translation={[72, 58]} text="HOSANNA   /   SOLID TSX" color="#67DDC0" />
        <label translation={[72, 134]} text={title.loading ? 'Loading title…' : title() ?? props.launchArgs.contentId ?? 'Launch title'} />
        <SignalValue count={count()} />
        <label translation={[72, 454]} text={ready() ? 'BaseApp timer fired' : 'Waiting for timer'} color="#A5BCD1" />
      </group>
      <label translation={[462, 806]} text="OK   Update      Left   Dialog      Right   Cover" />
      <label translation={[462, 872]} text="Play   Load and leave      Back   Close" color="#A5BCD1" />
    </group>
  );
};
