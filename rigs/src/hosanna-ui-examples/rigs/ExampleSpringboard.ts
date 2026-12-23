import { PosterEffectConfigRig } from './sceneGraph/PosterEffectConfigRig';
import { PosterEffectRecipesRig } from './sceneGraph/PosterEffectRecipesRig';
import { ButtonShadowRig } from './sceneGraph/ButtonShadowRig';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ExampleSpringboardViewStruct, ExampleSpringboard } from '@hs-generated/hosanna-ui-examples/rigs/ExampleSpringboard-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ExampleSpringboardState } from '@hs-generated/hosanna-ui-examples/rigs/ExampleSpringboard-generated-struct';
export { ExampleSpringboardViewStruct, ExampleSpringboard };
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { SimpleAddRemoveReuseRigView } from './navigation/SimpleAddRemoveReuseRigView';
// import { HelloWorldRig } from '../hello-world/HelloWorldRig';
import { ObservableRig } from '../data/ObservableRig';
import { ViewModelCascadeRig } from './viewmodel/ViewModelCascadeRig';
import { SolidCounterRig } from './solid/SolidCounterRig';
import { SolidNavigationRig } from './solid/SolidNavigationRig';
import { SolidFlexGridRig } from './solid/SolidFlexGridRig';
import { SolidCellsRig } from './solid/SolidCellsRig';
import { JourneyScreen } from './solid/JourneyScreen';
import { SolidTabsRig } from './solid/SolidTabsRig';
import { SolidRowFocusRig } from './solid/SolidRowFocusRig';
import { ViewModelPerformanceRig } from './viewmodel/ViewModelPerformanceRig';
import { ObservableAlwaysNotifyRig } from '../data/ObservableAlwaysNotifyRig';
import { TaskRig } from './async/TaskRig';
import { ChannelStoreRig } from './core/ChannelStoreRig';
import { StandardKeyboardDialogView } from './dialogs/StandardKeyboardDialogView';
import { DialogRigView } from './dialogs/DialogRigView';
import { StandardDialogRigView } from './dialogs/StandardDialogRigView';
import { NavigationRigView } from './navigation/NavigationRigView';
import { BrowserHistoryRig } from './navigation/BrowserHistoryRig';
import { TabControllerRigView } from './navigation/TabControllerRigView';
import { MovingUIRig } from './animation/MovingUIRig';
import { AdvanceedAnimationRig } from './animation/AdvanceedAnimationRig';
import { StateAnimationRig } from './animation/StateAnimationRig';
import { HosannaViewAnimationRig } from './animation/HosannaViewAnimationRig';
import { ScrollerRig } from './controls/ScrollerRig';
import { ScrollContainerRig } from './controls/ScrollContainerRig';
import { ScrollViewAxisLockRig } from './controls/ScrollViewAxisLockRig';
import { LabelRigCustomFonts } from './sceneGraph/LabelRigCustomFonts';
import { ComplexDynamicViewRig } from './views/ComplexDynamicViewRig';
import { DynamicallyAddedComplexDynamicViewRig } from './views/DynamicallyAddedComplexDynamicViewRig';
import { DynamicallyAddedFunctionalView } from './views/DynamicallyAddedFunctionalView';
import { DynamicBaseViewRig } from './views/DynamicBaseViewRig';
import { GridGroupAlignmentRigView } from './views/GridGroupAlignmentRigView';
import { GroupAlignmentRigView } from './views/GroupAlignmentRigView';
import { MeasureRig } from './views/MeasureRig';
import { ButtonRig } from '../controls/ButtonRig';
import { ButtonBackgroundRig } from '../controls/ButtonBackgroundRig';
import { ButtonShapeRig } from '../controls/ButtonShapeRig';
import { CheckBoxRig } from '../controls/CheckBoxRig';
import { ComboBoxRig } from '../controls/ComboBoxRig';
import { MultiControlsRig } from '../controls/MultiControlsRig';
import { ButtonLayoutTest } from '../layout-tests/ButtonLayoutTest';
import { InlineKeyboardScreen } from './controls/InlineKeyboardScreen';
import { CollectionViewRig } from './collection-view/CollectionViewRig';
import { CollectionViewDSLTabRig } from './collection-view/CollectionViewDSLTabRig';
import { HsGridViewRig } from './collections/HsGridViewRig';
import { LabelMeasurementRig } from './measurements/LabelMeasurementRig';
import { HsRowsViewRigView } from './collections/HsRowsViewRigView';
import { StylesRigView } from './styles/StylesRigView';
import { FontReloadRig } from './styles/FontReloadRig';
import { HosannaLabelsRigView } from './views/HosannaLabelsRigView';
import { SkeletonRig } from './views/SkeletonRig';
import { SimpleSkeletonRig } from './views/SimpleSkeletonRig';
import { LabelDebugMeasurementRig } from './measurements/LabelDebugMeasurementRig';
import { ObserveSGNodeFieldRig } from '../data/ObserveSGNodeFieldRig';
import { SceneGraphFieldContractRig } from './sceneGraph/SceneGraphFieldContractRig';
import { VideoRig } from './video/VideoRig';
import { NodeLibraryVideoOverlayRig } from './node-library/NodeLibraryVideoOverlayRig';
import { ComponentLibraryAssetRig } from './async/ComponentLibraryAssetRig';
import { ComponentLibraryRig } from './node-library/ComponentLibraryRig';
import { FastStreamRig } from './video/FastStreamRig';
import { LiveTimelineRig } from './video/LiveTimelineRig';
import { VideoResumeRig } from './video/VideoResumeRig';
import { CaptionRenderAreaRig } from './video/CaptionRenderAreaRig';
import { ThumbnailVideoRig } from './video/ThumbnailVideoRig';
import { MaskedVideoRig } from './video/MaskedVideoRig';
import { MaskRig } from './controls/MaskRig';
import { ShapeMaskImagesRig } from './controls/ShapeMaskImagesRig';
import { ShapeMaskFragmentCVRig } from './collection-view/ShapeMaskFragmentCVRig';
import { HttpRig } from './async/HttpRig';
import { HttpRig2 } from './async/HttpRig2';
import { PostProcessFunctionRig } from './async/PostProcessFunctionRig';
import { TimerRig } from './async/TimerRig';
import { ConfigLoaderRig } from './async/ConfigLoaderRig';
import { DynamicCellRig } from './list/DynamicCellRig';
import { BoundsMeasurements } from './measurements/BoundsMeasurements';
import { CryptoRig } from './crypto/CryptoRig';
import { TabSelectorRig } from '../controls/TabSelectorRig';
import { AudioGuideRig } from './audio/AudioGuideRig';
import { SceneGraphAudioRig } from './audio/SceneGraphAudioRig';
import { TextToSpeechManagerRig } from './audio/TextToSpeechManagerRig';
import { VGroupMeasurementRig } from './measurements/VGroupMeasurementRig';

