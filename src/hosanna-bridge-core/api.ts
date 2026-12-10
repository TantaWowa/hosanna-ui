/* eslint-disable @typescript-eslint/no-explicit-any */
import type { HosannaDisplayEnvironment } from './display-api';

// import { CancellationToken } from 'typescript';
import { DeviceQuality, IResolutionInfo } from '@hs-src/hosanna-bridge-core/device-api';
import { ISGROAppInfo, ISGRODeviceInfo, ISGROURLEvent, ISGROUrlTransfer, JsonData } from '@hs-src/hosanna-bridge-core/brs-api';
import { HsPromise } from './Promises';

export type IColor = string | number;

export interface ISystemEvent<T extends JsonData = JsonData> {
  type: string;
  data: T;
}

/**
 * Interface representing a cancellation token.
 * Used to signal and handle cancellation of asynchronous operations.
 */
export interface CancellationToken {
  /**
   * Checks if a cancellation has been requested.
   * @returns True if cancellation is requested, false otherwise.
   */
  isCancellationRequested(): boolean;

  /**
   * Throws an exception if cancellation has been requested.
   * @throws OperationCanceledException if `isCancellationRequested` is true.
   */
  throwIfCancellationRequested(): void;
}

/**
 * Enum representing the platform type.
 */
export enum PlatformType {
  Web = 'web',
  Roku = 'roku',
}

export enum Expression {
  TV = 'tv',
}

export function parseExpression(_raw: string | null | undefined): Expression {
  return Expression.TV;
}

/** Default Hosanna design surface width (e.g. FHD TV coordinate space). */
export const HOSANNA_DEFAULT_DESIGN_WIDTH = 1920;

/** Default Hosanna design surface height (e.g. FHD TV coordinate space). */
export const HOSANNA_DEFAULT_DESIGN_HEIGHT = 1080;

/**
 * Physical / logical layout for the design surface (portrait vs landscape).
 * Web: set via URL `?orientation=portrait|landscape` with optional `designWidth`/`designHeight` (or `width`/`height`).
 */
export enum DeviceLayoutOrientation {
  Portrait = 'portrait',
  Landscape = 'landscape',
}

/**
 * Parses `portrait` / `landscape` from launch URL or args. Unknown values return `undefined`.
 */
export function parseDeviceLayoutOrientation(raw: string | null | undefined): DeviceLayoutOrientation | undefined {
  if (raw === null || raw === undefined || raw === '') {
    return undefined;
  }
  const v = String(raw).toLowerCase();
  if (v === DeviceLayoutOrientation.Portrait) {
    return DeviceLayoutOrientation.Portrait;
  }
  if (v === DeviceLayoutOrientation.Landscape) {
    return DeviceLayoutOrientation.Landscape;
  }
  return undefined;
}

/*******************************************************************
 * Keys and Focus
 *******************************************************************/

/**
 * Enum representing the orientation of a layout or component.
 */
export enum Orientation {
  Vertical = 'vertical',
  Horizontal = 'horizontal',
}

/**
 * Enum representing the direction of navigation or movement.
 */
export enum Direction {
  Up = 'up',
  Down = 'down',
  Left = 'left',
  Right = 'right',
  None = 'none',
}

/**
 * Enum representing key inputs for navigation and interaction.
 */
export enum Key {
  Up = 'up',
  Down = 'down',
  Left = 'left',
  Right = 'right',
  Ok = 'ok',
  Options = 'options',
  Back = 'back',
  Play = 'play',
  Stop = 'stop',
  FastForward = 'fastforward',
  Rewind = 'rewind',
  Replay = 'replay',
  Red = 'red',
  Green = 'green',
  Yellow = 'yellow',
  Blue = 'blue',
  None = 'None',
}

/*******************************************************************
 * Roku Device mocking
 *******************************************************************/

/**
 * Interface representing a file system for managing files.
 */
export interface IHosannaFileSystem {
  /**
   * Reads the content of a file.
   * @param path - The path to the file.
   * @returns The file content as a string, or null if the file does not exist.
   */
  readFile(path: string): string | null;

  readBytes?(path: string): Uint8Array | null;

  /**
   * Writes data to a file.
   * @param path - The path to the file.
   * @param data - The data to write.
   * @param contentType - The optional content type stored with the file.
   * @returns True if the file was successfully written, false otherwise.
   */
  writeFile(path: string, data: string, contentType?: string): boolean;

  /**
   * Writes binary data to a file.
   * @returns True if the bytes were successfully written, false otherwise.
   */
  writeBytes?(path: string, data: Uint8Array, contentType?: string): boolean;

  getFileSize?(path: string): number | undefined;

  getContentType?(path: string): string | undefined;

  /**
   * Deletes a file.
   * @param path - The path to the file.
   * @returns True if the file was successfully deleted, false otherwise.
   */
  deleteFile(path: string): boolean;

  /**
   * Checks if a file exists.
   * @param path - The path to the file.
   * @returns True if the file exists, false otherwise.
   */
  fileExists(path: string): boolean;

