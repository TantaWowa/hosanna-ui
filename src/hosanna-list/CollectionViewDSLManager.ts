import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';
import { ICollectionViewDataSourceRow, TriggerEntry } from './CollectionViewAPI';
import { CollectionViewDataSource } from './CollectionViewDataSource';
import { CollectionViewEvent, CollectionViewView } from './CollectionView';
import { DSLCommand, DSLCommandContext, DSLCommandNames, IDSLCommandsDescription, ICollectionViewDSLManager, DSLTriggerType, RowRelativePosition } from './CollectionViewDSLManagerAPI';
import { validateAppCommand, validateCollectionViewCommand, validateDataSourceCommand } from './CollectionViewDSLValidator';
import { DebugErrorFieldOwner } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { Dialog } from '@hs-src/hosanna-ui/views/dialogs/Dialog';
import { BaseCollectionViewRow } from './BaseCollectionViewRow';
import { BaseCollectionViewLayout } from './BaseCollectionViewLayout';
import { DataSourceRowLoadingManager } from './DataSourceRowLoadingManager';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';

/**
 * CollectionViewDSLManager handles DSL (Domain Specific Language) execution
 * for collection view interactions. It parses DSL commands and executes
 * actions based on focus and selection events.
 */
export class CollectionViewDSLManager implements ICollectionViewDSLManager {
  // Track currently selected row for each tab group
  protected selectedRowsByTabGroup: Map<string, string> = new Map();

  protected keyEventTriggersWasHandled: boolean = false;

  @inject({ eager: true }) dataSourceRowLoadingManager!: DataSourceRowLoadingManager;

  /**
   * Handles item selection events and executes DSL triggers
   */
  onItemSelected(event: CollectionViewEvent): void {
    this.handleCollectionViewEventWithTriggers(event, DSLTriggerType.Select);
  }

  /**
   * Handles item long press selection events and executes DSL triggers
   */
  onItemLongPressSelected(event: CollectionViewEvent): void {
    this.handleCollectionViewEventWithTriggers(event, DSLTriggerType.LongPressSelect);
  }

  /**
   * Handles options key pressed events and executes DSL triggers
   */
  onOptionsKeyPressed(event: CollectionViewEvent): void {
    this.handleCollectionViewEventWithTriggers(event, DSLTriggerType.OptionsKey);
  }

  /**
   * Handles item focus events and executes DSL triggers
   */
  onItemFocused(event: CollectionViewEvent): void {
    this.handleCollectionViewEventWithTriggers(event, DSLTriggerType.Focus);
  }

  /**
   * Handles item blur events and executes DSL triggers
   */
  onItemBlurred(event: CollectionViewEvent): void {
    this.handleCollectionViewEventWithTriggers(event, DSLTriggerType.Blur);
  }

  /**
   * Handles key events and executes DSL triggers
   */
  onInputEvent(event: CollectionViewEvent, triggerType: DSLTriggerType): boolean {
    this.keyEventTriggersWasHandled = false;
    this.handleCollectionViewEventWithTriggers(event, triggerType);
    return this.keyEventTriggersWasHandled;
  }

  /**
   * Handles row load failed events.
   * @param event - The collection view event containing datasource and row
   */
  onRowLoadFailed(event: CollectionViewEvent): void {
    console.debug('DSL: onRowLoadFailed called for row', event.rowIndex, event.row?.id);
    // Default implementation does nothing, can be overridden for custom handling
  }

  /**
   * Default implementation for loading a row.
   * Delegates to DataSourceRowLoadingManager.
   * @param datasource - The data source containing the row
   * @param row - The row to load
   */
  onRequestRowLoad(event: CollectionViewEvent): void {
    const dataSource = event.dataSource;
    const row = event.row;
    if (!dataSource || !row) {
      console.error('DSL: onRequestRowLoad called with no dataSource or row');
      return;
    }
    this.dataSourceRowLoadingManager.requestRowLoad(dataSource, row, event.view, event.rowIndex);
  }

