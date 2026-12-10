import {
  DSLCommandNames,
  RowRelativePosition,
} from './CollectionViewDSLManagerAPI';

/**
 * Result of a DSL command validation.
 */
export interface DSLValidationResult {
  valid: boolean;
  message?: string;
  unknownVerb?: boolean;
}

/** App context verbs */
const APP_VERBS: DSLCommandNames[] = [
  DSLCommandNames.Play,
  DSLCommandNames.ShowScreen,
  DSLCommandNames.ShowDialog,
  DSLCommandNames.CustomAction,
];

/** Collection view context verbs */
const CV_VERBS: DSLCommandNames[] = [
  DSLCommandNames.ScrollToIndices,
  DSLCommandNames.JumpToIndices,
  DSLCommandNames.SetContainerClippingRect,
  DSLCommandNames.FocusRow,
];

/** Data source context verbs */
const DS_VERBS: DSLCommandNames[] = [
  DSLCommandNames.SetRowHidden,
  DSLCommandNames.SetRowFocusable,
  DSLCommandNames.SelectTabItem,
  DSLCommandNames.FilterItems,
];

/**
 * Validates app-level DSL commands before execution.
 * Checks verb is known and args match expected types.
 */
export function validateAppCommand(
  verb: string,
  args: (string | number | boolean)[]
): DSLValidationResult {
  const knownVerb = APP_VERBS.includes(verb as DSLCommandNames);
  if (!knownVerb) {
    return {
      valid: false,
      message: `Unknown app DSL verb: ${verb}. Known verbs: ${APP_VERBS.join(', ')}`,
      unknownVerb: true,
    };
  }

  switch (verb as DSLCommandNames) {
    case DSLCommandNames.Play:
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `app://play requires mediaId:string, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.ShowScreen:
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `app://showScreen requires screenClassName:string, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.ShowDialog:
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `app://showDialog requires dialogClassName:string, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.CustomAction:
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `app://customAction requires actionName:string, got ${args.length} args` };
      }
      break;
    default:
      return { valid: true };
  }

  return { valid: true };
}

/**
 * Validates collection view DSL commands before execution.
 * Checks verb is known and args match expected types.
 */
export function validateCollectionViewCommand(
  verb: string,
  args: (string | number | boolean)[]
): DSLValidationResult {
  const knownVerb = CV_VERBS.includes(verb as DSLCommandNames);
  if (!knownVerb) {
    return {
      valid: false,
      message: `Unknown collection view DSL verb: ${verb}. Known verbs: ${CV_VERBS.join(', ')}`,
      unknownVerb: true,
    };
  }

  switch (verb as DSLCommandNames) {
    case DSLCommandNames.ScrollToIndices:
      if (args.length < 2 || typeof args[0] !== 'number' || typeof args[1] !== 'number') {
        return { valid: false, message: `cv://scrollToIndices requires rowIndex:number, itemIndex:number, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.JumpToIndices:
      if (args.length < 2 || typeof args[0] !== 'number' || typeof args[1] !== 'number') {
        return { valid: false, message: `cv://jumpToIndices requires rowIndex:number, itemIndex:number, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.SetContainerClippingRect:
      if (
        args.length < 4 ||
        typeof args[0] !== 'number' ||
        typeof args[1] !== 'number' ||
        typeof args[2] !== 'number' ||
        typeof args[3] !== 'number'
      ) {
        return { valid: false, message: `cv://setContainerClippingRect requires x:number, y:number, width:number, height:number, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.FocusRow: {
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `cv://focusRow requires rowToFocus:RowRelativePosition, got ${args.length} args` };
      }
      const validPositions = [RowRelativePosition.Previous, RowRelativePosition.Next, RowRelativePosition.Current];
      if (!validPositions.includes(args[0] as RowRelativePosition)) {
        return { valid: false, message: `cv://focusRow requires rowToFocus to be Previous, Next, or Current, got "${args[0]}"` };
      }
      break;
    }
      default:
      return { valid: true };
  }

  return { valid: true };
}

/**
 * Validates data source DSL commands before execution.
 * Checks verb is known and args match expected types.
 */
export function validateDataSourceCommand(
  verb: string,
  args: (string | number | boolean)[]
): DSLValidationResult {
  const knownVerb = DS_VERBS.includes(verb as DSLCommandNames);
  if (!knownVerb) {
    return {
      valid: false,
      message: `Unknown data source DSL verb: ${verb}. Known verbs: ${DS_VERBS.join(', ')}`,
      unknownVerb: true,
    };
  }

  switch (verb as DSLCommandNames) {
    case DSLCommandNames.SetRowHidden:
      if (args.length < 1 || typeof args[0] !== 'boolean') {
        return { valid: false, message: `ds://setRowHidden requires hidden:boolean, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.SetRowFocusable:
      if (args.length < 2 || typeof args[0] !== 'string' || typeof args[1] !== 'boolean') {
        return {
          valid: false,
          message: `ds://setRowFocusable requires rowId:string, focusable:boolean, got ${args.length} args${args.length >= 2 && typeof args[1] !== 'boolean' ? ` (focusable must be boolean, got ${typeof args[1]})` : ''}`,
        };
      }
      break;
    case DSLCommandNames.SelectTabItem:
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `ds://selectTabItem requires tabGroupName:string, got ${args.length} args` };
      }
      break;
    case DSLCommandNames.FilterItems:
      if (args.length < 1 || typeof args[0] !== 'string') {
        return { valid: false, message: `ds://filterItems requires rowId:string, got ${args.length} args` };
      }
      break;
    default:
      return { valid: true };
  }

  return { valid: true };
}