  /**
   * Renames a file.
   * @param oldPath - The current path of the file.
   * @param newPath - The new path for the file.
   * @returns True if the file was successfully renamed, false otherwise.
   */
  renameFile(oldPath: string, newPath: string): boolean;

  /**
   * Retrieves all file names in the file system.
   * @returns An array of file names.
   */
  getAllFileNames(): string[];

  /**
   * Clears all files in the file system (mainly for testing purposes).
   */
  clear(): void;
}

/**
 * Interface representing a device registry for storing key-value pairs.
 */
export interface IDeviceRegistry {
  /**
   * Reads a value from the registry.
   * @param sectionName - The section name.
   * @param key - The key to read.
   * @returns The value associated with the key.
   */
  read<T = unknown>(sectionName: string, key: string): T;

  /**
   * Writes a value to the registry.
   * @param sectionName - The section name.
   * @param key - The key to write.
   * @param value - The value to write.
   */
  write(sectionName: string, key: string, value: any): void;

  /**
   * Deletes a key from the registry.
   * @param sectionName - The section name.
   * @param key - The key to delete.
   */
  delete(sectionName: string, key: string): void;

  /**
   * Reads all key-value pairs from the registry.
   * @returns A record of all key-value pairs.
   */
  readAll(): Record<string, JsonData>;

  /**
   * Writes multiple key-value pairs to the registry.
   * @param data - The data to write.
   */
  writeAll(data: Record<string, JsonData>): void;

  /**
   * Deletes all key-value pairs from the registry.
   */
  deleteAll(): void;

  /**
   * Returns all keys in the registry.
   * @returns An array of keys.
   */
  getAllKeys(): string[];

  /**
   * Returns all keys in the given section.
   * @param sectionName - The section name.
   * @returns An array of keys.
   */
  getKeysInSection(sectionName: string): string[];
}

export interface IHosannaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface IHosannaScreenInfo {
  /** Optional active-window geometry and hinge observations supplied by the host. */
  displayEnvironment?: HosannaDisplayEnvironment;
  viewportWidth: number;
  viewportHeight: number;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  /** Insets required to keep visual content clear of system UI and cutouts. */
  safeAreaInsets: IHosannaInsets;
  /**
   * Insets required to keep controls clear of system gestures as well as visual
   * obstructions. Older/custom targets may omit this; callers must then use
   * safeAreaInsets as the conservative fallback.
   */
  interactionInsets?: IHosannaInsets;
}

export type HosannaDeviceLayoutMode = 'tv';

export interface IHosannaDeviceLayoutInfo {
  revision: number;
  displayEnvironment?: HosannaDisplayEnvironment;

  mode: HosannaDeviceLayoutMode;
  expression: Expression;
  orientation: DeviceLayoutOrientation;
  devicePreset?: string;

  isTv: boolean;
  isWeb: boolean;
  isCompact: boolean;
  isPortrait: boolean;
  isLandscape: boolean;

  designWidth: number;
  designHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  hostScreenWidth: number;
  hostScreenHeight: number;
  devicePixelRatio: number;
  dpi: number;

  safeAreaInsets: IHosannaScreenInfo['safeAreaInsets'];
  safeAreaTop: number;
  safeAreaRight: number;
  safeAreaBottom: number;
  safeAreaLeft: number;

  horizontalPadding: number;
  verticalPadding: number;
  topPadding: number;
  bottomPadding: number;
  contentX: number;
  contentY: number;
  contentWidth: number;
  contentHeight: number;
  contentBottomInset: number;
}

/**
 * Interface representing a device in the Hosanna ecosystem.
 */
export interface IHosannaDevice {
  configure(): unknown;
  onSystemDeviceInfoEvent(event: ISystemEvent<JsonData>): unknown;
  /**
   * Information about the device.
  */
  deviceInfo: ISGRODeviceInfo;

  /**
   * The device registry for storing key-value pairs.
  */
  deviceRegistry: IDeviceRegistry;

  /**
   * Information about the application running on the device.
  */
  appInfo: ISGROAppInfo;

  /**
   * Information about the device's resolution.
   */
  resolutionInfo: IResolutionInfo;

  /**
   * The quality level of the device.
   */
  deviceQuality: DeviceQuality;

  /**
   * UI form factor (TV vs embedded web vs phone vs tablet). Web uses URL `?expression=`.
   */
  expression: Expression;

  /**
   * Design surface layout (portrait vs landscape). Web may set via `?orientation=`; defaults to landscape.
   */
  deviceLayoutOrientation: DeviceLayoutOrientation;

  /**
   * Physical pixel width for the active design surface. Platforms populate this from native display
   * metrics or web preset/bootstrap data.
   */
  deviceDpi: number;

  /**
   * Optional platform preset identifier that produced the active device metrics.
   */
  devicePreset?: string;

  /**
   * Actual host screen/viewport metrics, distinct from the Hosanna design surface.
   * Web returns browser viewport and screen values; native targets may override with platform metrics.
   */
  screenInfo: IHosannaScreenInfo;

