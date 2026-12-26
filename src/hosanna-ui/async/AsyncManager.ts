/* eslint-disable @typescript-eslint/no-explicit-any */
import { IAsyncCommand, IAsyncEvent, IAsyncTask } from './AsyncApi';
import { AsyncCommandState, AsyncEventType } from './AsyncApi';
import { AsyncEventDispatcher } from './AsyncEventDispatcher';
import { AsyncEventQueue } from './AsyncEventQueue';
import { IAsyncManager } from './AbstractAsyncHandler';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsFetch } from '@hs-src/hosanna-bridge-http/HosannaFetch';
import { HsCancellationToken } from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ISGROMessagePort, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNTask, IROSGNodeEvent, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { HsInternalCommand, IHosannaMemoryPressureManager, ISystemDeviceInfoEventData, ISystemEvent } from '../hosanna-api';
import { PlatformTaskAppInitializer } from '@hs-platform/PlatformTaskAppInitializer';
import {
  attachTaskMemoryPressureGcListener,
  TaskMemoryPressureGcHandle,
} from '@hs-src/hosanna-bridge-lib/roku-gc';

import { __hosanna_integrateGeneratedInfo } from '@hs-generated-async/AsyncManager-generated-map';
import { IBuildConfig } from '../views/lib/BuildConfig';
import { IConfigurationLoader } from '../lib/ConfigurationLoader';
import {
  IHosannaCurrentDesignResolution,
  IHosannaDeviceUpdateManager,
} from '../lib/HosannaDeviceUpdateManager';

const WEB_TASK_LOOP_FREQUENCY_MS = 100;

interface TaskCommandHandler {
  handleCommand(command: IAsyncCommand<unknown>): void;
}

interface GeneratedCommandInfo {
  handlerMap: Record<string, new (manager: AsyncManager, handlers: Record<string, string>) => TaskCommandHandler>;
  functionMap: Record<string, Record<string, string>>;
}

/**
 * Configures the Hosanna application for an asynchronous task.
 *
 * This function initializes the core system, sets up the application initializer,
 * creates the IOC container, and loads build config from a JSON file.
 *
 * @param top - The root ISGNNode to be used for configuration.
 */
export function configureHosannaForAsyncTask(top: ISGNNode) {
  if (__DEV__) { hs_native_log('Configuring hosanna for async task...'); }
  // @ts-expect-error - hosanna call
  hs_core_init();
  const appInitializer = new PlatformTaskAppInitializer();
  appInitializer.createIOCContainer();
  const buildConfigService = AppUtils.resolve<IBuildConfig>('buildConfig');
  const configurationLoader = AppUtils.resolve<IConfigurationLoader>('configurationLoader');

  const globalAA = GetGlobalAA();
  globalAA.isAsyncManagerTask = true;

  const buildConfig = configurationLoader.loadBuildConfig();
  buildConfigService.loadConfig(buildConfig);
  AppUtils.register('isAsyncManagerTask', true);

  const previousGcHandle = globalAA.__hs_task_memory_pressure_gc as TaskMemoryPressureGcHandle | undefined;
  previousGcHandle?.dispose?.();
  const memoryPressureManager = AppUtils.resolveOptional<IHosannaMemoryPressureManager>('memoryPressureManager');
  if (memoryPressureManager) {
    globalAA.__hs_task_memory_pressure_gc = attachTaskMemoryPressureGcListener(memoryPressureManager);
  }
}

/**
 * AsyncManager is responsible for managing the lifecycle and execution of asynchronous commands and events.
 *
 * @remarks
 * - Handles command registration, dispatch, completion, and cancellation.
 * - Integrates with platform-specific task nodes and message ports.
 * - Manages event queues and dispatchers for async event delivery.
 * - Loads and instantiates command handlers dynamically by scope.
 */
export class AsyncManager implements IAsyncManager {
  /** Injected system service for ticking system-level operations. */
  @inject({ eager: true }) private systemService!: ISystemService;

  /** Injected timer service for ticking timer-based operations. */
  @inject({ eager: true }) private timerService!: TimerService;

  /** Queue for managing async events. */
  private eventQueue = new AsyncEventQueue();

