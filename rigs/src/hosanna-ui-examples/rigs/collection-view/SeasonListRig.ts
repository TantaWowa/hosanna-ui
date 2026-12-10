// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SeasonListRigViewStruct, SeasonListRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/SeasonListRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SeasonListRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/SeasonListRig-generated-struct';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '@hs-src/hosanna-ui-examples/rigs/BaseExampleScreen';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { SEASON_RIG_ROWS } from './seasonsData';
import { VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
export { SeasonListRigViewStruct, SeasonListRig };

/**
 * SeasonListRig - Test rig for season/episode list display in CollectionView
 *
 * Goal: Demonstrate and test CollectionView with season/episode data structure,
 * including delayed data loading, hierarchical content organization, and tab-based navigation.
 *
 * Initial Visible Structure (after 1 second delay):
 * 1. **Hero Row** - Displays title image, background image, title, subtitle, description, and quote
 * 2. **Horizontal Row** ("Featuring") - Large card row showing featured movies with progress indicators
 * 3. **Tab Selector Row** - Horizontal tabs: "Films", "Seasons", "Related Collections", "Categories"
 *    - Selecting a tab triggers DSL command `ds://selectTabItem:tabItems` to show/hide corresponding content
 *    - Each tab has a `tabId` that matches a content row's id
 *
 * Special Case - Seasons Tab:
 * When "Seasons" tab is selected:
 * - **Secondary Tab Selector Row** appears on the left side - displays Season 1, Season 2, Season 3
 *   - Uses `rows.tabsHeaderSecondary` settingsKey
 *   - Has `rightKeyTriggers: ["cv://focusRow:next"]` to move focus to episodes list
 *   - Selecting a season triggers `ds://selectTabItem:tabItemsSecondary` to show corresponding episodes
 * - **Episode Content Rows** appear in the middle of screen - displays episodes for selected season
 *   - Uses `rows.tabsContentSecondary` settingsKey
 *   - Each season has its own episode row (row-season-1, row-season-2, row-season-3)
 *   - Has `leftKeyTriggers: ["cv://focusRow:previous"]` to move focus back to seasons list
 *   - Only the selected season's episodes are visible; others are hidden
 *
 * Examined Features:
 * - Delayed data loading via setTimeout and setInitialData
 * - Season/episode hierarchical data structure
 * - Tab-based navigation with DSL commands (ds://selectTabItem)
 * - Nested tab system (main tabs + secondary season tabs)
 * - Focus navigation between seasons list and episodes list (left/right key triggers)
 * - Dynamic row visibility based on tab selection
 * - CollectionView with pre-configured season data
 * - onAppear lifecycle hook for data initialization
 * - Static data import from seasonsData module
 *
 * Expected Behavior:
 * - CollectionView should render empty initially
 * - Data should load after 1 second delay
 * - Hero row, featured movies row, and tab selector should appear first
 * - Selecting "Films" tab should show films content row and hide others
 * - Selecting "Seasons" tab should show seasons selector on left and episodes on right
 * - Selecting a season (Season 1/2/3) should update the visible episode list
 * - Focus should navigate left/right between seasons list and episodes list
 * - Focus should navigate up/down within seasons and episodes
 * - Tab switching should work smoothly without rendering errors
 * - Data loading should not cause rendering errors
 * - CollectionView should update smoothly when data arrives
 */
@view('SeasonListRig')
export class SeasonListRigView extends BaseExampleScreenView<SeasonListRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  @state selectedVerticalFocusAnimationTypeIndex = 2;
  @state verticalFocusAnimationType = VerticalFocusAnimationType.Hybrid;
  @state isDropdownOpen: boolean = false;

  private controlsHeight: number = 60;
  private controlWidth: number = 420;
  private bottomPadding = 30;
  private verticalFocusAnimationTypeItems: IComboBoxItem[] = [
    { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
    { label: 'Floating', value: VerticalFocusAnimationType.Floating },
    { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
  ];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          Label({
            text: 'Choose Vertical Focus Animation Type: ',
            verticalAlignment: SGVerticalAlignment.Center,
            height: this.controlsHeight,
          }),

          ComboBox({
            id: 'verticalFocusAnimationTypeComboBox',
            width: this.controlWidth,
            height: this.controlsHeight,
            selectedIndex: this.selectedVerticalFocusAnimationTypeIndex,
            items: this.verticalFocusAnimationTypeItems,
            placeholder: 'Vertical focus animation',
            isDropdownOpen: this.isDropdownOpen,
            maxVisibleItems: this.verticalFocusAnimationTypeItems.length,
            styleKey: 'controls.ComboBox.default',
          })
            .onSelectionChange((event: ComboBoxEvent) => {
              this.setVerticalFocusAnimationType(event.index);
              this.isDropdownOpen = false;
            }),
        ])
          .itemSpacing(12)
          .height(this.controlsHeight)
          .vertAlignment(SGVerticalAlignment.Center),

        Group([
          CollectionView({
            id: 'collectionView',
            dataSource: this.dataSource,
            verticalFocusAnimationType: this.verticalFocusAnimationType,
            floatingFocusAreaHeight: 1080 - this.controlsHeight - this.bottomPadding,
            viewportHeight: 1080 - this.controlsHeight - this.bottomPadding,
            // baseAnimationDuration: 1000,
          })
        ])
          .clippingRect([0, 0, 1920, 1080])
      ])
    ];
  }

  private setVerticalFocusAnimationType(index: number): void {
    const item = this.verticalFocusAnimationTypeItems[index];
    if (!item) {
      return;
    }
    this.selectedVerticalFocusAnimationTypeIndex = index;
    this.verticalFocusAnimationType = item.value as VerticalFocusAnimationType;
  }

  override onAppear(): void {
    console.debug('Loading SeasonListRig data');

    setTimeout(() => {
      this.dataSource.setInitialData(SEASON_RIG_ROWS);
      // this.dataSource.setInitialData(SEASON_RIG_ROWS_HEROLESS);
    }, 1000);
  }
}