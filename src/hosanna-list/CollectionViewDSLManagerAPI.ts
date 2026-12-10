import { CollectionViewEvent } from './CollectionView';

/**
 * Collection view DSL manager API
 */
export interface ICollectionViewDSLManager {
  onItemSelected(event: CollectionViewEvent): void;
  onItemLongPressSelected(event: CollectionViewEvent): void;
  onOptionsKeyPressed(event: CollectionViewEvent): void;
  onItemFocused(event: CollectionViewEvent): void;
  onItemBlurred(event: CollectionViewEvent): void;
  onInputEvent(event: CollectionViewEvent, triggerType: DSLTriggerType): boolean;
  onRowLoadFailed(event: CollectionViewEvent): void;
  onRequestRowLoad(event: CollectionViewEvent): void;
}

/**
 * DSL command context
 */
export enum DSLCommandContext {
  App = 'app',
  Cv = 'cv',
  Ds = 'ds',
}

/**
 * DSL command names
 */
export enum DSLCommandNames {
  Play = 'play',
  ScrollToIndices = 'scrollToIndices',
  SetRowHidden = 'setRowHidden',
  SetRowFocusable = 'setRowFocusable',
  SelectTabItem = 'selectTabItem',
  ShowScreen = 'showScreen',
  ShowDialog = 'showDialog',
  JumpToIndices = 'jumpToIndices',
  SetContainerClippingRect = 'setContainerClippingRect',
  FocusRow = 'focusRow',
  FilterItems = 'filterItems',
  CustomAction = 'customAction',
  // add additional commands
}


/**
 * DSL trigger types
 */
export enum DSLTriggerType {
  Select = 'selectTriggers',
  LongPressSelect = 'longPressSelectTriggers',
  OptionsKey = 'optionsTriggers',
  Focus = 'focusTriggers',
  Blur = 'blurTriggers',
  LeftKey = 'leftKeyTriggers',
  RightKey = 'rightKeyTriggers',
  UpKey = 'upKeyTriggers',
  DownKey = 'downKeyTriggers',
}

/**
 * Parsed DSL command structure
 */
export interface DSLCommand {
  context: DSLCommandContext;
  verb: DSLCommandNames;
  args: (string | number | boolean | RowRelativePosition)[];
}

/**
 * DSL command description
 */
export type IDSLCommandsDescription = Record<DSLCommandContext, Partial<Record<DSLCommandNames, {
  description: string;
  args: string[];
}>>>;

/**
 * Row relative position
 */
export enum RowRelativePosition {
  Previous = 'Previous',
  Next = 'Next',
  Current = 'Current',
}