  /** Dispatcher for sending async events to the appropriate task node. */
  private eventDispatcher = new AsyncEventDispatcher(this);

  /** Message port for receiving commands (Roku platform). */
  private port!: ISGROMessagePort;

  /** Map of command handler classes by scope. */
  private commandHandlerClazzByScope: GeneratedCommandInfo['handlerMap'] = {};

  /** Map of function names by scope. */
  private functionMap: GeneratedCommandInfo['functionMap'] = {};

  /** Instantiated command handlers by scope. */
  private commandHandlersByScope: Record<string, TaskCommandHandler> = {};

  /** Web task/message-port polling frequency in milliseconds. */
  private loopFrequency = WEB_TASK_LOOP_FREQUENCY_MS;

  /** Registry of active async commands by ID. */
  private commandRegistry = new Map<string, IAsyncCommand<unknown>>();

  /** The task node associated with this manager. */
  taskNode: IAsyncTask;

  /** The task ID extracted from taskNode.id (e.g., "analytics-1", "default-0"). */
  taskId: string;

  /** Interval handle for the web run loop. */
  runInterval?: unknown;

  /** Timer for measuring frame deltas. */
  private fpsTimer!: ISGROTimespan;

  /** Guard flag to prevent recursive calls to runWebLoop. */
  private isRunningWebLoop = false;

  /**
   * Loads the handler map and function map for command dispatching.
   */
  private loadHandlerMap() {
    console.info('Loading handler map...');
    __hosanna_integrateGeneratedInfo();
    const info: GeneratedCommandInfo = hs_GetAsyncManagerGeneratedInfo();
    this.commandHandlerClazzByScope = info.handlerMap;
    this.functionMap = info.functionMap;
    console.info('Handler map loaded.');
  }

  /**
   * Constructs a new AsyncManager and loads the handler map.
   * @param taskNode The ISGNTask node associated with this manager.
   */
  constructor(taskNode: ISGNTask) {
    this.taskNode = taskNode;
    this.taskId = taskNode.id || 'unknown';
    console.info(`AsyncManager created on task: ${taskNode.id}, taskId: ${this.taskId}`);
    this.loadHandlerMap();
  }

  /**
   * Starts the main loop for processing async commands and events.
   * Adapts to Roku or its browser simulator.
   */
  run() {
    this.initializeEnvironment();

    const platform = AppUtils.getPlatform();
    console.info(`[AsyncManager] Platform detected: ${platform}`);

    // Roku uses native blocking loop
    if (platform === PlatformType.Roku) {
      console.info('[AsyncManager] Starting run loop on Roku...');
      this.fpsTimer = CreateObject("roTimeSpan");
      this.port = CreateObject<ISGROMessagePort>('roMessagePort');
      this.taskNode.observeField("command", this.port);

      // Check if there's already a command set before the observer was set up
      // This handles the race condition where a command is dispatched before the observer is ready
      this.processExistingCommandIfPresent();
      this.notifyTaskReady();

      while (true) {
        try {
          this.runLoop();
        } catch (e) {
          console.error('Error in run loop:', e);
          console.error(e);
        }
      }
    } else {
      // Web: emulate task on render thread (use setInterval polyfill)
      console.info(`[AsyncManager] Emulating task on render thread (platform: ${platform})...`);
      this.fpsTimer = CreateObject("roTimeSpan");
      this.port = CreateObject<ISGROMessagePort>('roMessagePort');
      this.emulateTaskOnRenderThread();
      this.notifyTaskReady();
    }
  }

  private notifyTaskReady(): void {
    this.eventDispatcher.dispatch({
      id: this.taskId,
      type: AsyncEventType.TaskReady,
      state: AsyncCommandState.Idle,
    });
  }

  /**
   * Initializes the async environment, registering fetch, event dispatcher, and event queue.
   */
  initializeEnvironment() {
    console.info('Initializing environment...');
    AppUtils.register('hsFetch', new HsFetch());
    AppUtils.register('eventDispatcher', this.eventDispatcher);
    AppUtils.register('eventQueue', this.eventQueue);
  }

