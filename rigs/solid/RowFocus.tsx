import type { Component, JSX } from '@roku-sdk/solid';

interface CardProps {
  item: { title: string; imageUrl: string };
  width: number;
  height: number;
}

interface RowFocusProps {
  mount: (card: Component<CardProps>, options: {
    posters: { animation: 'hybrid'; entry: 'previous' | 'leadingEdge' };
    landscapes: { animation: 'hybrid'; entry: 'previous' | 'leadingEdge' };
    nearest: { animation: 'floating'; entry: 'previous' | 'closest' };
  }) => JSX.Element;
}

const Card: Component<CardProps> = props => (
  <group>
    <poster width={props.width} height={props.height} uri={props.item.imageUrl} loadDisplayMode="scaleToZoom" />
    <rectangle width={props.width} height={props.height} color="#06162A99" />
    <label width={props.width} height={props.height} text={props.item.title} horizAlign="center" vertAlign="center" />
  </group>
);

export const RowFocus: Component<RowFocusProps> = props => (
  <group>
    <rectangle width={1920} height={1080} color="#091521" />
    <label translation={[170, 72]} text="ROW FOCUS    /    SOLID" color="#83F2C9" />
    <label translation={[170, 246]} text="Previous card" />
    <label translation={[170, 449]} text="First full card" />
    <label translation={[170, 652]} text="Closest card" />
    <label translation={[170, 855]} text="Default" />
    <label translation={[170, 978]} text="Right   Scroll       Up / Down   Change row       OK   Refresh D1" color="#A5BCD1" />
    <rectangle translation={[695, 152]} width={3} height={800} color="#83F2C9" />
    {props.mount(Card, {
      posters: { animation: 'hybrid', entry: 'previous' },
      landscapes: { animation: 'hybrid', entry: 'leadingEdge' },
      nearest: { animation: 'floating', entry: 'closest' },
    })}
  </group>
);