  /**
   * Handles collection view events and executes DSL triggers
   */
  private handleCollectionViewEventWithTriggers(event: CollectionViewEvent, triggerType: DSLTriggerType): void {
    const { rowIndex, itemIndex } = event;
    console.debug('DSL: handleCollectionViewEventWithTriggers called for row', rowIndex, 'item', itemIndex, 'triggerType', triggerType);

    const collectionView = event.view;
    if (!collectionView) {
      console.debug('DSL: No collection view found');
      return;
    }
    // Check row-level DSL triggers
    const row = collectionView.getDataSourceRowForIndex(rowIndex);
    let triggers = (row as JsonData)?.[triggerType] ?? (row?.settings as JsonData)?.[triggerType] as TriggerEntry[] | undefined;
    console.debug('DSL: Row found:', !!row, 'has', triggerType + ':', triggers);
    if (triggers) {
      console.debug('DSL: Executing row-level triggers:', triggers);
      this.executeTriggers(triggers, collectionView, row, rowIndex, itemIndex);
    }

    // Check item-level DSL triggers
    const item = collectionView.getDataSourceItemForIndex(rowIndex, itemIndex!);
    triggers = item?.[triggerType as string];
    if (Array.isArray(triggers) && triggers.length > 0) {
      console.debug('DSL: Executing item-level triggers:', triggers);
      this.executeTriggers(triggers, collectionView, row, rowIndex, itemIndex);
    }
  }

  /**
   * Executes DSL triggers for a given set of triggers
   */
  private executeTriggers(triggers: TriggerEntry[], collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    for (const trigger of triggers) {
      if (typeof trigger === 'string') {
        const command = this.parseDSL(trigger, collectionView);
        if (command) {
          this.executeCommand(command, collectionView, row, rowIndex, itemIndex);
        } else {
          console.error(`Failed to parse DSL trigger "${trigger}"`);
        }
      } else {
        try {
          const resolvedFunc = hs_resolveAsyncFunctionPointer(trigger);
          resolvedFunc(collectionView, row, rowIndex, itemIndex);
        } catch (e) {
          console.error('[DSL] Error in trigger AsyncFunctionPointer:', e);
        }
      }
    }
  }

  protected getDSLCommands(): IDSLCommandsDescription {
    return {
      [DSLCommandContext.App]: {
        [DSLCommandNames.Play]: {
          description: 'Play a media item',
          args: ['mediaId:string'],
        },
        [DSLCommandNames.ShowScreen]: {
          description: 'Show a screen',
          args: ['screenClassName:string'],
        },
        [DSLCommandNames.ShowDialog]: {
          description: 'Show a dialog',
          args: ['dialogClassName:string'],
        },
        [DSLCommandNames.CustomAction]: {
          description: 'Execute a custom row action',
          args: ['actionName:string'],
        },
      },
      [DSLCommandContext.Cv]: {
        [DSLCommandNames.ScrollToIndices]: {
          description: 'Scroll to indices',
          args: ['rowIndex:number', 'itemIndex:number'],
        },
        [DSLCommandNames.JumpToIndices]: {
          description: 'Jump to indices',
          args: ['rowIndex:number', 'itemIndex:number'],
        },
        [DSLCommandNames.SetContainerClippingRect]: {
          description: 'Set container clipping rect',
          args: ['x:number', 'y:number', 'width:number', 'height:number'],
        },
        [DSLCommandNames.FocusRow]: {
          description: 'Focus a row',
          args: ['rowToFocus:RowRelativePosition'],
        },
      },
      [DSLCommandContext.Ds]: {
        [DSLCommandNames.SetRowHidden]: {
          description: 'Set a row hidden',
          args: ['hidden:boolean', 'rowId?:string'],
        },
        [DSLCommandNames.SetRowFocusable]: {
          description: 'Set a row focusable',
          args: ['rowId:string', 'focusable:boolean'],
        },
        [DSLCommandNames.SelectTabItem]: {
          description: 'Select a tab item',
          args: ['tabGroupName:string'],
        },
        [DSLCommandNames.FilterItems]: {
          description: 'Filter items for specific row ID',
          args: ['rowId:string'],
        },
      },
    }
  }

  /**
   * Parses a DSL command string into its components with validation
   */
  private parseDSL(dsl: string, collectionView: CollectionViewView): DSLCommand | null {
    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'dataSource',
      [DebugErrorFieldOwner.SG]: 'dataSource',
    };

    // Format: context://verb:arg1:arg2:argN
    const parts = dsl.split('://');
    if (parts.length !== 2) {
      const errorMessage = `Invalid DSL format: ${dsl}. Expected "context://verb:args"`;
      collectionView.registerControlWithKnownError(errorMessage, errorField);
      return null;
    }