  /**
   * Main loop for ticking system and timer services, and processing commands (Roku).
   */
  runLoop() {
    while (true) {
      try {
        // const delta = this.fpsTimer.TotalMilliseconds();
        //TODO - investigate why timers are off

        const delta = 16;
        this.fpsTimer.Mark();
        this.systemService._tick(delta);
        this.timerService._tick(delta);

        // Check for new commands on the port
        // @ts-expect-error - needs adding to global api
        const event = wait(100, this.port)
        // const event = wait(this.loopFrequency, this.port)
        // const event = this.port.GetMessage();
        if (event !== undefined) {
          this.processCommand(event.getData());
        }
      } catch (error) {
        console.error('Error in runLoop:', error);
      }
    }
  }

  /**
   * Main loop for ticking system and timer services (emulated web).
   * Protected against recursive calls to prevent stack overflow.
   */
  runWebLoop() {
    // Guard against recursive calls - prevent infinite recursion
    if (this.isRunningWebLoop) {
      console.warn('[AsyncManager] runWebLoop called recursively - skipping to prevent stack overflow');
      return;
    }

    try {
      this.isRunningWebLoop = true;
      // const delta = this.fpsTimer.TotalMilliseconds();
      // TODO - investigate why timers are off
      const delta = 16;
      if (this.systemService) {
        this.systemService._tick(delta);
      }
      if (this.fpsTimer) {
        this.fpsTimer.Mark();
      }
      if (this.timerService) {
        this.timerService._tick(delta);
      }
    } finally {
      this.isRunningWebLoop = false;
    }
  }

  /**
   * Sets up observers and starts the run loop for emulated web platforms.
   * Uses render-thread emulation via setInterval.
   */
  emulateTaskOnRenderThread() {
    console.info('[AsyncManager] Adding observers...');
    this.taskNode.observeFieldScoped('command', this.onCommandChange.bind(this));
    console.info('[AsyncManager] Starting render-thread emulation loop...');
    if (this.runInterval) {
      console.warn('[AsyncManager] WARNING: runInterval already exists! Creating DUPLICATE interval!');
    }
    this.runInterval = setInterval(() => this.runWebLoop(), this.loopFrequency);
  }

  /**
   * @deprecated Use emulateTaskOnRenderThread() instead
   * Kept for backwards compatibility
   */
  emulateTaskOnWeb() {
    this.emulateTaskOnRenderThread();
  }

  /**
   * Processes any existing command on the task node before the observer is set up.
   * This handles the race condition where a command is dispatched before the observer is ready.
   */
  private processExistingCommandIfPresent() {
    const existingCommand = this.taskNode.command;
    if (existingCommand !== undefined && existingCommand !== null) {
      try {
        this.processCommand(existingCommand);
      } catch (e) {
        console.error(`[AsyncManager] Error processing existing command:`, e);
      }
    }
  }

  /**
   * Handles command changes from the task node.
   * @param event The ROSG node event containing the async command.
   */
  onCommandChange(event: IROSGNodeEvent<IAsyncCommand<any>>) {
    this.processCommand(event.getData());
  }

  /**
   * Completes a command by dispatching its event and removing it from the registry.
   * @param event The async event to complete the command with.
   */
  completeCommandWithEvent(event: IAsyncEvent<any>) {
    const command = this.commandRegistry.get(event.id);
    if (command) {
      // The browser emulator can synchronously reenter from the event observer.
      this.commandRegistry.delete(event.id);
      const token = command.cancellationToken;
      if (token) token.onCancel = undefined;
      if (!token?.isCancellationRequested()) {
        this.eventDispatcher.dispatch(event);
      } else {
        console.debug(`[AsyncManager] Command ${event.id} was cancelled; skipping event dispatch`);
      }
    } else {
      console.warn(`[AsyncManager] Command ${event.id} not found in registry - assuming it was cancelled`);
    }
  }