  /**
   * Fast view-facing layout metrics and derived helpers. Identity is stable; fields mutate in place.
   */
  layoutInfo: IHosannaDeviceLayoutInfo;

  /**
   * Reads the current host screen/viewport metrics.
   */
  getScreenInfo(): IHosannaScreenInfo;
}

/**
 * Interface representing a Roku Channel Store product.
 */
export interface IRokuChannelStoreProduct {
  /** The product identifier, as entered in the Developer Dashboard */
  code: string;

  /** The item name (also set as the description) */
  name: string;

  /** For one-time purchase/consumable products only. Number of units purchased */
  quantity?: number;

  /** The product type (e.g. "MonthlySub") */
  productType: string;

  /** Localized cost of the product with currency symbol */
  cost: string;

  /** Length of free trial period, if available (e.g., 1 = 1 month, 7 = 7 days) */
  freeTrialQuantity?: number;

  /** Unit of time used by the free trial ("Days" or "Months") */
  freeTrialType?: string;

  /** Discounted price if introductory pricing is used */
  trialCost?: number;

  /** Number of months discounted pricing is applicable */
  trialQuantity?: number;

  /** Unit of time for trial (always "months" for intro pricing) */
  trialType?: string;

  /** Indicates whether the product has been "saved" or "approved for sale" */
  status: string;

  /** Subscription purchase date (ISO 8601 string) */
  purchaseDate: string;
}


/**
 * Interface representing a platform product.
 */
export interface IPlatformProduct<T> {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  priceWithCurrency: string;

  nativeData: T;
}

/**
 * Interface representing a configuration for a platform store.
 */
export interface IPlatformStoreConfig {
  /** Optional flag to disable real purchases for testing. */
  disablePurchases?: boolean;
  /* Add other config options here */
}

/**
 * Interface representing a platform store (in-app products, subscriptions, etc.).
 * Concrete platform implementations should extend the common base class and override behavior.
 */
export interface IPlatformStore<T> {
  /** Fetch the list of products available for purchase on the platform. */
  getPlatformProducts(): HsPromise<IPlatformProduct<T>[]>;

  /** Fetch the list of products available for the app. */
  getAppProducts(): HsPromise<IPlatformProduct<T>[]>;

  /** Perform any platform-specific setup. */
  configure(config: IPlatformStoreConfig): void;
}

/*******************************************************************
 * Fetch API provisions
 *******************************************************************/

/**
 * Interface representing a general-purpose HTTP response object.
 * Used for handling responses in asynchronous operations.
 */
export interface IHsFetchResponse {
  /** Received UTF-8 body bytes when explicitly requested; excludes transport compression. */
  responseBodyBytes?: number;
  /**
   * Indicates whether the response was successful.
   */
  ok: boolean;

  /**
   * The HTTP status code of the response.
   */
  status: number;

  /**
   * The HTTP status text of the response.
   */
  statusText: string;

  /**
   * The JSON body of the response, if applicable.
   */
  json?: Record<string, any>;

  /**
   * The text body of the response, if applicable.
   */
  text?: string;

  /**
   * The headers of the response.
   */
  headers: Record<string, string>;

  /**
   * The IP address of the server that sent the response.
   */
  ipAddress: string;

  /**
   * The URL event associated with the response (available only in asyncManager worker tasks).
   */
  response?: ISGROURLEvent;

  /**
   * The URL transfer object associated with the response (available only in asyncManager worker tasks).
   */
  transfer?: ISGROUrlTransfer;

  /**
   * Optional context data attached by HttpCommands when contextData is provided in fetch options.
   * Use for any caller-defined context (e.g. row id, request key); post-process reads response.contextData.
   */
  contextData?: JsonData;
}

/**
 * Class representing a cancellation token for managing asynchronous operations.
 */
export class HsCancellationToken implements CancellationToken {
  /**
   * Indicates whether the operation has been cancelled.
   */
  private isCancelled = false;

  /**
   * Callback function to execute when the operation is cancelled.
   */
  onCancel?: () => void;

  /**
   * Resets the cancellation token to its initial state.
   */
  reset() {
    this.isCancelled = false;
    this.onCancel = undefined;
  }

  /**
   * Cancels the operation and optionally resets the token after cancellation.
   * @param resetAfterCancel - Whether to reset the token after cancellation.
   */
  cancel(resetAfterCancel = false) {
    if (!this.isCancelled) {
      this.isCancelled = true;
      if (this.onCancel) {
        this.onCancel();
      }
    }
    if (resetAfterCancel) {
      this.reset();
    }
  }

  /**
   * Checks if a cancellation has been requested.
   * @returns True if cancellation is requested, false otherwise.
   */
  isCancellationRequested() {
    return this.isCancelled;
  }

  /**
   * Throws an exception if cancellation has been requested.
   * @throws Error if the operation has been cancelled.
   */
  throwIfCancellationRequested() {
    if (this.isCancelled) {
      throw new Error('Cancelled');
    }
  }
}
