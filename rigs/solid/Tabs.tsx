import { FocusBoundary, onPress, ScreenControllerContext, useFocusable } from '@roku-sdk/navigation';
import { type Component, createEffect, createResource, createSignal, type JSX, onCleanup, onMount, useContext } from '@roku-sdk/solid';

interface Actions {
  selectedTab: () => string;
  selectTab: (id: string) => void;
}

interface Proof {
  report: (event: string) => void;
  load: () => Promise<string>;
  settle: () => void;
}

interface TabsProps extends Proof {
  mount: (options: {
    tabs: { id: string; screen: () => JSX.Element }[];
    tabBar: Component<Actions>;
    skipFocusOnTabChange: boolean;
    onTabSelected: (id: string) => void;
  }) => JSX.Element;
}

const Bar: Component<Actions & { report: Proof['report'] }> = props => {
  const { isFocused } = useFocusable({ onKey: {
    left: onPress(() => props.selectTab('Home')),
    right: onPress(() => props.selectTab('Search')),
  } });
  createEffect(() => {
    if (isFocused()) props.report('bar ' + props.selectedTab());
  });
  return (
    <group translation={[176, 155]}>
      <rectangle width={1568} height={94} color="#162E43" />
      <rectangle translation={[props.selectedTab() === 'Home' ? 0 : 260, 0]} width={260} height={94}
        color={isFocused() ? '#82F0D4' : '#295064'} />
      <label translation={[73, 22]} text="Home" color={isFocused() && props.selectedTab() === 'Home' ? '#091827' : '#F3FAFF'} />
      <label translation={[322, 22]} text="Search" color={isFocused() && props.selectedTab() === 'Search' ? '#091827' : '#F3FAFF'} />
      <label translation={[650, 22]} text={isFocused() ? 'Left / Right   Switch tabs       Down   Enter page' : 'Up   Return to tabs'} color="#C2D5E1" />
    </group>
  );
};

const Action: Component<{ id?: object; title: string; report: Proof['report']; load?: Proof['load'] }> = props => {
  const [count, update] = createSignal(0);
  const { isFocused, focus } = useFocusable({ focusId: props.id, onKey: { OK: onPress(() => update(count() + 1)) } });
  const [late] = createResource(() => !!props.load, async () => await props.load!());
  createEffect(() => {
    if (!late()) return;
    focus();
    props.report('late result');
  });
  createEffect(() => {
    if (isFocused()) props.report('focus ' + props.title + ' ' + count());
  });
  return (
    <group>
      <rectangle width={648} height={184} color={isFocused() ? '#82F0D4' : '#32536A'} />
      <rectangle translation={[6, 6]} width={636} height={172} color={isFocused() ? '#175459' : '#1C384E'} />
      <label translation={[44, 30]} text={props.title + '   ' + count()} font="font:LargeBoldSystemFont" />
      <label translation={[44, 108]} text={isFocused() ? 'OK   Add one' : late() ?? 'Available'} color="#C2D5E1" />
    </group>
  );
};

const Detail: Component<Proof & { home: boolean }> = props => {
  const first = {};
  const name = props.home ? 'Details' : 'Result';
  onMount(() => { if (!props.home) props.settle(); });
  onCleanup(() => props.report('release ' + name));
  return (
    <FocusBoundary initialFocus={first} navigation="horizontal">
      <group translation={[176, 281]}>
        <rectangle width={1568} height={556} color="#102639" />
        <label translation={[80, 64]} text={props.home ? 'HOME   /   DETAILS' : 'SEARCH   /   RESULT'} color="#82F0D4" />
        <label translation={[80, 144]} text={props.home ? 'Harbour lights' : 'Mountain trails'} font="font:LargeBoldSystemFont" />
        <group translation={[80, 274]}>
          <Action id={first} title={props.home ? 'Save' : 'Watch'} report={props.report} load={props.home ? props.load : undefined} />
        </group>
        <group translation={[772, 274]}><Action title={props.home ? 'Like' : 'Share'} report={props.report} /></group>
      </group>
    </FocusBoundary>
  );
};

const Page: Component<Proof & { home: boolean }> = props => {
  const screens = useContext(ScreenControllerContext);
  const name = props.home ? 'Home' : 'Search';
  const { isFocused } = useFocusable({ onKey: {
    OK: onPress(() => screens.pushScreen(() =>
      <Detail home={props.home} report={props.report} load={props.load} settle={props.settle} />)),
  } });
  createEffect(() => { if (isFocused()) props.report('focus ' + name); });
  onCleanup(() => props.report('release ' + name));
  return (
    <group translation={[176, 281]}>
      <rectangle width={1568} height={556} color="#102639" />
      <label translation={[80, 64]} text={name} color="#82F0D4" />
      <label translation={[80, 144]} text={props.home ? 'Harbour lights' : 'Mountain trails'} font="font:LargeBoldSystemFont" />
      <rectangle translation={[80, 274]} width={648} height={124} color={isFocused() ? '#82F0D4' : '#32536A'} />
      <label translation={[124, 309]} text={props.home ? 'OK   Open details' : 'OK   Open result'} color={isFocused() ? '#091827' : '#F3FAFF'} />
    </group>
  );
};

export const Tabs: Component<TabsProps> = props => (
  <group>
    <rectangle width={1920} height={1080} color="#081928" />
    <label translation={[176, 74]} text="HOSANNA   /   SOLID TABS" color="#82F0D4" />
    {props.mount({
      tabs: [
        { id: 'Home', screen: () => <Page home={true} report={props.report} load={props.load} settle={props.settle} /> },
        { id: 'Search', screen: () => <Page home={false} report={props.report} load={props.load} settle={props.settle} /> },
      ],
      tabBar: actions => <Bar selectedTab={actions.selectedTab} selectTab={actions.selectTab} report={props.report} />,
      skipFocusOnTabChange: true,
      onTabSelected: id => props.report('selected ' + id),
    })}
    <label translation={[176, 904]} text="Back   Return one page or close at root        Play   Close both histories" color="#C2D5E1" />
  </group>
);