    const [context, verbAndArgs] = parts;
    const verbArgsParts = verbAndArgs.split(':');

    if (verbArgsParts.length < 1) {
      const errorMessage = `Invalid DSL format: ${dsl}. Missing verb`;
      collectionView.registerControlWithKnownError(errorMessage, errorField);
      return null;
    }

    const verb = verbArgsParts[0] as DSLCommandNames;
    const rawArgs = verbArgsParts.slice(1);

    // Get available commands for validation
    const availableCommands = this.getDSLCommands();

    // Validate context exists
    if (!(context in availableCommands)) {
      const errorMessage = `Invalid DSL context: ${context}. Available contexts: ${Object.keys(availableCommands).join(', ')}`;
      collectionView.registerControlWithKnownError(errorMessage, errorField);
      return null;
    }

    const contextCommands = availableCommands[context as DSLCommandContext];

    // Validate verb exists for this context
    if (!(verb in contextCommands)) {
      const errorMessage = `Invalid DSL verb: ${verb} for context ${context}. Available verbs: ${Object.keys(contextCommands).join(', ')}`;
      collectionView.registerControlWithKnownError(errorMessage, errorField);
      return null;
    }

    const commandDef = contextCommands[verb as DSLCommandNames];

    if (!commandDef) {
      const errorMessage = `Command definition not found for ${verb} in context ${context}`;
      collectionView.registerControlWithKnownError(errorMessage, errorField);
      return null;
    }

    // Parse and validate arguments
    const parsedArgs = this.parseAndValidateArgs(rawArgs, commandDef.args, dsl, collectionView);

    // If argument parsing failed, return null
    if (parsedArgs.length === 0 && rawArgs.length > 0) {
      return null;
    }