import { NotificationRig } from './notifications/NotificationRig';
import { UnderlineButtonsRig } from './measurements/UnderlineButtonsRig';
import { TwoLabelStyleRig } from './styles/TwoLabelStyleRig';
import { SimpleRepeaterRig } from './repeater/SimpleRepeaterRig';
import { SimpleScrollingRepeaterRig } from './repeater/SimpleScrollingRepeaterRig';
import { VariableSizeRepeaterRig } from './repeater/VariableSizeRepeaterRig';
import { VariableSizeScrollingRepeaterRig } from './repeater/VariableSizeScrollingRepeaterRig';
import { NestedRepeaterRig } from './repeater/NestedRepeaterRig';
import { EPG2Rig } from './repeater/EPG2Rig';
import { GridRepeaterRig } from './repeater/GridRepeaterRig';
import { HsDateRig } from './date/HsDateRig';
import { PromisesRig } from './async/PromisesRig';
import { CollectionViewRowBugRig } from './collection-view/CollectionViewRowBugRig';
import { NestedFocusRig } from './focus/NestedFocusRig';
import { FocusPerformanceBaselineRig } from './focus/FocusPerformanceBaselineRig';
import { FocusLifecycleContractRig } from './focus/FocusLifecycleContractRig';
import { CommittedFocusHookRig } from './focus/CommittedFocusHookRig';
import { AnimationSpeedTest } from './animation/AnimationSpeedTest';
import { AggregateTransitionRig } from './navigation/AggregateTransitionRig';
import { KeyPressRig } from './focus/KeyPressRig';
import { LongPressInputRig } from './focus/LongPressInputRig';
import { InputEventLogRig } from './focus/InputEventLogRig';
import { ExternalThumbnailsRig } from './video/ExternalThumbnailsRig';
import { CoreFileTransferRig } from './core-system/CoreFileTransferRig';
import { CoreLifecycleRig } from './core-system/CoreLifecycleRig';
import { CoreNetworkRig } from './core-system/CoreNetworkRig';
import { CoreRegistryRig } from './core-system/CoreRegistryRig';
import { CoreStorageRig } from './core-system/CoreStorageRig';
import { CoreSystemServicesRig } from './core-system/CoreSystemServicesRig';
import { LoadingSpinnerRig } from '../controls/LoadingSpinnerRig';
import { AudioAndSubtitleTracksRig } from './video/AudioAndSubtitleTracksRig';
import { VideoTrackEventsRig } from './video/VideoTrackEventsRig';
import { VideoSeekRig } from './video/VideoSeekRig';
import { DeviceSimulationCallbacksRig } from './device/DeviceSimulationCallbacksRig';
import { WebPlaylistSlotsRig } from './video/WebPlaylistSlotsRig';
import { BaseViewFragmentRig } from './views/BaseViewFragmentRig';
import { FragmentShapeFocusRig } from './views/FragmentShapeFocusRig';
import { FragmentLayoutCacheRig } from './views/FragmentLayoutCacheRig';
import { FragmentViewRig } from './views/FragmentViewRig';
import { FragmentPerformanceBaselineRig } from './views/FragmentPerformanceBaselineRig';
import { ViewFragmentConstraintRig } from './views/ViewFragmentConstraintRig';
import { ViewFragmentConstraintEfficientRig } from './views/ViewFragmentConstraintEfficientRig';
import { ViewFragmentInlineConstraintRig } from './views/ViewFragmentInlineConstraintRig';
import { MultiLabelRig } from './sceneGraph/MultiLabelRig';
import { DASHVideoDRMRig } from './video/DASHVideoDRMRig';
import { HLSVideoDRMRig } from './video/HLSVideoDRMRig';
import { DASHVideoAllDRMRig } from './video/DASHVideoAllDRMRig';
import { ScrollViewFocusRig } from './focus/ScrollViewFocusRig';
import { DeviceRig } from './device/DeviceRig';
import { DeviceViewportExplicitRig } from './device/DeviceViewportExplicitRig';
import { DeviceViewportConstantsRig } from './device/DeviceViewportConstantsRig';
import { SafeAreaContainedRig } from './device/SafeAreaContainedRig';
import { SafeAreaBackgroundBleedRig } from './device/SafeAreaBackgroundBleedRig';
import { SafeAreaHeroBleedRig } from './device/SafeAreaHeroBleedRig';
import { SafeAreaCollectionRig } from './device/SafeAreaCollectionRig';
import { ImageRig } from './views/ImageRig';
import { AnimatedPosterRig } from './views/AnimatedPosterRig';
import { AnimatedImageRig } from './views/AnimatedImageRig';
import { ExtensionDebugRig } from './views/ExtensionDebugRig';
import { DebugTreeRig } from './debug/DebugTreeRig';
import { ImageDisplayModeRig } from './views/ImageDisplayModeRig';
import { ImageBlendColorRig } from './views/ImageBlendColorRig';
import { ImageCacheIdentityRig } from './views/ImageCacheIdentityRig';
import { NinePatchSeamRig } from './views/NinePatchSeamRig';
import { ShapeRig } from './sceneGraph/ShapeRig';
import { ShapeFocusTransitionRig } from './sceneGraph/ShapeFocusTransitionRig';
import { ShapeDeliveryRig } from './sceneGraph/ShapeDeliveryRig';
import { ShapeLayoutBoundsRig } from './sceneGraph/ShapeLayoutBoundsRig';
import { PillShapeSizingRig } from './sceneGraph/PillShapeSizingRig';
import { RokuAssetRenderingRig } from './sceneGraph/RokuAssetRenderingRig';
import { PosterRig } from './sceneGraph/PosterRig';
import { PosterEffectRig } from './sceneGraph/PosterEffectRig';
import { LabelWrappingRig } from './views/LabelWrappingRig';
import { CollectionViewFloatingFocusRig } from './collection-view/CollectionViewFloatingFocusRig';
import { DeviceCryptoRig } from './crypto/DeviceCryptoRig';
import { CollectionViewListRowRig } from './collection-view/CollectionViewListRowRig';
import { CollectionViewGridRowRig } from './collection-view/CollectionViewGridRowRig';
import { CollectionViewHorizontalRowRig } from './collection-view/CollectionViewHorizontalRowRig';
import { CollectionViewSupplementaryViewsRig } from './collection-view/CollectionViewSupplementaryViewsRig';
import { CollectionViewFocusTransitionsRig } from './collection-view/CollectionViewFocusTransitionsRig';
import { CollectionViewFragmentAnimationRig } from './collection-view/CollectionViewFragmentAnimationRig';
import { CollectionViewFocusPercentRig } from './collection-view/CollectionViewFocusPercentRig';
import { TestGridScrollingRig } from './collection-view/TestGridScrollingRig';
import { LeadingEdgeRailFocusRig } from './collection-view/LeadingEdgeRailFocusRig';
import { HorizontalFocusStrategiesRig } from './collection-view/HorizontalFocusStrategiesRig';
import { CollectionViewMixedCellStyleKeysRig } from './collection-view/CollectionViewMixedCellStyleKeysRig';
import { ViewFragmentCallbacksRig } from './collection-view/ViewFragmentCallbacksRig';
import { GridRepeaterScrollViewRig } from './repeater/GridRepeaterScrollViewRig';
import { IsInFocusChainRig } from './focus/IsInFocusChainRig';
import { ViewFragmentFunctionsRig } from './collection-view/ViewFragmentFunctionsRig';
import { SpringboardScreenView, ISpringboardScreenViewData } from '@hs-src/hosanna-ui/views/screens/SpringboardScreen';
import { PosterWakeRig } from './collection-view/PosterWakeRig';
import { PinnedHeaderWakeRig } from './collection-view/PinnedHeaderWakeRig';
import { CollectionViewStickyRowsRig } from './collection-view/CollectionViewStickyRowsRig';
import { MonospacedDigitsLabelRig } from './views/MonospacedDigitsLabelRig';
import { MonoSpaceLabelRig } from './sceneGraph/MonoSpaceLabelRig';
import { SimpleLabelRig } from './sceneGraph/SimpleLabelRig';
import { SimpleLabelSGRig } from './sceneGraph/SimpleLabelSGRig';
import { AnimatedPosterSgRig } from './sceneGraph/AnimatedPosterSgRig';
import { EPGCollectionViewRig } from './collection-view/EPGCollectionViewRig';
import { SeasonListRig } from './collection-view/SeasonListRig';
import { ClosestItemFocusStrategyRig } from './collection-view/ClosestItemFocusStrategyRig';
import { CellSelectedStatusRig } from './collection-view/CellSelectedStatusRig';
import { DataSourceParamsRig } from './collection-view/DataSourceParamsRig';
import { TextEditBoxRig } from './controls/TextEditBoxRig';
import { VoiceTextEditBoxRig } from './controls/VoiceTextEditBoxRig';
import { ClipRectRig } from './clipping/ClipRectRig';
import { ErrorRig } from './logging/ErrorRig';
import { IntentionalErrorsRig } from './logging/IntentionalErrorsRig';
import { SystemMessageManagerRig } from './app/SystemMessageManagerRig';
import { MissingFragmentStyleRig } from './styles/MissingFragmentStyleRig';
import { TaskIdRig } from '@hs-src/hosanna-ui-examples/rigs/async/TaskIdRig';
import { GlobalAAScopeRig } from '@hs-src/hosanna-ui-examples/rigs/async/GlobalAAScopeRig';
import { VideoTaskRig } from './async/VideoTaskRig';
import { CollectionViewRowCallbacksRig } from './collection-view/CollectionViewRowCallbacksRig';
import { VariableCellWidthRig } from './collection-view/VariableCellWidthRig';
import { VariableWidthBoundaryRig } from './collection-view/VariableWidthBoundaryRig';
import { CollectionViewLeftFadeEffectRig } from './collection-view/CollectionViewLeftFadeEffectRig';
import { OnCompletedCallbackRig } from './animation/OnCompletedCallbackRig';
import { RiveControlsRig } from './animation/RiveControlsRig';
import { SliderRig } from './interaction/SliderRig';
import { DragDropRig } from './interaction/DragDropRig';
import { CollectionViewStyleConfigRig } from './collection-view/CollectionViewStyleConfigRig';
import { CollectionViewRowIsFocusableRig } from './collection-view/CollectionViewRowIsFocusableRig';
import { CollectionViewVerticalStickyFocusRectRig } from './collection-view/CollectionViewVerticalStickyFocusRectRig';
import { CollectionViewDeviceFragmentConstraintsRig } from './collection-view/CollectionViewDeviceFragmentConstraintsRig';
import { CollectionViewDeviceFragmentConstraintsEfficientRig } from './collection-view/CollectionViewDeviceFragmentConstraintsEfficientRig';
import { CollectionViewDeviceFragmentConstantsRig } from './collection-view/CollectionViewDeviceFragmentConstantsRig';
import { CollectionViewInlineConstraintsRig } from './collection-view/CollectionViewInlineConstraintsRig';
import { CollectionViewFragmentComputedVariablesRig } from './collection-view/CollectionViewFragmentComputedVariablesRig';
import { ViewFragmentComputedRig } from './views/ViewFragmentComputedRig';
import { DialogManagerDismissModesRig } from './dialogs/DialogManagerDismissModesRigView';
import { CollectionViewStickyRowsVerticalFloatingRig } from './collection-view/CollectionViewStickyRowsVerticalFloatingRig';
import { CollectionViewStickyRowsHybridLongPressRig } from './collection-view/CollectionViewStickyRowsHybridLongPressRig';
import { CollectionViewMixedRowsRig } from './collection-view/CollectionViewMixedRowsRig';
import { ResponsiveCollectionViewResizeRig } from './collection-view/ResponsiveCollectionViewResizeRig';
import { VerticalFocusStrategiesRig } from './collection-view/VerticalFocusStrategiesRig';
import { VerticalStrategyMixedRowsRig } from './collection-view/VerticalStrategyMixedRowsRig';
import { LongContentScrollToRig } from './collection-view/LongContentScrollToRig';
import { CollectionViewRepeatFocusHandoverRig } from './collection-view/CollectionViewRepeatFocusHandoverRig';
import { CollectionViewAudioGuideInitialFocusRig } from './collection-view/CollectionViewAudioGuideInitialFocusRig';
import { AssetBundleRig } from './async/AssetBundleRig';
import { ImageCacherRig } from './async/ImageCacherRig';
import { ImageRetryRig } from './views/ImageRetryRig';
import { ImageParityLabRig } from './views/ImageParityLabRig';
import { RokuGlassRenderingRig } from './views/RokuGlassRenderingRig';
import { RenderingGroupsRig } from './rendering/RenderingGroupsRig';
import { RenderingShapesRig } from './rendering/RenderingShapesRig';
import { RenderingCollectionLayoutsRig } from './rendering/RenderingCollectionLayoutsRig';
import { ReparentTransactionRig } from './rendering/ReparentTransactionRig';
import { FullSurfaceShapeRig } from './rendering/FullSurfaceShapeRig';
import { ScreenReplacementRig } from './rendering/ScreenReplacementRig';

