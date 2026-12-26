/* eslint-disable @typescript-eslint/no-explicit-any */

import { AsyncCommandState, IAsyncCommand, IAsyncEvent } from './AsyncApi';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsFetch } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { IDeveloperUtils } from '../views/lib/DeveloperUtils';
import { ISGNTask } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * Interface for async command manager.
 * Provides methods to complete or cancel async commands.
 */
export interface IAsyncManager {
  /**
   * Completes a command with the given event.
   * @param event The async event to complete the command with.
   */
  completeCommandWithEvent(event: IAsyncEvent<any>): void;

  /**
   * Cancels a command by its ID.
   * @param commandId The ID of the command to cancel.
   */
  cancelCommand(commandId: string): void;

  taskNode: ISGNTask;

  /** The task ID extracted from taskNode.id (e.g., "analytics-1", "default-0"). */
  taskId: string;
}

/**
 * Decorator for marking a class as a command category.
 * @param categoryName The name of the command category.
 */
export function commandCategory(categoryName: string) {
  return function (target: any) { };
}

/**
 * Decorator for marking a method as a command handler.
 * @param commandName The name of the command.
 */
export function command(commandName: string) {
  return function (target: any, propertyKey: string) { };
}

function dispatchCommandMethod<Key extends string>(owner: object, key: Key, command: IAsyncCommand<unknown>): boolean {
  const target: Partial<Record<Key, unknown>> = owner;
  const method = target[key];
  if (!method) return false;
  if (typeof method !== 'function') {
    const message = `Invalid Task command ${command.scope}.${command.handler}`;
    if (!__ROKU__) {
      throw new TypeError(message);
    }
    throw new Error(message);
  }
  (target as Record<Key, (command: IAsyncCommand<unknown>) => void>)[key](command);
  return true;
}

/**
 * AbstractAsyncHandler provides a base implementation for handling async commands.
 *
 * @remarks
 * - Uses dependency injection for fetch and developer utilities.
 * - Maps command handlers dynamically using a handler map.
 * - Provides methods to complete or cancel commands.
 */
export class AbstractAsyncHandler {
  /** Injected HTTP fetch utility for async operations. */
  @inject({ eager: true }) hsFetch!: HsFetch;

  /** Injected developer utilities for debugging and mock responses. */
  @inject({ eager: true }) developerUtils!: IDeveloperUtils;

  /** Reference to the async manager for command completion and cancellation. */
  manager: IAsyncManager;

  /** Map of command handler names to method names. */
  handlerMap: Record<string, string>;

  /**
   * Constructs an AbstractAsyncHandler.
   * @param manager The async manager instance.
   * @param handlerMap The map of command handler names to method names.
   */
  constructor(manager: IAsyncManager, handlerMap: Record<string, string>) {
    this.manager = manager;
    this.handlerMap = handlerMap;
  }

  /**
   * Handles an incoming async command by dispatching to the appropriate handler.
   * @param command The async command to handle.
   */
  handleCommand(command: IAsyncCommand<unknown>) {
    const handlerName = this.handlerMap[command.handler];
    if (!handlerName || !dispatchCommandMethod(this, handlerName, command)) {
      this.complete({
        id: command.id, state: AsyncCommandState.Failed,
        data: `Unknown Task command ${command.scope}.${command.handler}`,
      });
    }
  }

  /**
   * Completes a command by notifying the manager with the given event.
   * @param event The async event to complete the command with.
   */
  protected complete(event: IAsyncEvent<any>) {
    this.manager.completeCommandWithEvent(event);
  }

  /**
   * Cancels a command by notifying the manager.
   * @param commandId The ID of the command to cancel.
   */
  protected cancelCommand(commandId: string) {
    this.manager.cancelCommand(commandId);
  }
}
