import { type CellRenderProps, type FlexGridConfig, type FlexGridHandle, createFlexGrid, defineFlexGrid, fixedFocusStrategy, floatingFocusStrategy, floatingFocusYStrategy } from '@roku-sdk/flex-grid';
import { createFocusHighlightPlugin } from '@roku-sdk/flex-grid/focus-highlight';
import { RootFocusBoundary, onPress, useFocusActions, useFocusable } from '@roku-sdk/navigation';
import { type Component, createSignal, Show } from '@roku-sdk/solid';

interface Trip { city: string; art: string }
interface Proof { report: (event: string) => void }

const Grid = defineFlexGrid<Trip>();
const Card: Component<CellRenderProps<Trip>> = props => (
  <group>
    <rectangle width={props.width} height={props.height} color="#193447" />
    <Show when={props.item}>
      <poster width={props.width} height={props.height - 72} uri={props.item?.art} loadDisplayMode="scaleToFill" />
    </Show>
    <label translation={[18, props.height - 56]} text={props.item?.city ?? 'Loading'} color={props.focused() ? '#84F2D2' : '#F4F8FA'} />
    <label translation={[254, props.height - 56]} text={props.row + ' / ' + props.col} color="#BBD4E2" />
  </group>
);
const getCard = () => Card;
const trips = (row: number) => Array.from({ length: 14 }, (_, col) => {
  const city = (row + col) % 2 === 0 ? 'Paris' : 'London';
  return { city, art: 'pkg:/assets/images/rigs/' + city.toLowerCase() + '.jpg' };
});
const rows = [trips(0), undefined, trips(2), trips(3), trips(4), trips(5)];

const Shelf: Component<Proof & { region: object }> = props => {
  const actions = useFocusActions();
  const menu = {};
  const [fixed, setFixed] = createSignal(false);
  const [message, show] = createSignal('Choose a card');
  const [grid, setGrid] = createSignal<FlexGridHandle<Trip>>();
  const [target, jump] = createSignal<[number, number]>();
  const { isFocused } = useFocusable({
    focusId: menu,
    onKey: {
      down: onPress(() => actions.setFocus(props.region)),
      OK: onPress(() => {
        setFixed(!fixed());
        show('Choose a card');
        actions.setFocus(props.region);
      }),
    },
  });
  const loadAndJump = () => {
    const handle = grid();
    if (!handle) return;
    handle.updateRows(1, [trips(1)]);
    if (fixed() || target()) handle.jumpTo(3, 2, false);
    else jump([3, 2]);
    show('Loaded row 1   /   Jumped to 3, 2');
    props.report('loaded');
  };
  const config: FlexGridConfig<Trip> = {
    id: 'tripGrid', focusId: props.region, numRows: rows.length, numCols: 14,
    width: 1680, height: 568, cellSize: [396, 268], cellSpacing: [32, 32],
    focus: { horizontal: { strategy: floatingFocusStrategy }, vertical: { strategy: floatingFocusYStrategy } },
    smoothScroll: true, smoothScrollConfig: { holdDelay: 500, msPerStep: 160 },
    getCellComponent: getCard,
    handleAdditionalKeyEvents: ['play'],
    onUnhandledAdditionalKey: (_, down) => { if (down) loadAndJump(); },
    plugins: [createFocusHighlightPlugin({
      layer: 'back',
      render: ({ width, height }) => <rectangle translation={[-8, -8]} width={width() + 16} height={height() + 16} color="#83F2C9" />,
    })],
    onEdgeReached: edge => {
      props.report('edge ' + edge);
      if (edge === 'top' || edge === 'left') actions.setFocus(menu);
    },
    onFocusChanged: (r, c) => props.report('focus ' + r + '/' + c),
    onItemSelected: (r, c, item) => {
      const text = 'Selected   ' + (item?.city ?? 'Loading') + '   ' + r + ' / ' + c;
      show(text);
      props.report(text);
      return true;
    },
  };
  const Fixed = () => {
    const handle = createFlexGrid<Trip>({
      ...config, id: 'fixedTrips', initialFocus: [0, 1],
      focus: { horizontal: { strategy: fixedFocusStrategy }, vertical: { strategy: fixedFocusStrategy } },
    });
    handle.updateRows(0, rows);
    setGrid(handle);
    return handle.element;
  };
  return (
    <group>
      <rectangle width={1920} height={1080} color="#091825" />
      <label translation={[120, 76]} text="HOSANNA    /    FLEXGRID" color="#83F2C9" />
      <label translation={[120, 151]} text="City cards" font="font:LargeBoldSystemFont" />
      <group translation={[1334, 128]}>
        <rectangle width={466} height={82} color={isFocused() ? '#83F2C9' : '#193447'} />
        <label width={466} height={82} horizAlign="center" vertAlign="center" color={isFocused() ? '#091825' : '#E4F2FC'}
          text={isFocused() ? 'OK   Switch focus mode' : fixed() ? 'Fixed focus' : 'Floating focus'} />
      </group>
      <group translation={[120, 277]} clippingRect={[-12, -12, 1704, 592]}>
        <Show when={!fixed()} fallback={<Fixed />}>
          <Grid {...config} gridHandleRef={handle => {
            if (handle) setGrid(handle);
            props.report(handle ? 'mounted' : 'released');
          }} rows={rows} jumpTo={target} />
        </Show>
      </group>
      <label translation={[120, 896]} text={message()} color="#83F2C9" />
      <label translation={[120, 956]} text="Hold   Scroll       Play   Load and jump       OK   Select       Left or Up at edge   Focus mode" color="#BBD4E2" />
    </group>
  );
};

export const Shelves: Component<Proof> = props => {
  const region = {};
  return <RootFocusBoundary initialFocus={region}><Shelf region={region} report={props.report} /></RootFocusBoundary>;
};