@view('ExampleSpringboard')
export class ExampleSpringboardView extends SpringboardScreenView<ExampleSpringboardState> {

  constructor() {
    super();
  }

  // protected tryAutoOpen(retryCount = 0, maxRetries = 10): void {
  // }

  openRigForRenderingCertification(label: string): boolean {
    for (const section of this.getFilteredViewData()) {
      for (const button of section.buttons) {
        if (button.label === label) {
          const view = button.view;
          // Keep the same transpiler-safe invocation used by SpringboardScreen.
          hs_native_roku(`
            m.present(view())
            return true
          `)
          this.present(view());
          return true;
        }
      }
    }
    return false;
  }

  protected override getLegacySpringboardLabelAliases(): Record<string, string> {
    return {
      Device: 'Device Rig',
      'Device Viewport Explicit': 'Device Viewport',
      'Device Viewport Constants': 'Device Viewport Measured',
      BaseViewFragment: 'Basic',
      'ViewFragment Constraints': 'Constraints',
      'ViewFragment Constraints Efficient': 'Constraints Efficient',
      'ViewFragment Inline Constraints': 'Inline Constraints',
      'ViewFragment Callbacks': 'Callbacks',
      'ViewFragment Functions': 'Functions',
      'Device Fragment Constraints': 'Device Constraints',
      'Device Fragment Constraints Efficient': 'Device Constraints Efficient',
      'Missing Fragment Style': 'Missing Style',
      SceneGraphFieldContractRig: 'SceneGraph Field Contract',
      FocusPerformanceBaselineRig: 'Focus Performance Baseline',
      FragmentPerformanceBaselineRig: 'ViewFragment Performance Baseline',
    };
  }

