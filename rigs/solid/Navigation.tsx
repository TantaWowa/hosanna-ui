import { FocusBoundary, onPress, RootFocusBoundary, ScreenControllerContext, ScreenControllerProvider, useFocusActions, useFocusable } from '@roku-sdk/navigation';
import { type Component, createSignal, onCleanup, onMount, useContext } from '@roku-sdk/solid';

interface Proof {
  dialog: () => void;
  report: (event: string) => void;
}

const Card: Component<{ id: object; title: string; open: (title: string) => void }> = props => {
  const { isFocused, hasReturnFootprint } = useFocusable({
    focusId: props.id,
    onKey: { OK: onPress(() => props.open(props.title)) },
  });
  return (
    <group>
      <rectangle width={422} height={216} color={isFocused() ? '#7FE3CB' : '#16364B'} />
      <rectangle translation={[6, 6]} width={410} height={204} color={isFocused() ? '#19536A' : '#16364B'} />
      <label translation={[36, 46]} text={props.title} color="#F1F6F9" font="font:LargeBoldSystemFont" />
      <label translation={[36, 132]} text={isFocused() ? 'OK   Open details' : hasReturnFootprint() ? 'Return here' : 'Available'}
        color={isFocused() ? '#B2F5E5' : '#A4BFCF'} />
    </group>
  );
};

const Panel: Component<Proof & { title: string; action: object }> = props => {
  const [actions, setActions] = createSignal(0);
  useFocusable({
    focusId: props.action,
    onKey: {
      OK: onPress(() => {
        setActions(actions() + 1);
        props.report('panel input ' + actions());
      }),
      play: onPress(() => props.dialog()),
    },
  });
  onCleanup(() => props.report('panel cleanup'));
  return (
    <group>
      <rectangle width={1920} height={1080} color="#010A174C" />
      <group translation={[1150, 156]}>
        <rectangle width={606} height={714} color="#193F5BEA" />
        <rectangle width={8} height={714} color="#7FE3CB" />
        <label translation={[56, 62]} text="DETAILS" color="#7FE3CB" />
        <label translation={[56, 148]} text={props.title} font="font:LargeBoldSystemFont" />
        <label translation={[56, 266]} text={'Panel actions   ' + actions()} />
        <rectangle translation={[56, 388]} width={490} height={88} color="#7FE3CB" />
        <rectangle translation={[62, 394]} width={478} height={76} color="#19536A" />
        <label translation={[84, 410]} text="OK   Add one" />
        <label translation={[56, 538]} text="Play   Open dialog" />
        <label translation={[56, 608]} text="Back   Return to Home" color="#BBD2E2" />
      </group>
    </group>
  );
};

const Home: Component<{ id: object; open: (title: string) => void; report: Proof['report'] }> = props => {
  const first = {};
  const second = {};
  const screens = useContext(ScreenControllerContext);
  const [opens, setOpens] = createSignal(0);
  onMount(() => {
    screens.onScreenCovered(() => props.report('covered'));
    screens.onScreenUncovered(() => props.report('uncovered'));
  });
  onCleanup(() => props.report('home cleanup'));
  const open = (title: string) => {
    setOpens(opens() + 1);
    props.report('open ' + title + ' ' + opens());
    props.open(title);
  };
  return (
    <FocusBoundary focusId={props.id} initialFocus={first} navigation="horizontal">
      <group>
        <rectangle width={1920} height={1080} color="#091A2A" />
        <group translation={[144, 204]}>
          <label text="HOSANNA    /    SOLID NAVIGATION" color="#7FE3CB" />
          <label translation={[0, 82]} text="Home" font="font:LargeBoldSystemFont" />
          <group translation={[0, 190]}><Card id={first} title="Lakeview" open={open} /></group>
          <group translation={[452, 190]}><Card id={second} title="Harbour" open={open} /></group>
          <label translation={[0, 470]} text={'Details opened   ' + opens()} />
          <label translation={[0, 578]} text="Left / Right   Choose      Back   Close" color="#A4BFCF" />
        </group>
      </group>
    </FocusBoundary>
  );
};

const Pages: Component<Proof & { home: object }> = props => {
  const screens = useContext(ScreenControllerContext);
  const root = useFocusActions();
  // Fantasy TV's page pattern. Home is an entry and focus returns before pop.
  const open = (title: string) => {
    const previous = root.focusedId();
    if (!previous) return;
    const panel = {};
    const action = {};
    const close = () => {
      root.setFocus(previous);
      screens.popScreen();
    };
    screens.pushScreen(() => (
      <FocusBoundary focusId={panel} initialFocus={action} onUnhandledKey={{ back: onPress(close) }}>
        <Panel title={title} action={action} dialog={props.dialog} report={props.report} />
      </FocusBoundary>
    ));
    root.setFocus(panel);
  };
  screens.setScreen(() => <Home id={props.home} open={open} report={props.report} />);
  return <group>{screens.getScreen()}</group>;
};

export const Navigation: Component<Proof> = props => {
  const home = {};
  return (
    <RootFocusBoundary initialFocus={home}>
      <ScreenControllerProvider fallback={() => <label text="Empty stack" />}>
        <Pages home={home} dialog={props.dialog} report={props.report} />
      </ScreenControllerProvider>
    </RootFocusBoundary>
  );
};