    return {
      context: context as DSLCommandContext,
      verb,
      args: parsedArgs
    };
  }

  /**
   * Parses and validates arguments according to their expected types
   */
  private parseAndValidateArgs(rawArgs: string[], expectedArgs: string[], dsl: string, collectionView: CollectionViewView): (string | number | boolean)[] {
    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'dataSource',
      [DebugErrorFieldOwner.SG]: 'dataSource',
    };

    if (rawArgs.length !== expectedArgs.length) {
      const errorMessage = `Invalid number of arguments for DSL command: ${dsl}. Expected ${expectedArgs.length}, got ${rawArgs.length}`;
      collectionView.registerControlWithKnownError(errorMessage, errorField);
      // Return empty array on error
      return [];
    }

    const parsedArgs: (string | number | boolean | RowRelativePosition)[] = [];

    for (let i = 0; i < rawArgs.length; i++) {
      const rawArg = rawArgs[i];
      const expectedArgDef = expectedArgs[i];
      const [argName, argType] = expectedArgDef.split(':');

      if (!argName || !argType) {
        const errorMessage = `Invalid argument definition: ${expectedArgDef}. Expected format: "name:type"`;
        collectionView.registerControlWithKnownError(errorMessage, errorField);
        return [];
      }

      let parsedArg: string | number | boolean | RowRelativePosition;

      switch (argType) {
        case 'string': {
          parsedArg = rawArg; // Keep as string
          break;
        }
        case 'number': {
          // eslint-disable-next-line @hosanna-eslint/no-unsafe-number-parsing
          const numValue = parseFloat(rawArg);
          if (isNaN(numValue)) {
            const errorMessage = `Invalid number argument "${rawArg}" for ${argName} in DSL command: ${dsl}`;
            collectionView.registerControlWithKnownError(errorMessage, errorField);
            return [];
          }
          parsedArg = numValue;
          break;
        }
        case 'boolean': {
          if (rawArg.toLowerCase() === 'true') {
            parsedArg = true;
          } else if (rawArg.toLowerCase() === 'false') {
            parsedArg = false;
          } else {
            const errorMessage = `Invalid boolean argument "${rawArg}" for ${argName} in DSL command: ${dsl}. Must be "true" or "false"`;
            collectionView.registerControlWithKnownError(errorMessage, errorField);
            return [];
          }
          break;
        }
        case 'RowRelativePosition': {
          const pascalCaseArg = rawArg.charAt(0).toUpperCase() + rawArg.slice(1).toLowerCase();
          if (pascalCaseArg === 'Previous' || pascalCaseArg === 'Next' || pascalCaseArg === 'Current') {
            parsedArg = RowRelativePosition[pascalCaseArg as keyof typeof RowRelativePosition];
          } else {
            const errorMessage = `Invalid RowRelativePosition argument "${rawArg}" for ${argName} in DSL command: ${dsl}. Must be "Previous", "Next", or "Current"`;
            collectionView.registerControlWithKnownError(errorMessage, errorField);
            return [];
          }
          break;
        }
        default: {
          const errorMessage = `Unknown argument type "${argType}" for ${argName} in DSL command: ${dsl}. Supported types: string, number, boolean, RowRelativePosition`;
          collectionView.registerControlWithKnownError(errorMessage, errorField);
          return [];
        }
      }

      parsedArgs.push(parsedArg);
    }

    return parsedArgs;
  }

  /**
   * Executes a parsed DSL command
   */
  protected executeCommand(command: DSLCommand, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    try {
      const { context, verb, args } = command;

      switch (context) {
        case DSLCommandContext.App:
          this.executeAppCommand(verb, args, collectionView, row, itemIndex);
          break;
        case DSLCommandContext.Cv:
          this.executeCollectionViewCommand(verb, args, collectionView, row, rowIndex, itemIndex);
          break;
        case DSLCommandContext.Ds:
          this.executeDataSourceCommand(verb, args, collectionView, row, rowIndex, itemIndex);
          break;
        default:
          throw new Error(`Unknown DSL context: ${context}`);
      }
    } catch (error) {
      console.error(`Error executing DSL command: `, error);
    }
  }

  /**
   * Executes app-level DSL commands
   */
  protected executeAppCommand(verb: DSLCommandNames, args: (string | number | boolean)[], collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, itemIndex?: number): void {
    const validation = validateAppCommand(verb, args);
    if (!validation.valid) {
      if (validation.unknownVerb) {
        console.warn(`DSL: Unknown app verb: ${verb}`);
      }
      console.error(`DSL: App command validation failed: ${validation.message}`);
      HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Warn, `DSL validation failed on command app://${verb}: ${validation.message}`);
      return;
    }

    switch (verb) {
      case DSLCommandNames.Play:
        if (args.length > 0 && typeof args[0] === 'string') {
          console.debug(`DSL: Playing media "${args[0]}"`);
          this.playMedia(args[0], collectionView, row, itemIndex);
        }
        break;

      case DSLCommandNames.ShowScreen:
        if (args.length > 0 && typeof args[0] === 'string') {
          console.debug(`DSL: Opening screen "${args[0]}"`);
          this.showScreen(args[0], collectionView, row, itemIndex);
        }
        break;

      case DSLCommandNames.ShowDialog:
        if (args.length > 0 && typeof args[0] === 'string') {
          console.debug(`DSL: Showing dialog "${args[0]}"`);
          this.showDialog(args[0], collectionView, row, itemIndex);
        }
        break;

      case DSLCommandNames.CustomAction:
        if (args.length > 0 && typeof args[0] === 'string') {
          console.debug(`DSL: Executing custom row action "${args[0]}"`);
          this.executeCustomAction(args[0], collectionView, row, itemIndex);
        }
        break;

      default:
        throw new Error(`Unknown app DSL verb: ${verb}`);
    }
  }

  /**
   * Executes collection view DSL commands
   */
  protected executeCollectionViewCommand(verb: DSLCommandNames, args: (string | number | boolean)[], collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    const validation = validateCollectionViewCommand(verb, args);
    if (!validation.valid) {
      if (validation.unknownVerb) {
        console.warn(`DSL: Unknown collection view verb: ${verb}`);
      }
      console.error(`DSL: Collection view command validation failed: ${validation.message}`);
      HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Warn, `DSL validation failed on command cv://${verb}: ${validation.message}`);
      return;
    }

    switch (verb) {
      case DSLCommandNames.ScrollToIndices:
        if (args.length >= 2 && typeof args[0] === 'number' && typeof args[1] === 'number') {
          console.debug(`DSL: Scrolling to indices [${args[0]}, ${args[1]}]`);
          this.scrollToIndices(args[0], args[1], collectionView, row, rowIndex, itemIndex);
        }
        break;

      case DSLCommandNames.JumpToIndices:
        if (args.length >= 2 && typeof args[0] === 'number' && typeof args[1] === 'number') {
          console.debug(`DSL: Jumping to indices [${args[0]}, ${args[1]}]`);
          this.jumpToIndices(args[0], args[1], collectionView, row, rowIndex, itemIndex);
        }
        break;

      case DSLCommandNames.SetContainerClippingRect:
        if (args.length >= 4 &&
          typeof args[0] === 'number' && typeof args[1] === 'number' &&
          typeof args[2] === 'number' && typeof args[3] === 'number') {
          const rect: [number, number, number, number] = [
            args[0], args[1], args[2], args[3]
          ];
          console.debug(`DSL: Setting container clipping rect to [${rect.join(', ')}]`);
          this.setContainerClippingRect(rect, collectionView, row, rowIndex, itemIndex);
        }
        break;

      case DSLCommandNames.FocusRow:
        if (args.length >= 1 && typeof args[0] === 'string') {
          const rowToFocus = args[0] as RowRelativePosition;
          console.debug(`DSL: Focusing row ${rowToFocus}`);
          this.focusRow(rowToFocus, collectionView, row, rowIndex, itemIndex);
        }
        break;

      default:
        throw new Error(`Unknown collection view DSL verb: ${verb}`);
    }
  }

  /**
   * Executes data source DSL commands
   */
  protected executeDataSourceCommand(verb: DSLCommandNames, args: (string | number | boolean)[], collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    const validation = validateDataSourceCommand(verb, args);
    if (!validation.valid) {
      if (validation.unknownVerb) {
        console.warn(`DSL: Unknown data source verb: ${verb}`);
      }
      console.error(`DSL: Data source command validation failed: ${validation.message}`);
      HosannaAppUtils.sendSystemMessage(SystemMessageLevel.Warn, `DSL validation failed on command ds://${verb}: ${validation.message}`);
      return;
    }

    const dataSource = collectionView.getDataSource();
    if (!dataSource) {
      console.warn('DSL: No data source available for command execution');
      return;
    }

    switch (verb) {
      case DSLCommandNames.SetRowHidden:
        if (args.length >= 1 && typeof args[0] === 'boolean') {
          const hidden = args[0];
          let targetRowId: string | undefined;

          if (args.length >= 2 && typeof args[1] === 'string') {
            // Use row ID directly
            targetRowId = args[1];
          } else if (row) {
            // Use current row
            targetRowId = row.id;
          }

          this.setRowHidden(targetRowId ?? '', hidden, collectionView, row, rowIndex, itemIndex);
        }
        break;

      case DSLCommandNames.SetRowFocusable:
        if (args.length >= 1 && typeof args[0] === 'string') {
          const targetRowId = args[0];
          let focusable: boolean = false;

          if (args.length >= 2 && typeof args[1] === 'boolean') {
            focusable = args[1];
          }

          if (targetRowId) {
            console.debug(`DSL: Setting row ${targetRowId} focusable=${focusable}`);
            // Note: Focusability is not directly supported in the current data source API
            // This would need to be implemented as an extension
          }
        }
        break;

      case DSLCommandNames.SelectTabItem:
        // For tab selection, we need to find content rows that have a tabGroupName
        // The selected item ID determines which content row to show
        if (args.length > 0 && typeof args[0] === 'string') {
          const tabGroupName = args[0];
          this.selectTabByItemId(collectionView, rowIndex, itemIndex, tabGroupName);
        }
        break;

      case DSLCommandNames.FilterItems:
        if (args.length > 0 && typeof args[0] === 'string') {
          const targetRowId = args[0];
          this.filterItems(targetRowId, collectionView, row, rowIndex, itemIndex);
        }
        break;
      default:
        throw new Error(`Unknown data source DSL verb: ${verb}`);
    }
  }

  /**
   * Handles tab selection by item ID - shows the content row with matching ID, hides others in same tab group
   */
  /**
   * Checks if a row belongs to a specific tab group, considering parent tab groups
   */
  private rowBelongsToTabGroup(row: ICollectionViewDataSourceRow, tabGroupName: string): boolean {
    return row.settings?.tabGroupName === tabGroupName ||
      row.settings?.parentTabGroupName === tabGroupName;
  }

  protected selectTabByItemId(collectionView: CollectionViewView, rowIndex?: number, itemIndex?: number, tabGroupName?: string,): void {
    console.debug('DSL: selectTabByItemId called with selectedItemId:', 'tabGroupName:', tabGroupName);
    if (rowIndex === undefined || itemIndex === undefined) {
      console.debug('DSL: No row index or item index for tab selection');
      return;
    }

    if (!tabGroupName) {
      console.debug('DSL: No tab group name for tab selection');
      return;
    }

    const dataSource = collectionView.getDataSource();
    if (!dataSource) {
      console.warn('DSL: No data source available for tab selection');
      return;
    }

    const rowByIndex = collectionView.getRowForIndex(rowIndex);

    // Get targetSelectedItemId
    let targetSelectedItemId: string | undefined;
    const item = collectionView.getDataSourceItemForIndex(rowIndex, itemIndex);
    if (item) {
      targetSelectedItemId = item.tabId;
      if (!targetSelectedItemId) {
        console.debug('DSL: No target selected item ID for tab selection - falling back to currentSelectedTab or defaultSelectedTab');
        const row = collectionView.getDataSourceRowForIndex(rowIndex);
        if (rowByIndex) {
          targetSelectedItemId = rowByIndex.currentSelectedTab ?? row?.settings?.defaultSelectedTab ?? '';
        }
      } else {
        console.debug('DSL: Target selected item ID found for tab selection:', targetSelectedItemId);
        if (rowByIndex?.currentSelectedTab === targetSelectedItemId) {
          console.debug('DSL: Current selected item ID is the same as the target selected item ID - skipping tab selection');
          return;
        }
      }
    }

    if (!targetSelectedItemId) {
      console.debug('DSL: No selected item ID for tab selection - showing all rows in tab group:', tabGroupName);
      this.showAllTabGroupRows(collectionView, tabGroupName);
      return;
    }

    const allRows = collectionView.getRows();

    // Find tab selector row and get previously selected row ID
    const tabSelectorRow = allRows?.find(row => row.tabGroupSelector && row.tabGroupName === tabGroupName);
    const previouslySelectedRowId = this.selectedRowsByTabGroup.get(tabGroupName) ?? (tabSelectorRow?.content?.settings?.defaultSelectedTab);

    // Find all rows that belong to this tab group (content rows)
    const tabGroupRows = allRows.filter((row) => row.parentTabGroupName === tabGroupName);

    // Hide ALL rows in the tab group FIRST (except the selected one)
    // This handles both previously selected row and any other rows in the group
    for (const row of tabGroupRows) {
      if (row.content?.id !== targetSelectedItemId) {
        dataSource.ChangeRowHidden(row.content?.id, true, true);

        // If this row is a tab selector, also hide its dependent tab content
        if (row.tabGroupSelector && row.tabGroupName) {
          this.hideDependentTabsForTabSelector(dataSource, allRows, row.tabGroupName);
        }
      }
    }

    // Handle previously selected row if it's NOT in tabGroupRows (edge case)
    if (previouslySelectedRowId &&
      previouslySelectedRowId !== targetSelectedItemId &&
      !tabGroupRows.some(row => row.content?.id === previouslySelectedRowId)) {
      const previouslySelectedRow = allRows.find(row => row.content?.id === previouslySelectedRowId);
      if (previouslySelectedRow) {
        console.debug(`DSL: Hiding previously selected row ${previouslySelectedRowId} for tab group ${tabGroupName}`);
        dataSource.ChangeRowHidden(previouslySelectedRowId, true, true);

        if (previouslySelectedRow.tabGroupSelector && previouslySelectedRow.tabGroupName) {
          this.hideDependentTabsForTabSelector(dataSource, allRows, previouslySelectedRow.tabGroupName);
        }
      }
    }

    // Show the selected row (could be any row, not just tab group content)
    const selectedRow = tabGroupRows.find(row => row.content?.id === targetSelectedItemId);
    if (selectedRow) {
      // Always ensure the selected row is visible
      if (selectedRow.isHidden) {
        console.debug(`DSL: Showing selected row ${targetSelectedItemId} for tab group ${tabGroupName}`);
        dataSource.ChangeRowHidden(targetSelectedItemId, false, true);
      } else {
        console.debug(`DSL: Selected row ${targetSelectedItemId} is already visible for tab group ${tabGroupName}`);
      }
      collectionView.renderForIndices(selectedRow.index, selectedRow.focusedIndex);

      // If this selected row is a tab selector, also show its dependent tab content
      if (selectedRow.tabGroupSelector && selectedRow.tabGroupName) {
        console.debug(`DSL: Row ${targetSelectedItemId} is a tab selector, showing dependent tab for group ${selectedRow.tabGroupName}`);
        this.showDependentTabForTabSelector(dataSource, selectedRow.content, collectionView);
        // Also ensure the dependent tab group is initialized after the selector becomes visible
        if (selectedRow.tabGroupName) {
          collectionView.initializeTabGroup(selectedRow.tabGroupName);
        }
      }
    }

    // Update tab selector's currentSelectedTab (use cached rowByIndex if it's the selector, otherwise find it)
    const tabSelector = rowByIndex?.tabGroupSelector && rowByIndex?.tabGroupName === tabGroupName ? rowByIndex : tabSelectorRow;

    if (tabSelector) {
      tabSelector.currentSelectedTab = targetSelectedItemId;
    }

    // Update tracking of currently selected row for this tab group
    this.selectedRowsByTabGroup.set(tabGroupName, targetSelectedItemId);
  }

  protected showDialog(dialogClassName: string, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, itemIndex?: number): void {
    const dialogView = Dialog({ title: 'Dialog', message: 'This is a dialog created via DSL' });
    collectionView.showDialog(dialogView);
  }

  protected playMedia(mediaId: string, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, itemIndex?: number): void {
    console.debug('DSL: Playing media', mediaId);
    // TODO: Implement media playback
  }

  protected showScreen(screenClassName: string, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, itemIndex?: number): void {
    console.debug('DSL: Showing screen', screenClassName);
    // TODO: Implement screen navigation
  }

  protected scrollToIndices(targetRowIndex: number, targetItemIndex: number, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    console.debug(`DSL: Scrolling to indices [${targetRowIndex}, ${targetItemIndex}]`);
    collectionView.scrollToRow(targetRowIndex, targetItemIndex);
  }

  protected jumpToIndices(targetRowIndex: number, targetItemIndex: number, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    console.debug(`DSL: Jumping to indices [${targetRowIndex}, ${targetItemIndex}]`);
    collectionView.jumpToRow(targetRowIndex, targetItemIndex);
  }

  protected setContainerClippingRect(rect: [number, number, number, number], collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    console.debug(`DSL: Setting container clipping rect to [${rect.join(', ')}]`);
    if (collectionView.container) {
      collectionView.container.clippingRect = rect;
    }
  }

  protected executeCustomAction(actionName: string, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, itemIndex?: number): void {
    console.debug(`DSL: Executing custom row action "${actionName}"`);
    // TODO: Implement custom row action
  }

  protected focusRow(rowToFocus: RowRelativePosition, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    console.debug(`DSL: Focusing row ${rowToFocus} from current row index ${rowIndex}`);
    switch (rowToFocus) {
      case RowRelativePosition.Previous: {
        if (rowIndex === undefined || rowIndex === null) {
          console.error('DSL: No row index to focus');
          return;
        }
        const previousRow = this.defineValidFocusableRow(rowIndex - 1, -1, collectionView);
        if (previousRow) {
          collectionView.setFocusToRow(previousRow);
          this.keyEventTriggersWasHandled = true;
        }
        break;
      }
      case RowRelativePosition.Next: {
        if (rowIndex === undefined || rowIndex === null) {
          console.error('DSL: No row index to focus');
          return;
        }
        const nextRow = this.defineValidFocusableRow(rowIndex + 1, 1, collectionView);
        if (nextRow) {
          collectionView.setFocusToRow(nextRow);
          this.keyEventTriggersWasHandled = true;
        }
        break;
      }
      case RowRelativePosition.Current: {
        this.keyEventTriggersWasHandled = true;
        break;
      }
    }
  }

  protected setRowHidden(targetRowId: string, hidden: boolean, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    console.debug(`DSL: Setting row ${targetRowId} hidden=${hidden}`);
    const dataSource = collectionView.getDataSource();
    if (dataSource && targetRowId) {
      console.debug(`DSL: Setting row ${targetRowId} hidden=${hidden}`);
      dataSource.ChangeRowHidden(targetRowId, hidden, true);
    }
  }

  /**
   * Hides all dependent tabs for a tab selector when the selector itself is being hidden
   */
  private hideDependentTabsForTabSelector(dataSource: CollectionViewDataSource, allRows: BaseCollectionViewRow<BaseCollectionViewLayout>[], tabGroupName: string): void {
    for (const dependentRow of allRows) {
      if (dependentRow.parentTabGroupName === tabGroupName && !dependentRow.isHidden) {
        console.debug(`DSL: Hiding dependent tab ${dependentRow.id} for tab selector group ${tabGroupName}`);
        dataSource.ChangeRowHidden(dependentRow.content?.id, true, true);
      }
    }
  }

  /**
   * Shows the appropriate dependent tab for a tab selector when the selector becomes visible
   */
  private showDependentTabForTabSelector(dataSource: CollectionViewDataSource, selectorRow: ICollectionViewDataSourceRow, collectionView?: CollectionViewView): void {
    const tabGroupName = selectorRow.settings?.tabGroupName;
    if (!tabGroupName) return;

    // Determine which tab content should be shown
    let selectedTabId: string | undefined;

    // First, check if there's a current selected item for this tab group in the DSL manager
    selectedTabId = this.selectedRowsByTabGroup.get(tabGroupName);

    // If not found, fall back to the default selected tab from the selector's settings
    if (!selectedTabId) {
      selectedTabId = selectorRow.settings?.defaultSelectedTab;
    }

    // If we have a tab to show, find and display it
    if (selectedTabId) {
      const allRows = dataSource.getRows();
      const dependentTabRow = allRows.find(row =>
        row.settings?.parentTabGroupName === tabGroupName && row.id === selectedTabId
      );

      // Always show the dependent tab if it's the selected one, regardless of current visibility
      // This ensures it's visible even if initializeTabGroup resets visibility
      if (dependentTabRow) {
        console.debug(`DSL: Showing dependent tab ${selectedTabId} for tab selector ${selectorRow.id}`);
        dataSource.ChangeRowHidden(selectedTabId, false, true);
      }

      // Update the selector row's currentSelectedTab so initializeTabGroup knows which tab to show
      if (collectionView) {
        const selectorRowView = collectionView.getRows().find(row => row.content?.id === selectorRow.id);
        if (selectorRowView) {
          selectorRowView.currentSelectedTab = selectedTabId;
        }
      }
    }
  }

  /**
   * Shows all rows in tab groups (used for initial state when no tab is selected)
   */
  private showAllTabGroupRows(collectionView: CollectionViewView, tabGroupName: string): void {
    if (!tabGroupName) {
      console.debug('DSL: No tab group name for showing all rows');
      return;
    }

    const dataSource = collectionView.getDataSource();
    if (!dataSource) {
      console.debug('DSL: No data source available for showing all rows');
      return;
    }

    // Clear tracking for this tab group since we're showing all rows
    this.selectedRowsByTabGroup.delete(tabGroupName);

    const allRows = dataSource.getRows();
    for (const row of allRows) {
      if (this.rowBelongsToTabGroup(row, tabGroupName) && row.isHidden !== false) {
        console.debug(`DSL: Showing row ${row.id} in tab group ${tabGroupName} (initial state)`);
        dataSource.ChangeRowHidden(row.id, false, true);
      }
    }
  }

  private defineValidFocusableRow(rowIndex: number, direction: number, collectionView: CollectionViewView): BaseCollectionViewRow<BaseCollectionViewLayout> | undefined {
    const dataSource = collectionView.getDataSource();
    if (!dataSource) {
      console.error('DSL: No data source available');
      return undefined;
    }

    const totalRows = dataSource.getRows().length;
    let currentIndex = rowIndex;

    // Iterate in the specified direction until finding a non-hidden row
    while (currentIndex >= 0 && currentIndex < totalRows) {
      const row = collectionView.getRowForIndex(currentIndex);
      if (row && !row.isHidden) {
        // Found a non-hidden row, return its index and focused item index
        return row;
      }
      currentIndex += direction;
    }

    // If no valid row found, return the original indices
    console.warn(`DSL: No valid row found in direction ${direction} from index ${rowIndex}`);
    return undefined;
  }

  protected filterItems(targetRowId: string, collectionView: CollectionViewView, row?: ICollectionViewDataSourceRow, rowIndex?: number, itemIndex?: number): void {
    // this is a placeholder for the actual filtering logic
    // overwrite this method in the subclass to implement the actual filtering logic
  }
}