  protected override prepareData() {
    this.viewData = [
      {
        title: 'Debug',
        buttons: [
          { label: 'Extension Debug Rig', view: ExtensionDebugRig },
          { label: 'Debug Tree (HSTree/SGTree/CVTree)', view: DebugTreeRig },
        ],
      },
      {
        title: 'Basic',
        buttons: [
          // { label: 'Hello', view: HelloWorldRig },
          { label: 'Simple Add remove', view: SimpleAddRemoveReuseRigView },
          { label: 'Simple Add remove with reuse', view: SimpleAddRemoveReuseRigView },
          { label: 'Clip Rect', view: ClipRectRig },
        ],
      },
      {
        title: 'Focus',
        buttons: [
          { label: 'Nested Focus', view: NestedFocusRig },
          { label: 'Key Press', view: KeyPressRig },
          { label: 'Long Press Input', view: LongPressInputRig },
          { label: 'Input Event Log', view: InputEventLogRig },
          { label: 'ScrollView Focus', view: ScrollViewFocusRig },
          { label: 'IsInFocusChain check', view: IsInFocusChainRig },
          {
            label: 'Focus Lifecycle Contract',
            view: FocusLifecycleContractRig,
          },
          {
            label: 'Committed Focus Hook',
            view: CommittedFocusHookRig,
          },
          {
            label: 'Focus Performance Baseline',
            view: FocusPerformanceBaselineRig,
          },
        ]
      },
      {
        title: 'Repeaters',
        buttons: [
          { label: 'Simple repeaters', view: SimpleRepeaterRig },
          { label: 'Simple Scrollable repeaters', view: SimpleScrollingRepeaterRig },
          { label: 'Variable Size repeaters', view: VariableSizeRepeaterRig },
          { label: 'Variable Size Scrollable repeaters', view: VariableSizeScrollingRepeaterRig },
          { label: 'Nested Vairable Scrollable repeaters', view: NestedRepeaterRig },
          { label: 'EPG style repeaters', view: EPG2Rig },
          { label: 'Grid Repeater', view: GridRepeaterRig },
          { label: 'Grid Repeater ScrollView', view: GridRepeaterScrollViewRig },
        ],
      },


      {
        title: 'Layouts',
        buttons: [
          { label: 'Reparent Transaction', view: ReparentTransactionRig },
          { label: 'Full Surface Shape', view: FullSurfaceShapeRig },
          { label: 'Screen Replacement', view: ScreenReplacementRig },
          { label: 'Rendering Groups', view: RenderingGroupsRig },
          { label: 'ScrollContainer', view: ScrollContainerRig },
          { label: 'ScrollerRig', view: ScrollerRig },
          { label: 'GroupAlignmentRigView', view: GroupAlignmentRigView },
          { label: 'GridGroupAlignmentRigView', view: GridGroupAlignmentRigView },
          { label: 'MeasureRig', view: MeasureRig },
          { label: 'LabelRigCustomFonts', view: LabelRigCustomFonts },
          { label: 'DynamicBaseViewRig', view: DynamicBaseViewRig },
          { label: 'ComplexDynamicViewRig', view: ComplexDynamicViewRig },
          { label: 'DynamicallyAddedComplexDynamicViewRig', view: DynamicallyAddedComplexDynamicViewRig },
          { label: 'DynamicallyAddedFunctionalView', view: DynamicallyAddedFunctionalView },
          { label: 'MaskRig', view: MaskRig },
          { label: 'ShapeMaskImagesRig', view: ShapeMaskImagesRig },
          { label: 'ShapeMaskFragmentCVRig', view: ShapeMaskFragmentCVRig },
          { label: 'MovingUIRig', view: MovingUIRig },
          { label: 'LabelMeasurement', view: LabelDebugMeasurementRig },
          { label: 'BoundsMeasurement', view: BoundsMeasurements },
        ],
      },
      {
        title: 'Controls',
        buttons: [
          { label: 'ScrollView Axis Lock', view: ScrollViewAxisLockRig },
          { label: 'Button Layout', view: ButtonLayoutTest },
          { label: 'Underline Button Layout', view: UnderlineButtonsRig },
          { label: 'Button', view: ButtonRig },
          { label: 'Button Backgrounds', view: ButtonBackgroundRig },
          { label: 'Button Shape Background', view: ButtonShapeRig },
          { label: 'ComboBox', view: ComboBoxRig },
          { label: 'CheckBox', view: CheckBoxRig },
          { label: 'MultiControls', view: MultiControlsRig },
          { label: 'TabSelector', view: TabSelectorRig },
        ],
      },
      {
        title: 'View Fragments',
        buttons: [
          { label: 'Basic', view: BaseViewFragmentRig },
          { label: 'FragmentView', view: FragmentViewRig },
          { label: 'Fragment Shape Focus', view: FragmentShapeFocusRig },
          { label: 'Fragment Layout Cache', view: FragmentLayoutCacheRig },
          {
            label: 'ViewFragment Performance Baseline',
            view: FragmentPerformanceBaselineRig,
          },
          { label: 'Constraints', view: ViewFragmentConstraintRig },
          { label: 'Constraints Efficient', view: ViewFragmentConstraintEfficientRig },
          { label: 'Inline Constraints', view: ViewFragmentInlineConstraintRig },
          { label: 'Computed', view: ViewFragmentComputedRig },
          { label: 'Callbacks', view: ViewFragmentCallbacksRig },
          { label: 'Functions', view: ViewFragmentFunctionsRig },
          { label: 'CV Device Constraints', view: CollectionViewDeviceFragmentConstraintsRig },
          { label: 'CV Device Efficient', view: CollectionViewDeviceFragmentConstraintsEfficientRig },
          { label: 'CV Device Constants', view: CollectionViewDeviceFragmentConstantsRig },
          { label: 'CV Device Inline', view: CollectionViewInlineConstraintsRig },
          { label: 'CV Computed', view: CollectionViewFragmentComputedVariablesRig },
          { label: 'Missing Style', view: MissingFragmentStyleRig },
        ],
      },
      {
        title: 'Video',
        buttons: [
          { label: 'Node Library Overlay', view: NodeLibraryVideoOverlayRig },
          { label: 'Fast Stream HLS', view: FastStreamRig },
          { label: 'Live Timeline', view: LiveTimelineRig },
          { label: 'Same-source Resume', view: VideoResumeRig },
          { label: 'Caption Render Area', view: CaptionRenderAreaRig },
          { label: 'Simple Video', view: VideoRig },
          { label: 'Masked Video', view: MaskedVideoRig },
          { label: 'Video with thumbnails', view: ThumbnailVideoRig },
          { label: 'External thumbnails', view: ExternalThumbnailsRig },
          { label: 'Audio & Subtitle Tracks', view: AudioAndSubtitleTracksRig },
          { label: 'Video Track Events', view: VideoTrackEventsRig },
          { label: 'Video Seek', view: VideoSeekRig },
          { label: 'Playlist', view: WebPlaylistSlotsRig },
          { label: 'DASH Video with DRM', view: DASHVideoDRMRig },
          { label: 'DASH Multi DRM', view: DASHVideoAllDRMRig },
          { label: 'HLS Video with DRM', view: HLSVideoDRMRig },
        ],
      },
      {
        title: 'Audio',
        buttons: [
          { label: 'SceneGraph Audio', view: SceneGraphAudioRig },
          { label: 'TextToSpeechManager', view: TextToSpeechManagerRig },
          { label: 'roAudioGuide', view: AudioGuideRig },
        ],
      },
      {
        title: 'Collection Views',
        buttons: [
          { label: 'Rendering Collection Layouts', view: RenderingCollectionLayoutsRig },
          {
            label: 'Vertical Sticky Focus Rect',
            view: CollectionViewVerticalStickyFocusRectRig,
          },
          { label: 'Dynamic Cells', view: DynamicCellRig },
          { label: 'CollectionView', view: CollectionViewRig },
          { label: 'Grid Rig', view: HsGridViewRig },
          { label: 'Rows Rig', view: HsRowsViewRigView },
          { label: 'Mixed Rows', view: CollectionViewMixedRowsRig },
          { label: 'Responsive Resize', view: ResponsiveCollectionViewResizeRig },
          { label: 'Mixed Rows Vertical Focus Strategy', view: VerticalStrategyMixedRowsRig },
          { label: 'Long Content ScrollTo', view: LongContentScrollToRig },
          { label: 'Repeat Focus Handover', view: CollectionViewRepeatFocusHandoverRig },
          { label: 'Collection Audio Guide Initial Focus', view: CollectionViewAudioGuideInitialFocusRig },
          { label: 'DSL Tab Demo', view: CollectionViewDSLTabRig },
          { label: 'Bugs ', view: CollectionViewRowBugRig },
          { label: 'Floating Focus', view: CollectionViewFloatingFocusRig },
          { label: 'Vertical Focus Strategies', view: VerticalFocusStrategiesRig },
          { label: 'Horizontal Row', view: CollectionViewHorizontalRowRig },
          { label: 'Supplementary Views', view: CollectionViewSupplementaryViewsRig },
          { label: 'Focus Transition Types', view: CollectionViewFocusTransitionsRig },
          { label: 'Fragment Animation', view: CollectionViewFragmentAnimationRig },
          { label: 'Focus Percentages', view: CollectionViewFocusPercentRig },
          { label: 'Horizontal Focus Strategies', view: HorizontalFocusStrategiesRig },
          { label: 'Leading Edge Rail Focus', view: LeadingEdgeRailFocusRig },
          { label: 'Mixed cell style keys', view: CollectionViewMixedCellStyleKeysRig },
          { label: 'List Row', view: CollectionViewListRowRig },
          { label: 'Grid Row', view: CollectionViewGridRowRig },
          { label: 'Test Grid Scrolling', view: TestGridScrollingRig },
          { label: 'Sticky Rows', view: CollectionViewStickyRowsRig },
          { label: 'Pinned Header Wake', view: PinnedHeaderWakeRig },
          { label: 'Poster Wake', view: PosterWakeRig },
          { label: 'Sticky Rows Vertical Floating', view: CollectionViewStickyRowsVerticalFloatingRig },
          { label: 'Sticky Rows as First Row', view: CollectionViewStickyRowsHybridLongPressRig },
          { label: 'CollectionView DSL', view: CollectionViewDSLTabRig },
          { label: 'EPG CollectionView', view: EPGCollectionViewRig },
          { label: 'Season List', view: SeasonListRig },
          { label: 'Cell Statuses', view: CellSelectedStatusRig },
          { label: 'Closest Item Focus Strategy', view: ClosestItemFocusStrategyRig },
          { label: 'DataSource Params', view: DataSourceParamsRig },
          { label: 'Row Callbacks', view: CollectionViewRowCallbacksRig },
          { label: 'Left Fade Effect', view: CollectionViewLeftFadeEffectRig },
          { label: 'Variable Cell Width', view: VariableCellWidthRig },
          { label: 'Variable Width Boundary', view: VariableWidthBoundaryRig },
          { label: 'Style Config Rig', view: CollectionViewStyleConfigRig },
          { label: 'Row isFocusable', view: CollectionViewRowIsFocusableRig },
        ],
      },
      {
        title: 'Text',
        buttons: [
          { label: 'HosannaLabelsRig', view: HosannaLabelsRigView },
          { label: 'MultiLabelRig', view: MultiLabelRig },
          { label: 'Label Wrapping', view: LabelWrappingRig },
          { label: 'Monospaced Digits', view: MonospacedDigitsLabelRig },
          { label: 'MonoSpaceLabel (SG)', view: MonoSpaceLabelRig },
          { label: 'SimpleLabel', view: SimpleLabelRig },
          { label: 'SimpleLabel (SG)', view: SimpleLabelSGRig },
        ],
      },
      {
        title: 'Images',
        buttons: [
          { label: 'Rendering Shapes', view: RenderingShapesRig },
          { label: 'Poster Primitive', view: PosterRig },
          { label: 'Poster Effect', view: PosterEffectRig },
          { label: 'Poster Effect Config', view: PosterEffectConfigRig },
          { label: 'Poster Effect Recipes', view: PosterEffectRecipesRig },
          { label: 'Button Shadows', view: ButtonShadowRig },
          { label: 'Basic Images', view: ImageRig },
          { label: 'AnimatedPoster', view: AnimatedPosterRig },
          { label: 'AnimatedImage', view: AnimatedImageRig },
          { label: 'AnimatedPoster (SG)', view: AnimatedPosterSgRig },
          { label: 'Image Display Modes', view: ImageDisplayModeRig },
          { label: 'Image Blend Color', view: ImageBlendColorRig },
          { label: 'Image Cache Identity', view: ImageCacheIdentityRig },
          { label: 'Nine-patch Seams', view: NinePatchSeamRig },
          { label: 'Shape', view: ShapeRig },
          { label: 'Shape Delivery', view: ShapeDeliveryRig },
          { label: 'Shape Layout Bounds', view: ShapeLayoutBoundsRig },
          { label: 'Shape Focus Transitions', view: ShapeFocusTransitionRig },
          { label: 'Pill Shape Sizing', view: PillShapeSizingRig },
          { label: 'Roku Asset Rendering', view: RokuAssetRenderingRig },
          { label: 'Image cacher', view: ImageCacherRig },
          { label: 'Image Retry', view: ImageRetryRig },
          { label: 'Image Parity Lab', view: ImageParityLabRig },
          { label: 'Roku Glass Rendering', view: RokuGlassRenderingRig },
        ],
      },
      {
        title: 'Styles',
        buttons: [
          { label: 'StylesRig', view: StylesRigView },
          { label: 'Font Reload', view: FontReloadRig },
          { label: 'LabelMeasurementRig', view: LabelMeasurementRig },
          { label: 'VGroupMeasurementRig', view: VGroupMeasurementRig },
          { label: 'ExtendedStyles', view: TwoLabelStyleRig },
        ],
      },
      {
        title: 'Data',
        buttons: [
          { label: 'Observables', view: ObservableRig },
          { label: 'Observable always-notify', view: ObservableAlwaysNotifyRig },
          { label: 'ViewModel Cascade', view: ViewModelCascadeRig },
          { label: 'ViewModel Performance', view: ViewModelPerformanceRig },
          { label: 'Observe SG Node field', view: ObserveSGNodeFieldRig },
          { label: 'SceneGraph Field Contract', view: SceneGraphFieldContractRig },
          { label: 'Notifications', view: NotificationRig },
          { label: 'Solid TSX', view: SolidCounterRig },
          { label: 'Solid Navigation', view: SolidNavigationRig },
          { label: 'Solid FlexGrid', view: SolidFlexGridRig },
          { label: 'Solid Cells', view: SolidCellsRig },
          { label: 'Solid Tabs', view: SolidTabsRig },
          { label: 'Solid Journey', view: () => JourneyScreen(['pkg:/assets/images/rigs/paris.jpg', 'pkg:/assets/images/rigs/london.jpg'], 'cells.default') },
          { label: 'Solid Row Focus', view: SolidRowFocusRig },
        ],
      },
      {
        title: 'App',
        buttons: [
          { label: 'Error & Trace Logging', view: ErrorRig },
          { label: 'Intentional View Errors (Debug)', view: IntentionalErrorsRig },
          { label: 'Config Loader', view: ConfigLoaderRig },
          { label: 'System Message Manager', view: SystemMessageManagerRig },
        ]
      },
      {
        title: 'Collection Controls',
        buttons: [
          { label: 'Spinner and Picker', view: LoadingSpinnerRig },
          { label: 'Hosanna CV', view: CollectionViewStickyRowsRig },
        ],
      },
      {
        title: 'Core System',
        buttons: [
          { label: 'Core Services Dashboard', view: CoreSystemServicesRig },
          { label: 'File Storage', view: CoreStorageRig },
          { label: 'File Transfer', view: CoreFileTransferRig },
          { label: 'Registry', view: CoreRegistryRig },
          { label: 'Network', view: CoreNetworkRig },
          { label: 'Lifecycle', view: CoreLifecycleRig },
        ],
      },
      {
        title: 'Async',
        buttons: [
          { label: 'Tasks', view: TaskRig },
          { label: 'Http', view: HttpRig },
          { label: 'Http2', view: HttpRig2 },
          { label: 'Post Process Function', view: PostProcessFunctionRig },
          { label: 'Channel Store', view: ChannelStoreRig },
          { label: 'Timers', view: TimerRig },
          { label: 'Promises', view: PromisesRig },
          { label: 'Task ids', view: TaskIdRig },
          { label: 'Task boundaries', view: GlobalAAScopeRig },
          { label: 'Dedicated video Task', view: VideoTaskRig },
          { label: 'Asset bundles', view: AssetBundleRig },
          { label: 'Component Library Assets', view: ComponentLibraryAssetRig },
        ],
      },
      {
        title: 'Crypto',
        buttons: [
          { label: 'Crypto', view: CryptoRig },
          { label: 'Device Crypto', view: DeviceCryptoRig },
        ],
      },
      {
        title: 'Navigation',
        buttons: [
          { label: 'Navigation', view: NavigationRigView },
          { label: 'Browser History', view: BrowserHistoryRig },
          { label: 'Simple dialog', view: DialogRigView },
          { label: 'Standard dialog', view: StandardDialogRigView },
          { label: 'DialogManager dismiss modes', view: DialogManagerDismissModesRig },
          { label: 'TabController', view: TabControllerRigView },
          { label: 'AggregateTransition', view: AggregateTransitionRig },
        ],
      },
      {
        title: 'Skeleton',
        buttons: [
          { label: 'Simplest Skeleton', view: SimpleSkeletonRig },
          { label: 'Skeleton', view: SkeletonRig },
        ],
      },
      {
        title: 'Interaction',
        buttons: [
          { label: 'Slider', view: SliderRig },
          { label: 'Drag and Drop', view: DragDropRig },
        ],
      },
      {
        title: 'Animation',
        buttons: [
          { label: 'Simple Move', view: MovingUIRig },
          { label: 'Advanced Animation', view: AdvanceedAnimationRig },
          { label: 'Hosanna View Animation Rig', view: HosannaViewAnimationRig },
          { label: 'State Animation Rig', view: StateAnimationRig },
          { label: 'Animation Speet Test', view: AnimationSpeedTest },
          { label: 'On Completed Callback', view: OnCompletedCallbackRig },
          { label: 'Rive Controls', view: RiveControlsRig },
        ],
      },
      {
        title: 'Keyboard',
        buttons: [
          { label: 'Standard Keyboard', view: StandardKeyboardDialogView },
          { label: 'Inline Keyboards', view: InlineKeyboardScreen },
          { label: 'TextEditBox', view: TextEditBoxRig },
          { label: 'VoiceTextEditBox', view: VoiceTextEditBoxRig },
        ],
      },
      {
        title: 'Date',
        buttons: [
          { label: 'HsDate Rig', view: HsDateRig },
        ],
      },
      {
        title: 'Device Features',
        buttons: [
          { label: 'Device Rig', view: DeviceRig },
          { label: 'Device Simulator Callbacks', view: DeviceSimulationCallbacksRig },
          { label: 'Device Viewport', view: DeviceViewportExplicitRig },
          { label: 'Device Viewport Measured', view: DeviceViewportConstantsRig },
          { label: 'Safe Area / Contained', view: SafeAreaContainedRig },
          { label: 'Safe Area / Background Bleed', view: SafeAreaBackgroundBleedRig },
          { label: 'Safe Area / Hero Bleed', view: SafeAreaHeroBleedRig },
          { label: 'Safe Area / Full Viewport Collection', view: SafeAreaCollectionRig },
        ],
      },
    ];
    if (__WEB__) {
      const sections: ISpringboardScreenViewData[] = this.viewData;
      sections.push({
        title: 'Browser SDKs',
        buttons: [{ label: 'Component Library', view: ComponentLibraryRig }],
      });
    }
  }
}
