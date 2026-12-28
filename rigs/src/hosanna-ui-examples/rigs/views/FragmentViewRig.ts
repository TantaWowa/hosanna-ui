// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentViewRigViewStruct, FragmentViewRig } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentViewRig-generated-struct';
export { FragmentViewRigViewStruct, FragmentViewRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label, type LabelView } from '@hs-src/hosanna-ui/views/primitives/Label';
import { FragmentView, FragmentViewView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { ViewFragmentCallbackType, ViewFragmentCallbackHandler, IViewFragmentStyle } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { ISGNLabel, ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface FragmentViewRigState extends ViewState { }

@view('FragmentViewRig')
export class FragmentViewRigView extends BaseExampleScreenView<FragmentViewRigState> {
  @state private callbackDemoStyleKey = 'fragmentViewRig.callbackDemo';
  @state private variableWidthStyleKey = 'fragmentViewRig.variableWidth';

  @state private callbackDemoContent: Record<string, unknown> = {
    id: '1',
    title: 'Callback Demo',
    imageUrl: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360'
  };

  @state private variableWidthContent1: Record<string, unknown> = {
    id: '1',
    title: 'Fragment 1',
    statusText: 'Now Playing',
    backgroundUri: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360',
    partialBackgroundUri: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360',
    newLabelUri: 'https://via.assets.so/movie.png?id=1&q=95&w=50&h=27',
    isPremiere: true,
    programStartTime: HsDate.now() / 1000,
    epgStartTimeInSeconds: HsDate.now() / 1000 - 3600,
    posterWidth: 384
  };

  @state private variableWidthContent2: Record<string, unknown> = {
    id: '2',
    title: 'Fragment 2',
    statusText: 'Coming Up',
    backgroundUri: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360',
    partialBackgroundUri: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360',
    newLabelUri: 'https://via.assets.so/movie.png?id=2&q=95&w=50&h=27',
    isPremiere: false,
    programStartTime: HsDate.now() / 1000 + 3600,
    epgStartTimeInSeconds: HsDate.now() / 1000,
    posterWidth: 384
  };

  @state private variableWidthContent3: Record<string, unknown> = {
    id: '3',
    title: 'Fragment 3',
    statusText: 'Later',
    backgroundUri: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360',
    partialBackgroundUri: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360',
    newLabelUri: 'https://via.assets.so/movie.png?id=3&q=95&w=50&h=27',
    isPremiere: true,
    programStartTime: HsDate.now() / 1000 + 7200,
    epgStartTimeInSeconds: HsDate.now() / 1000,
    posterWidth: 384
  };

  @state private callbackDemoStatus = ViewStatus.Normal;
  @state private variableWidthStatus = ViewStatus.Normal;

  private mountCount = 0;
  private unmountCount = 0;
  private statusChangeCount = 0;
  private dataChangeCount = 0;

  @state private posterWidth = 384;

  private states: ViewStatus[] = [ViewStatus.Normal, ViewStatus.Focused, ViewStatus.Selected, ViewStatus.Disabled, ViewStatus.Error];
  private activeStateIndex = 0;

  constructor() {
    super();
    this.prepareFragmentStyles();
  }

  static registerCallbacks(provider: IViewFragmentProvider): void {
    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnMount,
      'fragmentViewRigMount',
      (host, fragment, data, status) => {
        console.info(`[FragmentViewRig] onMount callback: fragment ${fragment.id} mounted`);
        const owner = (host as FragmentViewView).viewOwner as FragmentViewRigView | undefined;
        if (owner) {
          owner.mountCount++;
          owner.refreshCallbackStatus();
        }
      }
    );

    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnUnmount,
      'fragmentViewRigUnmount',
      (host, fragment, data, status) => {
        console.info(`[FragmentViewRig] onUnmount callback: fragment ${fragment.id} unmounted`);
        const owner = (host as FragmentViewView).viewOwner as FragmentViewRigView | undefined;
        if (owner) {
          owner.unmountCount++;
          owner.refreshCallbackStatus();
        }
      }
    );

    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnApplyViewStatus,
      'fragmentViewRigApplyViewStatus',
      (host, fragment, data, status) => {
        console.info(`[FragmentViewRig] onApplyViewStatus callback: fragment ${fragment.id} status changed to ${status}`);
        const owner = (host as FragmentViewView).viewOwner as FragmentViewRigView | undefined;
        if (owner) {
          owner.statusChangeCount++;
          owner.refreshCallbackStatus();
        }
      }
    );

    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnDataChange,
      'fragmentViewRigDataChange',
      (host, fragment, data, status) => {
        console.info(`[FragmentViewRig] onDataChange callback: fragment ${fragment.id} data changed`, data);
        const owner = (host as FragmentViewView).viewOwner as FragmentViewRigView | undefined;
        if (owner) {
          owner.dataChangeCount++;
          owner.refreshCallbackStatus();
        }
      }
    );

    // Shared layout function that handles all layout calculations
    // Hardcoded constants matching the Hosanna view structure
    const layoutFunction = (host: unknown, fragment: { viewsById: Record<string, unknown> }, data: Record<string, unknown> | undefined, status: unknown) => {
      // Hardcoded constants
      const horizMargin = 6;
      const padding = { left: 20, right: 20, top: 10, bottom: 10 };
      const newDecoratorWidth = 50;
      const newDecoratorHeight = 27;
      const newDecoratorHorizPadding = 10;
      const spacerHeight = 3;

      // Get fragment dimensions from data or use defaults
      const width = (data && typeof data === 'object' && 'posterWidth' in data)
        ? (data.posterWidth as number) || 384
        : 384;
      const height = 216;

      // Calculate derived values
      const backgroundWidth = width - 6;
      const contentWidth = backgroundWidth - padding.left - padding.right;

      // Get views from fragment
      const background = fragment.viewsById['background'] as ISGNPoster;
      const newLabelDecorator = fragment.viewsById['newLabelDecorator'] as ISGNPoster;
      const titleLabel = fragment.viewsById['titleLabel'] as ISGNLabel;
      const statusLabel = fragment.viewsById['statusLabel'] as ISGNLabel;

      console.info(`[FragmentViewRig] layoutVariableWidthFragment: width=${width}, height=${height}, backgroundWidth=${backgroundWidth}, data=`, data);

      // Update FragmentView width if host is FragmentViewView
      if (host instanceof FragmentViewView) {
        host.setField('width', width);
      }

      // Update background image
      if (background) {
        background.width = backgroundWidth;
        background.height = height;
        background.translation = [horizMargin, 0];

        // Set visibility: hidden when backgroundWidth <= 0
        background.visible = backgroundWidth > 0;

        // Set URI based on program start time condition
        if (data && typeof data === 'object') {
          const programStartTime = (data.programStartTime as number) || 0;
          const epgStartTimeInSeconds = (data.epgStartTimeInSeconds as number) || 0;
          const backgroundUri = programStartTime >= epgStartTimeInSeconds
            ? (data.backgroundUri as string) || ''
            : (data.partialBackgroundUri as string) || '';
          if (backgroundUri) {
            background.uri = backgroundUri;
          }
        }
      }

      // Update new label decorator
      if (newLabelDecorator) {
        newLabelDecorator.width = newDecoratorWidth;
        newLabelDecorator.height = newDecoratorHeight;
        newLabelDecorator.translation = [
          width - 6 - newDecoratorHorizPadding - newDecoratorWidth,
          height - 39
        ];

        // Set visibility: hidden when !isPremiere || backgroundWidth < decoratorWidth + 2*padding
        const shouldShowDecorator = data && typeof data === 'object' && (data.isPremiere as boolean) === true
          && backgroundWidth >= newDecoratorWidth + 2 * newDecoratorHorizPadding;
        newLabelDecorator.visible = shouldShowDecorator || false;

        // Set URI from data
        if (data && typeof data === 'object' && 'newLabelUri' in data) {
          newLabelDecorator.uri = (data.newLabelUri as string) || '';
        }
      }

      // Update title label
      if (titleLabel) {
        titleLabel.width = contentWidth;
        titleLabel.translation = [padding.left + horizMargin, padding.top];

        // Set visibility: hidden when contentWidth <= 0
        titleLabel.visible = contentWidth > 0;

        // Set text from data
        if (data && typeof data === 'object' && 'title' in data) {
          titleLabel.text = (data.title as string) || '';
        }
      }

      // Update status label
      if (statusLabel) {
        statusLabel.width = contentWidth;
        // Position below title label with spacerHeight spacing
        // Title label height is approximately 2 lines, estimate ~40px for title + spacerHeight
        const titleLabelHeight = titleLabel.maxLines ? titleLabel.maxLines * 20 : 40;
        statusLabel.translation = [
          padding.left + horizMargin,
          padding.top + titleLabelHeight + spacerHeight
        ];

        // Set visibility: hidden when contentWidth <= 0
        statusLabel.visible = contentWidth > 0;

        // Set text from data
        if (data && typeof data === 'object' && 'statusText' in data) {
          statusLabel.text = (data.statusText as string) || '';
        }
      }
    };

    // Register layout callback for data changes
    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnDataChange,
      'layoutVariableWidthFragment',
      layoutFunction as ViewFragmentCallbackHandler
    );

    // Register layout callback for mount to ensure initial layout
    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnMount,
      'layoutVariableWidthFragmentOnMount',
      layoutFunction as ViewFragmentCallbackHandler
    );
  }

  private prepareFragmentStyles() {
    // Callback demo fragment style
    const callbackDemoStyle: IViewFragmentStyle = {
      width: 384,
      height: 216,
      $supportsDataMap: true,
      views: {
        base: [
          {
            id: 'poster',
            subType: 'Poster',
            loadSync: true,
            loadDisplayMode: 'ScaleToFill',
            loadWidth: '384',
            loadHeight: '216',
            width: '384',
            height: '216',
            uri: '${data.imageUrl}',
            opacity: 0.8
          },
          {
            id: 'callbackDemoLabel',
            subType: 'Label',
            text: '${data.title}',
            fontKey: '~theme.fonts.text-regular-20',
            color: '~theme.colors.white',
            translation: [0, 180],
            width: '384',
            height: '36'
          }
        ],
        normal: {
          poster: {
            opacity: 0.8
          },
          callbackDemoLabel: {
            fontKey: '~theme.fonts.text-regular-20',
            color: '~theme.colors.white'
          }
        },
        focused: {
          poster: {
            opacity: 1.0
          },
          callbackDemoLabel: {
            fontKey: '~theme.fonts.text-bold-24',
            color: '~theme.colors.white'
          }
        },
        selected: {
          poster: {
            opacity: 0.9
          },
          callbackDemoLabel: {
            color: '~theme.colors.lightGrey'
          }
        },
        disabled: {
          poster: {
            opacity: 0.5
          },
          callbackDemoLabel: {
            color: '~theme.colors.grayscale600'
          }
        }
      },
      callbacks: {
        onMount: ['logMountEvent', 'fragmentViewRigMount'],
        onUnmount: ['logUnmountEvent', 'fragmentViewRigUnmount'],
        onApplyViewStatus: ['logApplyViewStatusEvent', 'fragmentViewRigApplyViewStatus'],
        onDataChange: ['logDataChangeEvent', 'fragmentViewRigDataChange']
      }
    };

    // Variable width fragment style - emulating Hosanna view structure
    const variableWidthStyle: IViewFragmentStyle = {
      width: 384,
      height: 216,
      $supportsDataMap: true,
      views: {
        base: [
          {
            id: 'background',
            subType: 'Poster',
            loadSync: true,
            loadDisplayMode: 'ScaleToFill',
            loadWidth: '384',
            loadHeight: '216',
            width: '378',
            height: '216',
            uri: '${data.backgroundUri}',
            opacity: 0.8,
            translation: [6, 0]
          },
          {
            id: 'newLabelDecorator',
            subType: 'Poster',
            loadSync: true,
            loadDisplayMode: 'ScaleToFill',
            loadWidth: '50',
            loadHeight: '27',
            width: '50',
            height: '27',
            uri: '${data.newLabelUri}',
            opacity: 1.0,
            translation: [328, 177]
          },
          {
            id: 'titleLabel',
            subType: 'Label',
            width: '338',
            height: '40',
            text: '${data.title}',
            fontKey: '~theme.fonts.text-regular-20',
            color: '~theme.colors.white',
            translation: [26, 10],
            wrap: true,
            maxLines: 2,
            horizAlign: 'left',
            vertAlign: 'top'
          },
          {
            id: 'statusLabel',
            subType: 'Label',
            width: '338',
            height: '20',
            text: '${data.statusText}',
            fontKey: '~theme.fonts.text-bold-18',
            color: '~theme.colors.grayscale400',
            translation: [26, 53],
            wrap: false,
            maxLines: 1,
            horizAlign: 'left',
            vertAlign: 'top'
          }
        ],
        normal: {
          background: {
            opacity: 0.8
          },
          newLabelDecorator: {
            opacity: 1.0
          },
          titleLabel: {
            color: '~theme.colors.white',
            fontKey: '~theme.fonts.text-regular-20'
          },
          statusLabel: {
            color: '~theme.colors.grayscale400',
            fontKey: '~theme.fonts.text-bold-18'
          }
        },
        focused: {
          background: {
            opacity: 1.0
          },
          newLabelDecorator: {
            opacity: 1.0
          },
          titleLabel: {
            color: '~theme.colors.white',
            fontKey: '~theme.fonts.text-bold-24'
          },
          statusLabel: {
            color: '~theme.colors.white',
            fontKey: '~theme.fonts.text-regular-20'
          }
        }
      },
      callbacks: {
        onMount: ['layoutVariableWidthFragmentOnMount'],
        onDataChange: ['layoutVariableWidthFragment', 'fragmentViewRigDataChange']
      }
    };

    this.appConfig.set('fragmentViewRig', {
      callbackDemo: callbackDemoStyle,
      variableWidth: variableWidthStyle
    });
  }

  private changeDataRight(): void {
    console.info('[FragmentViewRig] Changing data - Right');
    this.callbackDemoContent = {
      id: '3',
      title: 'Data Changed (Right)',
      imageUrl: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360'
    };
    this.variableWidthContent1 = {
      ...this.variableWidthContent1,
      title: 'Fragment 1 (Right)',
      statusText: 'Now Playing (Right)'
    };
    this.variableWidthContent2 = {
      ...this.variableWidthContent2,
      title: 'Fragment 2 (Right)',
      statusText: 'Coming Up (Right)'
    };
    this.variableWidthContent3 = {
      ...this.variableWidthContent3,
      title: 'Fragment 3 (Right)',
      statusText: 'Later (Right)'
    };
  }

  private increasePosterWidth(): void {
    this.posterWidth = Math.min(this.posterWidth + 50, 768);
    console.info(`[FragmentViewRig] Increasing poster width to ${this.posterWidth}`);
    this.variableWidthContent1 = {
      ...this.variableWidthContent1,
      posterWidth: this.posterWidth
    };
    this.variableWidthContent2 = {
      ...this.variableWidthContent2,
      posterWidth: this.posterWidth
    };
    this.variableWidthContent3 = {
      ...this.variableWidthContent3,
      posterWidth: this.posterWidth
    };
    const fragment1 = this.getSubView<FragmentViewView>('variableWidthFragment1');
    const fragment2 = this.getSubView<FragmentViewView>('variableWidthFragment2');
    const fragment3 = this.getSubView<FragmentViewView>('variableWidthFragment3');
    if (fragment1) fragment1.updateData(this.variableWidthContent1);
    if (fragment2) fragment2.updateData(this.variableWidthContent2);
    if (fragment3) fragment3.updateData(this.variableWidthContent3);
  }

  private cycleStatus(): void {
    this.activeStateIndex = (this.activeStateIndex + 1) % this.states.length;
    const newStatus = this.states[this.activeStateIndex];
    console.info(`[FragmentViewRig] Changing status to ${newStatus}`);
    this.callbackDemoStatus = newStatus;
    this.variableWidthStatus = newStatus;
  }

  private callbackStatusText(): string {
    return `Mount: ${this.mountCount} | Unmount: ${this.unmountCount} | Status: ${this.statusChangeCount} | Data: ${this.dataChangeCount}`;
  }

  private refreshCallbackStatus(): void {
    const label = this.getSubView<LabelView>('fragmentCallbackStatus');
    if (label) label.text = this.callbackStatusText();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'FragmentView Callback Demo' })
          .translation([0, 0]),

        Label({ id: 'fragmentCallbackStatus', text: this.callbackStatusText() })
          .translation([0, 60]),

        Label({ id: 'fragmentDataTitleStatus', text: `Fragment Title: ${String(this.callbackDemoContent.title ?? '')}` })
          .translation([0, 120]),

        Label({ id: 'fragmentPosterWidthStatus', text: `Poster Width: ${this.posterWidth}px` })
          .translation([0, 180]),

        FragmentView({
          id: 'callbackDemoFragment',
          fragmentStyleKey: this.callbackDemoStyleKey,
          itemContent: this.callbackDemoContent,
          viewStatus: this.callbackDemoStatus,
          canReceiveFocus: true
        })
          .translation([100, 240]),

        HGroup([
          FragmentView({
            id: 'variableWidthFragment1',
            fragmentStyleKey: this.variableWidthStyleKey,
            itemContent: this.variableWidthContent1,
            viewStatus: this.variableWidthStatus,
            canReceiveFocus: true
          }),
          FragmentView({
            id: 'variableWidthFragment2',
            fragmentStyleKey: this.variableWidthStyleKey,
            itemContent: this.variableWidthContent2,
            viewStatus: this.variableWidthStatus,
            canReceiveFocus: true
          }),
          FragmentView({
            id: 'variableWidthFragment3',
            fragmentStyleKey: this.variableWidthStyleKey,
            itemContent: this.variableWidthContent3,
            viewStatus: this.variableWidthStatus,
            canReceiveFocus: true
          })
        ])
          .itemSpacing(20)
          .translation([100, 490]),

        Label({ text: 'Left/Right: Change Data | Up/Down: Increase/Decrease Poster Width | OK: Change Status | Back: Remove' })
          .translation([0, 740])
      ])
        .itemSpacing(20)
        .translation([120, 120])
    ];
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (!keyEvent.isKeyPress) {
      super.onInputEvent(keyEvent);
      return;
    }

    switch (keyEvent.key) {
      case Key.Left:
        console.info('[FragmentViewRig] Changing data - Left');
        this.callbackDemoContent = {
          id: '2',
          title: 'Data Changed (Left)',
          imageUrl: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360'
        };
        this.variableWidthContent1 = {
          ...this.variableWidthContent1,
          title: 'Fragment 1 (Left)',
          statusText: 'Now Playing (Left)'
        };
        this.variableWidthContent2 = {
          ...this.variableWidthContent2,
          title: 'Fragment 2 (Left)',
          statusText: 'Coming Up (Left)'
        };
        this.variableWidthContent3 = {
          ...this.variableWidthContent3,
          title: 'Fragment 3 (Left)',
          statusText: 'Later (Left)'
        };
        break;

      case Key.Right:
        this.changeDataRight();
        break;

      case Key.Up:
        this.increasePosterWidth();
        break;

      case Key.Down: {
        // Decrease poster width and fragment width
        this.posterWidth = Math.max(this.posterWidth - 50, 200); // Min 200px
        console.info(`[FragmentViewRig] Decreasing poster width to ${this.posterWidth}`);
        this.variableWidthContent1 = {
          ...this.variableWidthContent1,
          posterWidth: this.posterWidth
        };
        this.variableWidthContent2 = {
          ...this.variableWidthContent2,
          posterWidth: this.posterWidth
        };
        this.variableWidthContent3 = {
          ...this.variableWidthContent3,
          posterWidth: this.posterWidth
        };
        // Update all fragments directly via updateData
        const fragment1 = this.getSubView<FragmentViewView>('variableWidthFragment1');
        const fragment2 = this.getSubView<FragmentViewView>('variableWidthFragment2');
        const fragment3 = this.getSubView<FragmentViewView>('variableWidthFragment3');
        if (fragment1) fragment1.updateData(this.variableWidthContent1);
        if (fragment2) fragment2.updateData(this.variableWidthContent2);
        if (fragment3) fragment3.updateData(this.variableWidthContent3);
        break;
      }

      case Key.Ok:
        this.cycleStatus();
        break;

      default:
        break;
    }

    super.onInputEvent(keyEvent);
  }
}
