import { Journey } from '@hs-generated/solid/Journey';
import type { CollectionViewEvent } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionEventType, ICollectionViewFocusIndicatorAppearance, type ICollectionViewDataSourceRow, VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { mountSolidCollection, type SolidCellTemplate, withSolidRowFocus } from '@hs-src/hosanna-solid/SolidCollectionView';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { mountSolidTabs } from '@hs-src/hosanna-solid/SolidTabs';

type Card = { id: string; title: string; art: string };

function cards(id: string, art: string[]): Card[] {
  const items: Card[] = [];
  for (let col = 0; col < 18; col++) {
    const title = id + col;
    items.push({ id: title, title, art: art[col % art.length] });
  }
  return items;
}

function shelf(id: string, art: string[], cellSettingsKey: string): ICollectionViewDataSourceRow<unknown, Card> {
  return {
    id, items: cards(id, art), data: {},
    settings: withSolidRowFocus({
      rowType: 'HorizontalRow', cellSettingsKey, cellSize: [372, 260], height: 260,
      spacing: 36, contentOffset: [0, 0], screenPosition: [0, 0], viewportWidth: 1596, floatingFocusAreaWidth: 1596,
    }, { animation: 'hybrid', entry: 'previous' }),
  };
}

export function JourneyScreen(art: string[], cellSettingsKey: string) {
  return SolidScreen({
    id: 'solidJourney',
    component: ({ onKey, dismiss }) => {
      const first = shelf('A', art, cellSettingsKey);
      const second = shelf('B', art, cellSettingsKey);
      const source = new CollectionViewDataSource([first, second]);
      const request: { resolve?: (text?: string) => void } = {};
      const report = (text: string) => console.info('[Journey]', text);
      const position = (event: CollectionViewEvent) => {
        const row = event.rowIndex;
        const col = event.itemIndex ?? -1;
        const item = source.getRow(row)?.items[col] as Card | undefined;
        const offset = event.view.getRowForIndex(row)?.layout.virtualPosition;
        const x = event.view.getFocusInfo(row, col)?.targetTranslation[0];
        if (item) report(event.type + ' ' + item.id + ' row ' + row + ' col ' + col + ' offset ' + offset + ' x ' + x);
        return item;
      };
      onKey((key, down) => {
        if (!down) return false;
        if (key === 'back') dismiss({ animated: false });
        else if (key === 'play') {
          const refreshed = { ...second.items[0], title: 'B0 updated', art: art[1] };
          source.updateItem('B', 0, refreshed, true);
          report('refresh B0');
        } else return false;
        return true;
      });
      return Journey({
        tabs: mountSolidTabs,
        results: cards('S', art),
        report,
        // Search supplies a value. Closing Details first settles the request without one.
        load: () => new Promise<string | undefined>((resolve: (text?: string) => void) => { request.resolve = resolve; }),
        settle: text => {
          const resolve = request.resolve;
          request.resolve = undefined;
          if (!resolve) return;
          resolve(text);
          if (text === undefined) report('cancelled Details');
        },
        home: (card: SolidCellTemplate<Card>, open: (item: Card) => void) => {
          const templates: Record<string, SolidCellTemplate<Card>> = {};
          templates[cellSettingsKey] = card;
          return mountSolidCollection<Card>({
            id: 'journeyHome', dataSource: source, viewportWidth: 1596, viewportHeight: 588, rowSpacing: 68,
            translation: [162, 268], clippingRect: [0, 0, 1596, 588], floatingFocusAreaHeight: 588,
            verticalFocusAnimationType: VerticalFocusAnimationType.Hybrid,
            focusIndicatorAppearance: ICollectionViewFocusIndicatorAppearance.None,
            onItemFocus: event => { if (event.type === CollectionEventType.ItemFocused) position(event); },
            onItemSelected: event => {
              const item = position(event);
              if (item) open(item);
            },
          }, templates);
        },
      });
    },
  });
}