  /**
   * Processes an incoming async command, instantiating and invoking the appropriate handler.
   * @param command The async command to process.
   */
  private processCommand(command: IAsyncCommand<unknown>) {
    const scope = command.scope;
    if (scope === HsInternalCommand.AsyncCancel) {
      this.cancelCommand(command.id);
      return;
    }
    if (scope === HsInternalCommand.SystemDeviceInfoEvent) {
      this.applySystemDeviceInfoEvent(command as IAsyncCommand<{ event?: ISystemEvent<ISystemDeviceInfoEventData> }>);
      return;
    }
    if (scope === HsInternalCommand.CurrentDesignResolutionChanged) {
      this.applyCurrentDesignResolution(command as IAsyncCommand<{ update?: IHosannaCurrentDesignResolution }>);
      return;
    }
    if (scope === HsInternalCommand.DeviceUpdateSnapshot) {
      this.applyDeviceUpdateSnapshot(command as IAsyncCommand<{
        event?: ISystemEvent<ISystemDeviceInfoEventData>;
        update?: IHosannaCurrentDesignResolution;
        hasCurrentDesignResolution?: boolean;
      }>);
      return;
    }
    this.registerCommand(command);
    try {
      let handler = this.commandHandlersByScope[scope];
      if (!handler) {
        if (!this.commandHandlerClazzByScope[scope]) {
          this.completeCommandWithEvent({
            id: command.id, state: AsyncCommandState.Failed,
            data: `Unknown Task command ${scope}.${command.handler}`,
          });
          return;
        }
        handler = new this.commandHandlerClazzByScope[scope](this, this.functionMap[scope]);
        this.commandHandlersByScope[scope] = handler;
      }
      handler.handleCommand(command);
    } catch (error) {
      // A downstream observer may throw after a terminal event was delivered.
      if (!this.commandRegistry.has(command.id)) throw error;
      const message = `Failed Task command ${scope}.${command.handler}`;
      console.error(message, error);
      this.completeCommandWithEvent({ id: command.id, state: AsyncCommandState.Failed, data: message });
    }
  }

  private applySystemDeviceInfoEvent(command: IAsyncCommand<{ event?: ISystemEvent<ISystemDeviceInfoEventData> }>): void {
    const event = command.args?.event;
    if (!event) {
      return;
    }
    const deviceUpdateManager = this.resolveDeviceUpdateManager();
    if (deviceUpdateManager) {
      deviceUpdateManager.onSystemDeviceInfoEvent(event);
    }
  }

  private applyCurrentDesignResolution(command: IAsyncCommand<{ update?: IHosannaCurrentDesignResolution }>): void {
    const deviceUpdateManager = this.resolveDeviceUpdateManager();
    if (deviceUpdateManager) {
      deviceUpdateManager.applyCurrentDesignResolution(command.args?.update);
    }
  }

  private applyDeviceUpdateSnapshot(command: IAsyncCommand<{
    event?: ISystemEvent<ISystemDeviceInfoEventData>;
    update?: IHosannaCurrentDesignResolution;
    hasCurrentDesignResolution?: boolean;
  }>): void {
    const deviceUpdateManager = this.resolveDeviceUpdateManager();
    if (!deviceUpdateManager) {
      return;
    }
    if (command.args?.event) {
      deviceUpdateManager.onSystemDeviceInfoEvent(command.args.event);
    }
    if (command.args?.hasCurrentDesignResolution === true) {
      deviceUpdateManager.applyCurrentDesignResolution(command.args.update);
    }
  }

  private resolveDeviceUpdateManager(): IHosannaDeviceUpdateManager | undefined {
    try {
      return AppUtils.resolve<IHosannaDeviceUpdateManager>('deviceUpdateManager', false);
    } catch {
      return undefined;
    }
  }

  /**
   * Registers a command in the command registry and assigns a cancellation token.
   * @param command The async command to register.
   */
  registerCommand(command: IAsyncCommand<unknown>) {
    command.cancellationToken = new HsCancellationToken();
    this.commandRegistry.set(command.id, command);
  }

  /**
   * Cancels a command by its ID, invoking its cancellation token and removing it from the registry.
   * @param commandId The ID of the command to cancel.
   */
  cancelCommand(commandId: string) {
    const command = this.commandRegistry.get(commandId);
    if (command) {
      this.commandRegistry.delete(commandId);
      const token = command.cancellationToken!;
      try {
        token.cancel();
      } finally {
        token.onCancel = undefined;
      }
      console.info(`Command ${commandId} cancelled.`);
    }
  }
}
