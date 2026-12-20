import { createMemo, createSignal, onCleanup } from '@roku-sdk/solid';
import { onPress } from '@roku-sdk/navigation';
import { Catalog } from '@hs-generated-async/AsyncManagerCommands';
import { Meter, useElapsed } from '@example/meter';
import {
  Application, Screen, TabController, Tab, CollectionView, Shelf, Grid,
  useCommand, createTaskResource, useCollection, useDialog, useFocus, useFocusManager,
  useNavigation, useScreen, useService, useTabs, type CollectionCellProps, type CollectionPosition,
} from '@tantawowa/hosanna-solid';
import type { Movie } from '../src/app/Movie';

function Activity() {
  const tabs = useTabs();
  const seconds = useElapsed();
  const [presses, count] = createSignal(0);
  useFocus({ focusId: 'meter', onKey: {
    OK: onPress(() => count(presses() + 1)),
    play: onPress(() => tabs.selectTab('movies')),
  } });
  return <group>
    <rectangle width={1920} height={1080} color="0x0A1725FF" />
    <poster translation={[1040,0]} width={880} height={1080} loadDisplayMode="scaleToZoom" uri="pkg:/assets/images/starter/forest.jpg" />
    <label translation={[120,210]} text="ACTIVITY     /     @example/meter" color="0x83E2C4FF" />
    <label translation={[120,286]} font="font:LargeBoldSystemFont" text="Remote check" />
    <group translation={[120,420]}><Meter count={presses()} seconds={seconds()} /></group>
    <label translation={[120,820]} text="OK   Add a press       PLAY   Return to movies" color="0xCAD9EDFF" />
  </group>;
}

function Details(props: { movie: Movie; refresh: () => void }) {
  const dialog = useDialog();
  const tabs = useTabs();
  const [note, update] = createSignal('OK   Refresh the catalog');
  const button = useFocus({ focusId: 'refresh', onKey: {
    OK: onPress(() => {
      if (dialog.open({
        title: 'Refreshing the catalog', message: 'You can return to details while the Task runs.',
        onClose: index => update(index === undefined ? 'Back returned to details' : 'Refresh requested'),
      })) props.refresh();
    }),
    play: onPress(() => tabs.selectTab('activity')),
  } });
  return <group>
    <rectangle width={1920} height={1080} color="0x0A1725FF" />
    <poster translation={[120,90]} width={1680} height={556} loadDisplayMode="scaleToZoom" uri={props.movie.poster} />
    <label translation={[120,694]} text="DETAILS" font="font:SmallBoldSystemFont" color="0x83E2C4FF" />
    <label translation={[120,746]} text={props.movie.title} font="font:LargeBoldSystemFont" />
    <rectangle translation={[120,852]} width={550} height={84} color={button.isFocused() ? '0x146D65FF' : '0x203449FF'} />
    <label translation={[148,852]} width={506} height={84} vertAlign="center" text={note()} />
    <label translation={[1040,875]} width={760} horizAlign="right" text="PLAY   Activity       BACK   Movies" color="0xCAD9EDFF" />
  </group>;
}

function position(entry: CollectionPosition<Movie> | undefined) {
  if (!entry) return 'None';
  return entry.rowId + ' ' + (entry.index + 1) + '    /    ' + entry.item.title;
}

