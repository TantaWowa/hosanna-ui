import { defineFlexGrid, floatingFocusStrategy, floatingFocusYStrategy } from '@roku-sdk/flex-grid';
import { onPress, ScreenControllerContext, useFocusActions, useFocusable } from '@roku-sdk/navigation';
import { type Component, createEffect, createResource, createSignal, type JSX, onCleanup, useContext } from '@roku-sdk/solid';

interface Card { id: string; title: string; art: string }
interface Actions { selectedTab: () => string; selectTab: (id: string) => void }
interface Proof {
  report: (text: string) => void;
  load: () => Promise<string>;
  settle: (text: string) => void;
  cancel: () => void;
  results: Card[];
  tabs: (options: {
    tabs: { id: string; screen: () => JSX.Element }[];
    tabBar: Component<Actions>;
    skipFocusOnTabChange: boolean;
  }) => JSX.Element;
  home: (card: Component<{ item: Card; focused: () => boolean }>, open: (item: Card) => void) => JSX.Element;
}

const Photo: Component<{ item?: Card; focused: () => boolean }> = props => (
  <group>
    <rectangle width={372} height={260} color={props.focused() ? '#8AF5CE' : '#20354B'} />
    <rectangle translation={[7, 191]} width={358} height={62} color="#172F41" />
    <poster translation={[7, 7]} width={358} height={184} uri={props.item?.art} loadDisplayMode="scaleToFill" />
    <label translation={[24, 201]} text={props.item?.title} color="#FFFFFF" />
  </group>
);

const Bar: Component<Actions & { report: Proof['report'] }> = props => {
  const { isFocused } = useFocusable({ onKey: {
    left: onPress(() => props.selectTab('Home')),
    right: onPress(() => props.selectTab('Search')),
  } });
  createEffect(() => { if (isFocused()) props.report('tab ' + props.selectedTab()); });
  return (
    <group translation={[162, 84]}>
      <rectangle width={1596} height={88} color="#20354B" />
      <rectangle translation={[props.selectedTab() === 'Home' ? 0 : 244, 0]} width={244} height={88} color="#295E69" />
      <rectangle translation={[props.selectedTab() === 'Home' ? 0 : 244, 80]} width={244} height={8}
        color={isFocused() ? '#8AF5CE' : '#295E69'} />
      <label translation={[76, 19]} text="Home" color="#FFFFFF" />
      <label translation={[312, 19]} text="Search" color="#FFFFFF" />
      <label translation={[1100, 19]} text="HOSANNA    /    SOLID" color="#A3C4D4" />
    </group>
  );
};

const Details: Component<{ item: Card; load: Proof['load']; cancel: Proof['cancel']; report: Proof['report'] }> = props => {
  const { isFocused } = useFocusable();
  const [note] = createResource(async () => await props.load());
  createEffect(() => { if (isFocused()) props.report('details ' + props.item.id); });
  createEffect(() => { if (note()) props.report('loaded ' + note()); });
  onCleanup(() => {
    props.cancel();
    props.report('released Details');
  });
  return (
    <group translation={[162, 268]}>
      <rectangle translation={[0, -80]} width={1596} height={700} color="#091826" />
      <rectangle translation={[928, 0]} width={668} height={588} color="#132A40" />
      <poster width={928} height={588} uri={props.item.art} loadDisplayMode="scaleToFill" />
      <label translation={[1004, 100]} text="DETAILS" color="#A3C4D4" />
      <label translation={[1004, 178]} text={props.item.title} font="font:LargeBoldSystemFont" />
      <label translation={[1004, 268]} text={note() ?? 'Waiting for Search'} color="#A3C4D4" />
      <rectangle translation={[1004, 396]} width={520} height={90} color={isFocused() ? '#8AF5CE' : '#20354B'} />
      <rectangle translation={[1011, 403]} width={506} height={76} color="#20354B" />
      <label translation={[1044, 416]} text="Back   Return to card" />
    </group>
  );
};

const Home: Component<Proof> = props => {
  const screens = useContext(ScreenControllerContext);
  const { isActive } = useFocusActions();
  createEffect(() => { if (isActive()) props.report('active Home'); });
  onCleanup(() => props.report('released Home'));
  return (
    <group>
      <label translation={[162, 200]} text="Home    /    Previous card" color="#A3C4D4" />
      {props.home(Photo, item => screens.pushScreen(() => <Details item={item} load={props.load} cancel={props.cancel} report={props.report} />))}
    </group>
  );
};

const Grid = defineFlexGrid<Card>();
const Search: Component<Proof> = props => {
  const results = {};
  const [choice, choose] = createSignal('OK   Deliver result to Details');
  const { isActive } = useFocusActions();
  createEffect(() => { if (isActive()) props.report('active Search'); });
  onCleanup(() => props.report('released Search'));
  return (
    <group>
      <label translation={[162, 200]} text="Search    /    FlexGrid" color="#A3C4D4" />
      <group translation={[162, 268]} clippingRect={[0, 0, 1596, 260]}>
        <Grid id="journeySearch" focusId={results} numRows={1} numCols={props.results.length}
          width={1596} height={260} cellSize={[372, 260]} cellSpacing={[36, 0]} rows={[props.results]}
          focus={{ horizontal: { strategy: floatingFocusStrategy }, vertical: { strategy: floatingFocusYStrategy } }}
          getCellComponent={() => Photo} declineUnhandledNavigation={true}
          onFocusChanged={(_, col) => props.report('result ' + col)}
          onItemSelected={(_, col, item) => {
            choose('Selected   ' + item?.title);
            props.report('selected result ' + col);
            props.settle('Result   ' + item?.title);
            return true;
          }} />
      </group>
      <label translation={[162, 598]} text={choice()} color="#8AF5CE" />
    </group>
  );
};

export const Journey: Component<Proof> = props => (
  <group>
    <rectangle width={1920} height={1080} color="#091826" />
    {props.tabs({
      tabs: [
        { id: 'Home', screen: () => <Home {...props} /> },
        { id: 'Search', screen: () => <Search {...props} /> },
      ],
      tabBar: actions => <Bar selectedTab={actions.selectedTab} selectTab={actions.selectTab} report={props.report} />,
      skipFocusOnTabChange: true,
    })}
    <label translation={[162, 932]} text="Up   Tabs       Down   Enter       OK   Select       Play   Refresh B0       Back   Return" color="#A3C4D4" />
  </group>
);
