import { createContext, createEffect, createResource, createSignal, onCleanup, useContext, type Component, type JSX } from '@roku-sdk/solid';

interface Place {
  id: string;
  title: string;
  art: string;
}

interface CardProps {
  item: Place;
  row: number;
  col: number;
  width: number;
  height: number;
  focused: () => boolean;
}

interface Album {
  name: string;
  load: () => Promise<string>;
  count: (event: string) => void;
}

export interface CellsProps extends Album {
  mount: (templates: { photo: Component<CardProps>; stamp: Component<CardProps> }, selected: (id: string) => void) => JSX.Element;
  onKey: (handler: (key: string, pressed: boolean) => boolean) => void;
  revise: () => void;
  dismiss: (options: { animated: boolean }) => void;
}

const AlbumContext = createContext<Album>();

function useAlbum(props: CardProps) {
  const album = useContext(AlbumContext)!;
  const count = album.count;
  count('mount');
  onCleanup(() => count('release'));
  createEffect(() => {
    const active = props.focused();
    count('subscribe');
    if (active) count('focus');
    onCleanup(() => count('unsubscribe'));
  });
  return album;
}

const Photo: Component<CardProps> = props => {
  const album = useAlbum(props);
  // Selecting after a hold settles this first card's request after its holder has been reused.
  const [late] = createResource(() => props.item.id === 'A0' && props.item.title === 'Paris II', async () => await album.load());
  const count = album.count;
  createEffect(() => { if (late()) count('late'); });
  return (
    <group>
      <rectangle width={props.width} height={props.height} color={props.focused() ? '#83F2C9' : '#20364A'} />
      <rectangle translation={[6, 6]} width={props.width - 12} height={props.height - 12} color="#163348" />
      <poster translation={[7, 7]} width={props.width - 14} height={props.height - 98} uri={props.item.art} loadDisplayMode="scaleToFill" />
      <label translation={[22, 174]} text={late() ?? props.item.title} color="#F1F6FA" />
      <label translation={[22, 214]} text={album.name + '   ' + props.row + ' / ' + props.col} color="#A5C8DB" />
    </group>
  );
};

const Stamp: Component<CardProps> = props => {
  const album = useAlbum(props);
  return (
    <group>
      <rectangle width={props.width} height={props.height} color={props.focused() ? '#FFD59D' : '#382F40'} />
      <rectangle translation={[6, 6]} width={props.width - 12} height={props.height - 12} color="#362B3F" />
      <poster translation={[10, 10]} width={128} height={props.height - 20} uri={props.item.art} loadDisplayMode="scaleToFill" />
      <label translation={[158, 24]} text={album.name} color="#FFD59D" />
      <label translation={[158, 68]} text={props.item.title} color="#F5EDF7" />
      <label translation={[158, 114]} text={props.row + ' / ' + props.col} color="#DEC2D9" />
    </group>
  );
};

export const Cells: Component<CellsProps> = props => {
  const [selection, select] = createSignal('Choose a card');
  props.onKey((key, down) => {
    if (!down) return false;
    if (key === 'play') props.revise();
    else if (key === 'back') props.dismiss({ animated: false });
    else return false;
    return true;
  });
  return (
    <group>
      <rectangle width={1920} height={1080} color="#091521" />
      <label translation={[120, 88]} text="HOSANNA   /   SOLID CELLS" color="#83F2C9" />
      <label translation={[120, 161]} text="Photographs" />
      <label translation={[120, 552]} text="Postcards" />
      <AlbumContext.Provider value={props}>
        {props.mount({ photo: Photo, stamp: Stamp }, id => select('Selected   ' + id))}
      </AlbumContext.Provider>
      <label translation={[120, 884]} text={selection()} color="#83F2C9" />
      <label translation={[120, 957]} text="Play   Revise A0      Hold   Scroll      OK   Select and settle      Back   Release" color="#A5BCD1" />
    </group>
  );
};
