// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ListRigViewStruct, ListRig } from '@hs-generated/hosanna-ui-examples/rigs/list/ListRig-generated-struct';

export { ListRigViewStruct, ListRig };



import { ISGNGroup, ISGNLabel, ISGNRectangle, SGHorizontalAlignment, SGImageLoadDisplayMode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IInstancePool } from '@hs-src/hosanna-ui/hosanna-api';
import { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow, ICollectionViewRowSettings } from '@hs-src/hosanna-list/CollectionViewAPI';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ListRigState extends ViewState { }

@view('ListRig')
export class ListRigView extends BaseExampleScreenView<ListRigState> {
  private collectionView!: CollectionViewView;
  @inject() appConfig!: IAppConfig;
  @inject() instancePool!: IInstancePool;
  private label!: ISGNLabel;

  protected override createRenderer(): ISGNGroup {
    return this.createViews();
  }

  private createViews() {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    const blueRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    group.appendChild(blueRectangle);
    blueRectangle.color = '#0000FF';
    blueRectangle.width = 1920;
    blueRectangle.height = 1080;
    blueRectangle.translation = [0, 0];
    // hs:exclude-from-platform roku
    blueRectangle.render();

    this.collectionView = new CollectionViewView();
    group.appendChild(this.collectionView.container);
    this.collectionView.onMount(this);

    this.label = CreateObject<ISGNLabel>('roSGNode', 'Label');
    this.label.text = 'CollectionView Rig';
    this.label.translation = [1000, 100];
    this.label.horizAlign = SGHorizontalAlignment.Right;
    // group.appendChild(this.fragment1.view);
    group.appendChild(this.label);

    //TODO make collectionView extend BaseView
    // this.collectionView.onMount()
    this.setData();
    return group;
  }

  private setData() {
    this.prepareStyles();
    // this.collectionView.setContent(this.createMockContent(50));
    this.collectionView.setContent(this.createMockContent(10));
  }

  private createMockContent(numRows: number): ICollectionViewDataSourceRow[] {
    const content: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < numRows; i++) {
      const items = [];
      const size = [200, 200];
      // if (i % 3 === 0 || i % 5 === 0) {
      //   size = [640, 380];
      // }
      // if (i % 10 === 0) {
      //   size = [960, 600];
      // }
      const numCols = 40;
      for (let j = 0; j < numCols; j++) {
        items.push({
          id: j,
          name: `Title ${i}: ${j}`,
          // uri: `https://picsum.photos/id/${Math.floor((Math.random() * 1000) + 200)}/${size[0]}/${size[1]}`,
          posterUrl: `https://picsum.photos/id/${Math.floor(Math.random() * 0 + 200)}/${size[0]}/${size[1]}`,
        });
      }
      const isHero = i % 4 == 0;
      // const isHero = true;
      const dataSourceRow: ICollectionViewDataSourceRow = {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        items: items as any,
        id: `row-${i}`,
        settingsKey: isHero ? 'rows.hero' : 'rows.regular',
        data: {
          title: `Row ${i}`,
        },
      };
      content.push(dataSourceRow);
    }
    return content;
  }

  private heroSettings: ICollectionViewRowSettings = {
    focusSettings: {
      feedbackOffsets: [-30, -30, 30, 30],
      // feedbackOffsets: [0, 0, 20, 20],
    },
    contentOffset: [50, 0],
    cellSize: [900, 600],
    height: 650,
    spacing: 30,
    cellSettingsKey: 'cells.hero',
  };

  private regularSettings: ICollectionViewRowSettings = {
    focusSettings: {
      feedbackOffsets: [-30, -30, 30, 30],
      indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
    },
    contentOffset: [50, 0],
    cellSize: [450, 300],
    height: 350,
    spacing: 30,
    cellSettingsKey: 'cells.regular',
  };

  private prepareStyles() {
    const styles = this.getcellstyles();
    this.appConfig.set('cells', styles);

    this.appConfig.set('rows.regular', this.heroSettings);
    this.appConfig.set('rows.hero', this.regularSettings);
    // const regularStyle = this.appConfig.getStyle('cells.regular');
    // this.cell1 = this.instancePool.getViewFragmentByStyleKey('cells.regular')!;

    console.info(`finished initlaizing styles`);
  }

  private getcellstyles() {
    return {
      regular: {
        $supportsDataMap: true,
        views: {
          base: [
            {
              id: 'poster',
              subType: 'Poster',
              loadSync: true,
              loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
              // "loadDisplayMode": SGImageLoadDisplayMode.ScaleToFit,
              loadWidth: '450',
              loadHeight: '300',
              uri: '${data.posterUrl}',
              opacity: 1,
            },
            {
              id: 'nameLabel',
              subType: 'Label',
              text: '${data.name}',
            },
          ],
          normal: {
            poster: {
              width: '450',
              height: '300',
              translation: [0, 0],
              opacity: 1,
            },
            nameLabel: {
              translation: [0, 140],
              width: '450',
              height: '300',
              textSize: 40,
              textColor: '#FFFFFF',
            },
          },
          focused: {
            poster: {
              // "width": "${view.width * 1.25}",
              // "height": "${view.height * 1.25}",
              width: '450',
              height: '300',
              opacity: 1.0,
            },
            nameLabel: {
              translation: [50, 150],
              textSize: 60,
              textColor: '#FFFFFF',
            },
          },
        },
      },
      hero: {
        $supportsDataMap: true,
        views: {
          base: [
            {
              id: 'poster',
              subType: 'Poster',
              loadSync: true,
              loadDisplayMode: SGImageLoadDisplayMode.ScaleToFill,
              // "loadDisplayMode": SGImageLoadDisplayMode.ScaleToFit,
              loadWidth: '900',
              loadHeight: '600',
              uri: '${data.posterUrl}',
              opacity: 1,
            },
            {
              id: 'nameLabel',
              subType: 'Label',
              text: '${data.name}',
            },
          ],
          normal: {
            poster: {
              width: '900',
              height: '600',
              translation: [0, 0],
              opacity: 1,
            },
            nameLabel: {
              translation: [0, 140],
              width: '900',
              height: '600',
              textSize: 40,
              textColor: '#FFFFFF',
            },
          },
          focused: {
            poster: {
              // "width": "${view.width * 1.25}",
              // "height": "${view.height * 1.25}",
              width: '900',
              height: '600',
              opacity: 1.0,
            },
            nameLabel: {
              translation: [50, 150],
              textSize: 60,
              textColor: '#FFFFFF',
            },
          },
        },
      },
    };
  }

  override onFocus(): void {
    this.focusManager.setFocus(this.collectionView);
  }
}