function Gallery() {
  const history = useService<{ closed: number }>('movieHistory');
  const nav = useNavigation();
  const dialog = useDialog();
  const focus = useFocusManager();
  const list = useCollection<Movie>();
  const [categoryId, select] = createSignal('Coast');
  const loadMovies = useCommand<string, Movie[]>(Catalog.LoadMovies, 'cinema');
  const [movies, controls] = createTaskResource(() => categoryId(), loadMovies);
  const empty: Movie[] = [];
  const grid = createMemo(() => (movies() ?? empty).filter(movie => movie.inGrid));
  const status = () => {
    const source = movies()?.[0];
    if (movies.loading) return 'Loading ' + categoryId() + (source ? '    /    Showing ' + source.category : '');
    if (movies.state === 'errored') return 'Premieres unavailable    /    PLAY   Retry';
    return source ? source.category + '    /    ' + source.worker : 'Archive empty';
  };
  const choose = (entry: CollectionPosition<Movie>) => {
    if (entry.rowId === 'Grid' && entry.item.id === 'film-47' && entry.item.category === 'Revised') {
      if (dialog.open({ title: 'Moving High tide 47', message: 'This film will stay on the shelf.' })) select('Shelf only');
      return;
    }
    nav.push(() => <Details movie={list.selected()?.item ?? entry.item} refresh={() => select('Revised')} />);
  };
  const screen = useScreen();
  screen.onKey((key, down) => {
    if (!down) return false;
    if (key === 'play') {
      if (movies.state === 'errored') controls.refetch();
      else if (categoryId() === 'Storm') select('Premieres');
      else if (categoryId() === 'Premieres') select('Archive');
      else if (categoryId() === 'Archive') select('Coast');
      else select('Storm');
    } else if (key === 'back') screen.dismiss({ animated: false });
    else return false;
    return true;
  });
  onCleanup(() => { history.closed = history.closed + 1; });
  const [released, count] = createSignal(0);
  function Card(props: CollectionCellProps<Movie>) {
    onCleanup(() => count(previous => previous + 1));
    return <group>
      <rectangle width={props.width} height={props.height} color={props.focused() ? '0x11665FFF' : '0x1F354DFF'} />
      <poster translation={[6,6]} width={props.width - 12} height={props.height - 70} loadDisplayMode="scaleToZoom" uri={props.item.poster} />
      <rectangle width={props.width} height={7} color={props.focused() ? '0xFBC45BFF' : '0x1F354DFF'} />
      <label translation={[22,props.height - 64]} width={props.width - 44} height={64} vertAlign="center" font="font:MediumBoldSystemFont"
        color="0xF0F5FFFF" text={props.item.title} />
    </group>;
  }
  return <group>
    <rectangle width={1920} height={1080} color="0x0A1725FF" />
    <rectangle translation={[120,74]} width={50} height={7} color="0xFBC45BFF" />
    <label translation={[120,104]} font="font:LargeBoldSystemFont" text="Field films" />
    <label translation={[120,171]} color="0x83E2C4FF" text={status()} />
    <label translation={[940,105]} width={860} horizAlign="right" color="0xFBC45BFF" text={'Focus    ' + (focus.focusedId() === 'films' ? position(list.focused()) : 'Away')} />
    <label translation={[940,165]} width={860} horizAlign="right" color="0xCAD9EDFF" text={'Selected    ' + position(list.selected())} />
    <CollectionView id="films" controller={list} width={1680} height={620} translation={[120,245]} rowSpacing={24} onItemSelected={choose}>
      <Shelf id="Shelf" items={movies() ?? empty} cell={Card} cellSize={[402,298]} spacing={24} />
      <Grid id="Grid" items={grid()} cell={Card} cellSize={[402,298]} columns={4} spacing={24} />
    </CollectionView>
    <rectangle translation={[120,902]} width={1680} height={2} color="0x324860FF" />
    <label translation={[120,938]} font="font:SmallSystemFont" text="OK   Details       PLAY   Next category       BACK   Exit" />
    <label translation={[1170,938]} width={630} horizAlign="right" font="font:SmallSystemFont" color="0xA6C4DEFF"
      text={'Cells released   ' + released() + '    Visits closed   ' + history.closed} />
  </group>;
}

export function Movies() {
  return <Application><Screen id="fieldFilms">
    <TabController initialTab="movies" transition={{ type: 'slide', duration: 440 }}>
      <Tab id="movies" screen={Gallery} />
      <Tab id="activity" screen={Activity} />
    </TabController>
  </Screen></Application>;
}
