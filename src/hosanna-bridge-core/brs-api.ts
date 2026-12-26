// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-empty-object-type */

export type JsonData = Record<string, any>;

export interface IHosannaRenderableFont {
  toFontString(): string;
}

export interface IRenderable {
  div?: HTMLDivElement;
  boundView?: unknown;
  showDebugBounds(show: boolean): void;
  render(): void;
  mount(): void;
  unmount(): void;
}

export interface ThumbnailTiles {
  [key: string]: unknown;
}
export type roLongInteger = number & { __brand: 'roLongInteger' };

/*******************************************************************
 * Video stuff
 *******************************************************************/

/**
 * Interface for objects that can be identified by Hosanna.
 */
export interface IHsIdentifiable {
  //THIS MUST BE ADDED TO CLASSES THAT ARE CREATED ON WEB
  _hid?: string; //hosanna adds this to every class instance that is instantiated by it.
}

export interface IReusable extends IHsIdentifiable {
  _cacheKey?: string;
  onWillRelease?(): void; // Called before the object is released to the pool
  onWillReuse?(): void; // Called before the object is reused from the pool
}

/**
 * Interface extending IHsIdentifiable with additional identification properties.
 */
export interface IIdentifiable extends IHsIdentifiable {
  id: string;
  contentId?: string; //used by some data items
}

/**
 * Interface combining IIdentifiable with JsonData.
 */
export interface JsonIdentifiable extends IIdentifiable, JsonData {
}

/**
 * Interface representing a global associative array.
 */
export interface IGlobalAA {
  [key: string]: any;
}

/**
 * Type alias representing time as a number.
 */
export type ITime = number;

/**
 * Type alias representing a color as either a string or number.
 */
export type IColor = string | number;

/**
 * Represents a rectangle with x and y coordinates, width, and height.
 *
 * @property {number} x - The x-coordinate of the top-left corner of the bounding rectangle.
 * @property {number} y - The y-coordinate of the top-left corner of the bounding rectangle.
 * @property {number} width - The width of the bounding rectangle.
 * @property {number} height - The height of the bounding rectangle.
 */
export interface I2DRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Represents the margins around an element.
 *
 * @property {number} left - The size of the left margin.
 * @property {number} right - The size of the right margin.
 * @property {number} top - The size of the top margin.
 * @property {number} bottom - The size of the bottom margin.
 */
export type IMargins = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

/**
 * Represents a color in the RGBA color space.
 *
 * @property {number} red - The red component of the color, ranging from 0 to 255.
 * @property {number} green - The green component of the color, ranging from 0 to 255.
 * @property {number} blue - The blue component of the color, ranging from 0 to 255.
 * @property {number} alpha - The alpha (transparency) component of the color, ranging from 0 to 1.
 */
export interface RGBAColor {
  red: number;
  green: number;
  blue: number;
  alpha: number;
}

export interface IBrsNode {
}

export interface IEvent { }

/**
 * Interface representing app info that extends ISGIAppInfo.
 */
export interface ISGROAppInfo extends ISGIAppInfo { }

/**
 * Interface representing an app manager that extends ISGIAppManager.
 */
export interface ISGROAppManager extends ISGIAppManager { }

/**
 * Interface representing an app memory monitor that extends ISGIAppMemoryMonitor.
 */
export interface ISGROAppMemoryMonitor extends ISGIAppMemoryMonitor { }

/**
 * Interface representing an array that extends multiple array-related interfaces.
 */
export interface ISGROArray extends ISGIArray, ISGIArrayGet, ISGIArrayJoin, ISGIArraySet, ISGIArraySort, ISGIEnum { }

/**
 * Interface representing an associative array that extends ISGIAssociativeArray and ISGIEnum.
 */
export interface ISGROAssociativeArray extends ISGIAssociativeArray, ISGIEnum { }

/**
 * Interface representing an audio guide that extends ISGIAudioGuide.
 */
export interface ISGROAudioGuide extends ISGIAudioGuide { }

/**
 * Interface representing audio metadata that extends ISGIAudioMetaData.
 */
export interface ISGROAudioMetadata extends ISGIAudioMetaData { }

/**
 * Interface representing an audio player that extends multiple audio-related interfaces.
 */
export interface ISGROAudioPlayer extends ISGIAudioPlayer, ISGIGetMessagePort, ISGIHttpAgent, ISGISetMessagePort { }

/**
 * Interface representing a bitmap that extends ISGIDraw2D.
 */
export interface ISGROBitmap extends ISGIDraw2D { }

/**
 * Interface representing a boolean that extends ISGIBoolean and ISGIToStr.
 */
export interface ISGROBoolean extends ISGIBoolean, ISGIToStr { }

/**
 * Interface representing a byte array that extends multiple array-related interfaces.
 */
export interface ISGROByteArray extends ISGIArray, ISGIArrayGet, ISGIArraySet, ISGIByteArray, ISGIEnum { }

/**
 * Interface representing CEC status that extends ISGICECStatus and ISGIMessagePort.
 */
export interface ISGROCECStatus extends ISGICECStatus, ISGIMessagePort { }

/**
 * Interface representing a channel store that extends multiple interfaces.
 */
export interface ISGROChannelStore extends ISGIChannelStore, ISGIGetMessagePort, ISGISetMessagePort { }

/**
 * Interface representing a compositor that extends ISGICompositor.
 */
export interface ISGROCompositor extends ISGICompositor { }

/**
 * Interface representing a datagram socket that extends multiple socket-related interfaces.
 */
export interface ISGRODataGramSocket extends ISGISocket, ISGISocketAsync, ISGISocketCastOption, ISGISocketOption, ISGISocketStatus { }

/**
 * Interface representing date and time functionality that extends ISGIDateTime.
 */
export interface ISGRODateTime extends ISGIDateTime { }

/**
 * Interface representing device crypto functionality that extends ISGIDeviceCrypto.
 */
export interface ISGRODeviceCrypto extends ISGIDeviceCrypto { }

/**
 * Interface representing device info that extends multiple interfaces.
 */
export interface ISGRODeviceInfo extends ISGIDeviceInfo, ISGIGetMessagePort, ISGISetMessagePort { }

/**
 * Interface representing a double that extends ISGIDouble and ISGIToStr.
 */
export interface ISGRODouble extends ISGIDouble, ISGIToStr { }

/**
 * Interface representing DSA functionality that extends ISGIDsa.
 */
export interface ISGRODsa extends ISGIDsa { }

/**
 * Interface representing EVP cipher functionality that extends ISGIEVPCipher.
 */
export interface ISGROEVPCipher extends ISGIEVPCipher { }

/**
 * Interface representing EVP digest functionality that extends ISGIEVPDigest.
 */
export interface ISGROEVPDigest extends ISGIEVPDigest { }

/**
 * Interface representing a file system that extends multiple interfaces.
 */
export interface ISGROFileSystem extends ISGIFileSystem, ISGIGetMessagePort, ISGISetMessagePort { }

/**
 * Interface representing a float that extends ISGIFloat and ISGIToStr.
 */
export interface ISGROFloat extends ISGIFloat, ISGIToStr { }

/**
 * Interface for font operations.
 */
export interface ISGISGROFont extends IBrsNode {
  /** Gets font ascent */
  GetAscent(): number;
  /** Gets font descent */
  GetDescent(): number;
  /** Gets maximum advance width */
  GetMaxAdvance(): number;
  /** Gets height of one line */
  GetOneLineHeight(): number;
  /** Gets width of one line of text */
  GetOneLineWidth(text: string, MaxWidth: number): number;
}

/**
 * Interface for font registry operations.
 */
export interface ISGISGROFontRegistry extends IBrsNode {
  /** Gets font with specified properties */
  Get(family: string, size: number, bold: boolean, italic: boolean): any;
  /** Gets default font */
  GetDefaultFont(): any;
  /** Gets default font with specified properties */
  GetDefaultFont(size: number, bold: boolean, italic: boolean): any;
  /** Gets default font size */
  GetDefaultFontSize(): number;
  /** Gets available font families */
  GetFamilies(): any;
  /** Gets font with specified properties */
  GetFont(family: string, size: number, bold: boolean, italic: boolean): any;
  /** Registers font from file */
  Register(path: string): boolean;
}

/**
 * Interface representing a font that extends ISGISGROFont and IHosannaRenderableFont.
 */
export interface ISGROFont extends ISGISGROFont, IHosannaRenderableFont { }

/**
 * Interface representing a font registry that extends ISGISGROFontRegistry.
 */
export interface ISGROFontRegistry extends ISGISGROFontRegistry { }

/**
 * Interface representing a function that extends ISGIFunction and ISGIToStr.
 */
export interface ISGROFunction extends ISGIFunction, ISGIToStr { }

/**
 * Interface representing HDMI status that extends ISGIHdmiStatus and ISGISetMessagePort.
 */
export interface ISGROHdmiStatus extends ISGIHdmiStatus, ISGISetMessagePort { }

/**
 * Interface representing HMAC functionality that extends ISGIHMAC.
 */
export interface ISGROHMAC extends ISGIHMAC { }

/**
 * Interface representing an HTTP agent that extends ISGIHttpAgent.
 */
export interface ISGROHttpAgent extends ISGIHttpAgent { }

/**
 * Interface representing image metadata that extends ISGIImageMetaData.
 */
export interface ISGROImageMetadata extends ISGIImageMetaData { }

/**
 * Interface representing input functionality that extends ISGIInput.
 */
export interface ISGROInput extends ISGIInput { }

/**
 * Interface representing an integer that extends multiple integer-related interfaces.
 */
export interface ISGROInt extends ISGIInt, ISGIIntOps, ISGIToStr { }

/**
 * Interface representing an invalid value that extends ISGIToStr.
 */
export interface ISGROInvalid extends ISGIToStr { }

/**
 * Interface representing a list that extends multiple list-related interfaces.
 */
export interface ISGROList extends ISGIArray, ISGIArrayGet, ISGIArraySet, ISGIEnum, ISGIList, ISGIListToArray { }

/**
 * Interface representing localization functionality that extends ISGILocalization.
 */
export interface ISGROLocalization extends ISGILocalization { }

/**
 * Interface representing a long integer that extends ISGILongInt and ISGIToStr.
 */
export interface ISGROLongInteger extends ISGILongInt, ISGIToStr { }

/**
 * Interface representing a message port that extends ISGIMessagePort.
 */
export interface ISGROMessagePort extends ISGIMessagePort { }

/**
 * Interface representing a microphone that extends multiple interfaces.
 */
export interface ISGROMicrophone extends ISGIGetMessagePort, ISGIMicrophone, ISGISetMessagePort { }

/**
 * Interface representing a path that extends ISGIPath and ISGIString.
 */
export interface ISGROPath extends ISGIPath, ISGIString { }

/**
 * Interface representing a program guide that extends ISGIProgramGuide.
 */
export interface ISGROProgramGuide extends ISGIProgramGuide { }

/**
 * Interface representing regex functionality that extends ISGIRegex.
 */
export interface ISGRORegex extends ISGIRegex { }

/**
 * Interface representing a region that extends ISGIRegion.
 */
export interface ISGRORegion extends ISGIRegion { }

/**
 * Interface representing a registry that extends ISGIRegistry.
 */
export interface ISGRORegistry extends ISGIRegistry { }

/**
 * Interface representing a registry section that extends ISGIRegistrySection.
 */
export interface ISGRORegistrySection extends ISGIRegistrySection { }

/**
 * Interface representing remote info that extends ISGIRemoteInfo.
 */
export interface ISGRORemoteInfo extends ISGIRemoteInfo { }

/**
 * Interface representing RSA functionality that extends ISGIRSA.
 */
export interface ISGRORSA extends ISGIRSA { }

/**
 * Interface representing a screen that extends multiple screen-related interfaces.
 */
export interface ISGROScreen extends ISGIDraw2D, ISGIGetMessagePort, ISGIScreen, ISGISetMessagePort { }

/**
 * Interface representing a socket address that extends ISGISocketAddress.
 */
export interface ISGROSocketAddress extends ISGISocketAddress { }

/**
 * Interface representing a sprite that extends ISGISprite.
 */
export interface ISGROSprite extends ISGISprite { }

/**
 * Interface representing a stream socket that extends multiple socket-related interfaces.
 */
export interface ISGROStreamSocket extends ISGISocket, ISGISocketAsync, ISGISocketConnection, ISGISocketConnectionoption, ISGISocketConnectionstatus, ISGISocketStatus { }

/**
 * Interface representing a string that extends multiple string-related interfaces.
 */
export interface ISGROString extends ISGIString, ISGIStringOps, ISGIToStr { }

/**
 * Interface representing a system log that extends ISGISystemLog.
 */
export interface ISGROSystemLog extends ISGISystemLog { }

/**
 * Interface representing text-to-speech functionality that extends multiple interfaces.
 */
export interface ISGROTextToSpeech extends ISGIGetMessagePort, ISGISetMessagePort, ISGITextToSpeech { }

/**
 * Interface representing a texture manager that extends multiple interfaces.
 */
export interface ISGROTextureManager extends ISGIGetMessagePort, ISGIHttpAgent, ISGISetMessagePort, ISGITextureManager { }

/**
 * Interface representing a texture request that extends multiple interfaces.
 */
export interface ISGROTextureRequest extends ISGIHttpAgent, ISGITextureRequest { }

/**
 * Interface representing a timespan that extends ISGITimeSpan.
 */
export interface ISGROTimespan extends ISGITimeSpan { }

/**
 * Interface representing a URL transfer that extends multiple interfaces.
 */
export interface ISGROUrlTransfer extends ISGIGetMessagePort, ISGIHttpAgent, ISGISetMessagePort, ISGIUrlTransfer { }

/**
 * Interface representing a video player that extends multiple interfaces.
 */
export interface ISGROVideoPlayer extends ISGIGetMessagePort, ISGIHttpAgent, ISGISetMessagePort, ISGIVideoPlayer { }

/**
 * Interface representing an XML element that extends ISGIXMLElement.
 */
export interface ISGROXMLElement extends ISGIXMLElement { }

/**
 * Interface representing an XML list that extends multiple list-related interfaces.
 */
export interface ISGROXMLList extends ISGIList, ISGIListToArray, ISGIXMLList { }

/**
 * Interface representing application information.
 */
export interface ISGIAppInfo extends IBrsNode {
  /** Gets the device ID */
  GetDevID(): string;
  /** Gets the application ID */
  GetID(): string;
  /** Gets the application subtitle */
  GetSubtitle(): string;
  /** Gets the application title */
  GetTitle(): string;
  /** Gets a value for a given key */
  GetValue(key: string): string;
  /** Gets the application version */
  GetVersion(): string;
  /** Checks if the application is in development mode */
  IsDev(): boolean;
}

/**
 * Interface representing the application manager.
 */
export interface ISGIAppManager extends IBrsNode {
  /** Gets the screensaver timeout duration */
  GetScreensaverTimeout(): number;
  /** Gets the application uptime */
  GetUptime(): any;
  /** Checks if an application is installed */
  IsAppInstalled(channelID: string, version: string): boolean;
  /** Enables/disables automatic audio guide */
  SetAutomaticAudioGuideEnabled(enabled: boolean): any;
  /** Sets the now playing content metadata */
  SetNowPlayingContentMetaData(contentMetaData: any): any;
  /** Sets the user signed in state */
  SetUserSignedIn(signedIn: boolean): any;
  /** Sets voice action strings */
  SetVoiceActionStrings(actions: any): any;
  /** Shows the channel store springboard */
  ShowChannelStoreSpringboard(channelID: string): any;
  /** Starts voice action selection request */
  StartVoiceActionSelectionRequest(): any;
}

/**
 * Interface representing application memory monitoring.
 */
export interface ISGIAppMemoryMonitor extends IBrsNode {
  /** Enables/disables memory warning events */
  EnableMemoryWarningEvent(enable: boolean): boolean;
  /** Gets the memory limit percentage */
  GetMemoryLimitPercent(): any;
}

/**
 * Interface representing array operations.
 */
export interface ISGIArray extends IBrsNode {
  /** Appends an array */
  Append(array: any): any;
  /** Clears the array */
  Clear(): any;
  /** Gets the array count */
  Count(): number;
  /** Deletes an item at specified index */
  Delete(index: number): boolean;
  /** Returns the last element without removing it */
  Peek(): any;
  /** Removes and returns the last element */
  Pop(): any;
  /** Adds an element to the end */
  Push(tvalue: any): any;
  /** Removes and returns the first element */
  Shift(): any;
  /** Adds an element to the beginning */
  Unshift(tvalue: any): any;
}

/**
 * Interface for getting array entries.
 */
export interface ISGIArrayGet extends IBrsNode {
  /** Gets an entry at specified index */
  GetEntry(index: number): any;
}

/**
 * Interface for joining array elements.
 */
export interface ISGIArrayJoin extends IBrsNode {
  /** Joins array elements with a separator */
  Join(separator: string): string;
}

/**
 * Interface for setting array entries.
 */
export interface ISGIArraySet extends IBrsNode {
  /** Sets an entry at specified index */
  SetEntry(index: number, tvalue: any): any;
}

/**
 * Interface for array sorting operations.
 */
export interface ISGIArraySort extends IBrsNode {
  /** Reverses the array */
  Reverse(): any;
  /** Sorts the array */
  Sort(flags: string): any;
  /** Sorts the array by a field name */
  SortBy(fieldName: string, flags: string): any;
}

/**
 * Interface representing associative array operations.
 */
export interface ISGIAssociativeArray extends IBrsNode {
  /** Adds or replaces a key-value pair */
  AddReplace(key: string, value: any): any;
  /** Appends another associative array */
  Append(aa: any): any;
  /** Clears the associative array */
  Clear(): any;
  /** Gets the count of items */
  Count(): number;
  /** Deletes an item by key */
  Delete(key: string): boolean;
  /** Checks if a key exists */
  DoesExist(key: string): boolean;
  /** Gets all items */
  Items(): any;
  /** Gets all keys */
  Keys(): string[];
  /** Looks up a value by key */
  Lookup(key: string): any;
  /** Looks up a value by key (case insensitive) */
  LookupCI(key: string): any;
  /** Sets case sensitive mode */
  SetModeCaseSensitive(): any;
}

/**
 * Interface representing audio guide functionality.
 */
export interface ISGIAudioGuide extends IBrsNode {
  /** Flushes the audio guide */
  Flush(): any;
  /** Says text through audio guide */
  Say(text: string, flushSpeech: boolean, dontRepeat: boolean): number;
  /** Adds silence for specified duration */
  Silence(duration: number): number;
}

/**
 * Interface representing audio metadata.
 */
export interface ISGIAudioMetaData extends IBrsNode {
  /** Gets audio properties */
  GetAudioProperties(): any;
  /** Gets cover art */
  GetCoverArt(): any;
  /** Gets audio tags */
  GetTags(): any;
  /** Sets the URL for the audio */
  SetUrl(url: string): any;
}

/**
 * Interface representing audio player functionality.
 */
export interface ISGIAudioPlayer extends IBrsNode {
  /** Adds content to the player */
  AddContent(contentItem: any): any;
  /** Clears all content */
  ClearContent(): any;
  /** Pauses playback */
  Pause(): boolean;
  /** Starts playback */
  Play(): boolean;
  /** Resumes playback */
  Resume(): boolean;
  /** Seeks to specified offset */
  Seek(offsetMs: number): boolean;
  /** Sets the content list */
  SetContentList(contentList: any): any;
  /** Enables/disables loop */
  SetLoop(enable: boolean): any;
  /** Sets the next item */
  SetNext(item: number): any;
  /** Sets timed metadata for keys */
  SetTimedMetaDataForKeys(keys: any): any;
  /** Stops playback */
  Stop(): boolean;
}

/**
 * Interface representing boolean operations.
 */
export interface ISGIBoolean extends IBrsNode {
  /** Gets boolean value */
  GetBoolean(): boolean;
  /** Sets boolean value */
  SetBoolean(value: boolean): any;
}

/**
 * Interface representing byte array operations.
 */
export interface ISGIByteArray extends IBrsNode {
  /** Appends file content to byte array */
  AppendFile(path: string): boolean;
  /** Appends partial file content to byte array */
  AppendFile(path: string, start_pos: number, length: number): boolean;
  /** Converts ASCII string to byte array */
  FromAsciiString(s: string): any;
  /** Converts Base64 string to byte array */
  FromBase64String(s: string): any;
  /** Converts hex string to byte array */
  FromHexString(hexstring: string): any;
  /** Gets CRC32 of entire byte array */
  GetCRC32(): number;
  /** Gets CRC32 of byte array portion */
  GetCRC32(start: number, length: number): number;
  /** Gets signed byte at index */
  GetSignedByte(index: number): number;
  /** Gets signed long at index */
  GetSignedLong(index: number): number;
  /** Checks if CPU is little endian */
  IsLittleEndianCPU(): boolean;
  /** Reads file into byte array */
  ReadFile(path: string): boolean;
  /** Reads partial file into byte array */
  ReadFile(path: string, start_pos: number, length: number): boolean;
  /** Sets resize parameters */
  SetResize(min_size: number, auto_resize: boolean): any;
  /** Converts to ASCII string */
  ToAsciiString(): string;
  /** Converts to Base64 string */
  ToBase64String(): string;
  /** Converts to hex string */
  ToHexString(): string;
  /** Writes byte array to file */
  WriteFile(path: string): boolean;
  /** Writes portion of byte array to file */
  WriteFile(path: string, start_index: number, length: number): boolean;
}

/**
 * Interface representing CEC status.
 */
export interface ISGICECStatus extends IBrsNode {
  /** Checks if device is active source */
  IsActiveSource(): boolean;
}

/**
 * Interface representing channel store operations.
 */
export interface ISGIChannelStore extends IBrsNode {
  /** Clears order */
  ClearOrder(): void;
  /** Confirms partner order */
  ConfirmPartnerOrder(confirmOrderInfo: any, productID: string): any;
  /** Updates order quantity */
  DeltaOrder(code: any, qty: number): number;
  /** Processes order */
  DoOrder(): boolean;
  /** Enables/disables fake server */
  FakeServer(enable: boolean): void;
  /** Gets catalog */
  GetCatalog(): void;
  /** Gets channel credentials */
  GetChannelCred(): any;
  /** Gets device attestation */
  GetDeviceAttestation(nonce: string): string;
  /** Gets identity */
  GetIdentity(): number;
  /** Gets order */
  GetOrder(): any;
  /** Gets partial user data */
  GetPartialUserData(properties: string, requestInfo: any): any;
  /** Gets purchases */
  GetPurchases(): void;
  /** Gets store catalog */
  GetStoreCatalog(): void;
  /** Gets user data */
  GetUserData(): any;
  /** Gets user region data */
  GetUserRegionData(): any;
  /** Requests partner order */
  RequestPartnerOrder(orderInfo: any, productID: string): any;
  /** Sets order */
  SetOrder(order: ISGROList, orderInfo: any): void;
  /** Stores channel credential data */
  StoreChannelCredData(data: string): any;
  /** Gets all purchases */
  GetAllPurchases(): void;
}

/**
 * Interface representing compositor operations.
 */
export interface ISGICompositor extends IBrsNode {
  /** Processes animation tick */
  AnimationTick(duration: number): any;
  /** Changes matching regions */
  ChangeMatchingRegions(oldRegion: any, newRegion: any): any;
  /** Draws content */
  Draw(): any;
  /** Draws all content */
  DrawAll(): any;
  /** Creates new animated sprite */
  NewAnimatedSprite(x: number, y: number, regionArray: any, z: number): any;
  /** Creates new sprite */
  NewSprite(x: number, y: number, region: any, z: number): any;
  /** Sets draw destination */
  SetDrawTo(destBitmap: any, rgbaBackground: number): any;
}

/**
 * Interface representing date/time operations.
 */
export interface ISGIDateTime extends IBrsNode {
  /** Formats date as string */
  AsDateString(format: string): string;
  /** Formats localized date as string */
  AsDateStringLoc(format: string): string;
  /** Formats date as string without parameters */
  AsDateStringNoParam(): string;
  /** Converts to seconds */
  AsSeconds(): number;
  /** Formats localized time as string */
  AsTimeStringLoc(format: string): string;
  /** Creates from ISO8601 string */
  FromISO8601String(dateString: string): any;
  /** Creates from seconds */
  FromSeconds(numSeconds: number): any;
  /** Gets day of month */
  GetDayOfMonth(): number;
  /** Gets day of week */
  GetDayOfWeek(): number;
  /** Gets hours */
  GetHours(): number;
  /** Gets last day of month */
  GetLastDayOfMonth(): number;
  /** Gets milliseconds */
  GetMilliseconds(): number;
  /** Gets minutes */
  GetMinutes(): number;
  /** Gets month */
  GetMonth(): number;
  /** Gets seconds */
  GetSeconds(): number;
  /** Gets timezone offset */
  GetTimeZoneOffset(): number;
  /** Gets weekday name */
  GetWeekday(): string;
  /** Gets year */
  GetYear(): number;
  /** Marks current time */
  Mark(): any;
  /** Converts to ISO string */
  ToISOString(): string;
  /** Converts to ISO string with format */
  ToISOString(format: string): string;
  /** Converts to local time */
  ToLocalTime(): any;
}

/**
 * Interface representing device crypto operations.
 */
export interface ISGIDeviceCrypto extends IBrsNode {
  /** Decrypts data */
  Decrypt(EncryptedData: ISGROByteArray | null, encType: DeviceCryptoEncryptType): ISGROByteArray | null;

/** Encrypts data */
  Encrypt(input: ISGROByteArray | null, encType: DeviceCryptoEncryptType): ISGROByteArray | null;
}

export interface ISGIDeviceInfoResolution extends IBrsNode {
  height: number;
  width: number;
  name: string;
}

/**
 * Interface representing device information.
 */
export interface ISGIDeviceInfo extends IBrsNode {
  /** Observes a device info field */
  observeField(fieldName: string, functionName: (event: any) => void, infoFields?: string[]): boolean;
  observeField(fieldName: string, functionName: string, infoFields?: string[]): boolean;
  observeField(fieldName: string, port: any, infoFields?: string[]): boolean;
  /** Observes a device info field in the current scope */
  observeFieldScoped(fieldName: string, functionName: (event: any) => void, infoFields?: string[]): boolean;
  observeFieldScoped(fieldName: string, functionName: string, infoFields?: string[]): boolean;
  observeFieldScoped(fieldName: string, port: any, infoFields?: string[]): boolean;
  /** Stops observing a device info field */
  unobserveField(fieldName: string): boolean;
  /** Stops observing a scoped device info field */
  unobserveFieldScoped(fieldName: string): boolean;
  /** Checks if device can decode audio format */
  CanDecodeAudio(audio_format: any): any;
  /** Checks if device can decode video format */
  CanDecodeVideo(video_format: any): any;
  /** Enables app focus events */
  EnableAppFocusEvent(enable: boolean): any;
  /** Enables audio guide changed events */
  EnableAudioGuideChangedEvent(enable: boolean): any;
  /** Enables codec capability changed events */
  EnableCodecCapChangedEvent(enable: boolean): any;
  /** Enables internet status events */
  EnableInternetStatusEvent(enable: boolean): boolean;
  /** Enables link status events */
  EnableLinkStatusEvent(enable: boolean): boolean;
  /** Enables low memory events */
  EnableLowGeneralMemoryEvent(enabled: boolean): any;
  /** Enables screensaver exited events */
  EnableScreensaverExitedEvent(enable: boolean): any;
  /** Forces internet status check */
  ForceInternetStatusCheck(): boolean;
  /** Gets advertising ID */
  GetAdvertisingId(): string;
  /**
   * @deprecated Use CanDecodeAudio() with an explicit codec format.
   */
  GetAudioDecodeInfo(): any;
  /** Gets audio output channel */
  GetAudioOutputChannel(): string;
  /** Gets captions mode */
  GetCaptionsMode(): string;
  /** Gets captions option */
  GetCaptionsOption(option: string | null): string | undefined;
  /** Gets channel client ID */
  GetChannelClientId(): string;
  /** Gets client tracking ID */
  GetClientTrackingId(): string;
  /** Gets clock format */
  GetClockFormat(): string;
  /** Gets connection info */
  GetConnectionInfo(): any;
  /** Gets connection type */
  GetConnectionType(): string;
  /** Gets country code */
  GetCountryCode(): string;
  /** Gets current locale */
  GetCurrentLocale(): string;
  /** Gets device unique ID */
  GetDeviceUniqueId(): string;
  /** Gets display aspect ratio */
  GetDisplayAspectRatio(): string;
  /** Gets display mode */
  GetDisplayMode(): string;
  /** Gets display properties */
  GetDisplayProperties(): any;
  /** Gets display size */
  GetDisplaySize(): any;
  /** Gets display type */
  GetDisplayType(): string;
  /** Gets DRM info */
  GetDrmInfo(): any;
  /** Gets extended DRM info */
  GetDrmInfoEx(): any;
  /** Gets external IP address */
  GetExternalIp(): string;
  /** Gets friendly name */
  GetFriendlyName(): string;
  /** Gets general memory level */
  GetGeneralMemoryLevel(): string;
  /** Gets graphics platform */
  GetGraphicsPlatform(): string;
  /** Gets internet status */
  GetInternetStatus(): boolean;
  /** Gets IP addresses */
  GetIPAddrs(): any;
  /** Gets link status */
  GetLinkStatus(): boolean;
  /** Gets device model */
  GetModel(): string;
  /** Gets model details */
  GetModelDetails(): any;
  /** Gets model display name */
  GetModelDisplayName(): string;
  /** Gets model type */
  GetModelType(): string;
  /** Gets OS version */
  GetOSVersion(): any;
  /** Gets preferred caption language */
  GetPreferredCaptionLanguage(): string;
  /** Gets random UUID */
  GetRandomUUID(): string;
  /** Gets RIDA */
  GetRIDA(): string;
  /** Gets sound effects volume */
  GetSoundEffectsVolume(): number;
  /** Gets supported graphics resolutions */
  GetSupportedGraphicsResolutions(): any;
  /** Gets timezone */
  GetTimeZone(): string;
  /** Gets UI resolution */
  GetUIResolution(): ISGIDeviceInfoResolution;
  /** Gets user country code */
  GetUserCountryCode(): string;
  /** Gets version */
  GetVersion(): string;
  /**
   * @deprecated Use CanDecodeVideo() with an explicit codec format.
   */
  GetVideoDecodeInfo(): any;
  /** Gets video mode */
  GetVideoMode(): string;
  /** Checks if feature is supported */
  HasFeature(feature: string): boolean;
  /** Checks if ad ID tracking is disabled */
  IsAdIdTrackingDisabled(): boolean;
  /** Checks if audio guide is enabled */
  IsAudioGuideEnabled(): any;
  /** Checks if HDMI is connected */
  IsHDMIConnected(): boolean;
  /** Checks if RIDA is disabled */
  IsRIDADisabled(): boolean;
  /** Checks if store demo mode is enabled */
  IsStoreDemoMode(): boolean;
  /** Sets captions mode */
  SetCaptionsMode(mode: string): boolean;
  /** Gets time since last keypress */
  TimeSinceLastKeypress(): number;
}

/**
 * Interface for handling double precision floating point values.
 */
export interface ISGIDouble extends IBrsNode {
  /** Gets the double value */
  GetDouble(): number;
  /** Sets the double value */
  SetDouble(value: number): any;
}

/**
 * Interface for 2D drawing operations.
 */
export interface ISGIDraw2D extends IBrsNode {
  /** Clears the drawing surface with specified RGBA color */
  Clear(rgba: number): any;
  /** Draws a line between two points with specified RGBA color */
  DrawLine(xStart: number, yStart: number, xEnd: number, yEnd: number, rgba: number): any;
  /** Draws an object at specified coordinates */
  DrawObject(x: number, y: number, src: any): boolean;
  /** Draws a point with specified size and RGBA color */
  DrawPoint(x: number, y: number, size: number, rgba: number): any;
  /** Draws a rectangle with specified dimensions and RGBA color */
  DrawRect(x: number, y: number, width: number, height: number, rgba: number): any;
  /** Draws a rotated object at specified coordinates */
  DrawRotatedObject(x: number, y: number, theta: number, src: any): boolean;
  /** Draws a scaled object at specified coordinates */
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, src: any): boolean;
  /** Draws a scaled object with RGBA color */
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, src: any, rgba: number): boolean;
  /** Draws text with specified font and RGBA color */
  DrawText(text: string, x: number, y: number, rgba: number, font: any): boolean;
  /** Finishes drawing operations */
  Finish(): any;
  /** Gets alpha enable state */
  GetAlphaEnable(): boolean;
  /** Gets byte array from specified region */
  GetByteArray(x: number, y: number, width: number, height: number): any;
  /** Gets height of drawing surface */
  GetHeight(): number;
  /** Gets PNG data from specified region */
  GetPng(x: number, y: number, width: number, height: number): any;
  /** Gets width of drawing surface */
  GetWidth(): number;
  /** Sets alpha enable state */
  SetAlphaEnable(enable: boolean): any;
}

/**
 * Interface for digital signature operations.
 */
export interface ISGIDsa extends IBrsNode {
  /** Sets the digest algorithm */
  SetDigestAlgorithm(algorithm: string): boolean;
  /** Sets private key from file */
  SetPrivateKey(keyFileName: string): number;
  /** Sets private key from byte array */
  SetPrivateKeyFromByteArray(key: ISGROByteArray): number;
  /** Sets public key from file */
  SetPublicKey(keyFileName: string): number;
  /** Sets signing algorithm */
  SetSignAlgorithm(algorithm: string): boolean;
  /** Signs a message */
  Sign(message: ISGROByteArray): any;
  /** Verifies a signature */
  Verify(message: ISGROByteArray, signature: ISGROByteArray): number;
}

/**
 * Interface for enumeration operations.
 */
export interface ISGIEnum extends IBrsNode {
  /** Checks if enumeration is empty */
  IsEmpty(): boolean;
  /** Checks if there is a next item */
  IsNext(): boolean;
  /** Gets next item */
  Next(): any;
  /** Resets enumeration */
  Reset(): any;
}

/**
 * Interface for EVP cipher operations.
 */
export interface ISGIEVPCipher extends IBrsNode {
  /** Finalizes cipher operation */
  Final(): any;
  /** Processes bytes through cipher */
  Process(bytes: any): any;
  /** Reinitializes cipher */
  Reinit(): number;
  /** Sets up cipher parameters */
  Setup(encrypt: boolean, format: string, key: string, iv: string, padding: number): number;
  /** Updates cipher with new bytes */
  Update(bytes: any): any;
}

/**
 * Interface for EVP digest operations.
 */
export interface ISGIEVPDigest extends IBrsNode {
  /** Finalizes digest operation */
  Final(): string;
  /** Processes bytes through digest */
  Process(bytes: ISGROByteArray): string;
  /** Reinitializes digest */
  Reinit(): number;
  /** Sets up digest type */
  Setup(digestType: string): number;
  /** Updates digest with new bytes */
  Update(bytes: ISGROByteArray): void;
}

/**
 * Interface for file system operations.
 */
export interface ISGIFileSystem extends IBrsNode {
  /** Copies a file from source to destination */
  CopyFile(fromPath: string, toPath: string): boolean;
  /** Creates a new directory */
  CreateDirectory(path: string): boolean;
  /** Deletes a file or directory */
  Delete(path: string): boolean;
  /** Checks if path exists */
  Exists(path: string): boolean;
  /** Finds files matching regex pattern */
  Find(dirPath: string, regEx: string): string[];
  /** Recursively finds files matching regex pattern */
  FindRecurse(dirPath: string, regEx: string): any;
  /** Gets directory listing */
  GetDirectoryListing(dirPath: string): any;
  /** Gets volume information */
  GetVolumeInfo(path: string): any;
  /** Gets list of volumes */
  GetVolumeList(): any;
  /** Matches path against pattern */
  Match(path: string, pattern: string): any;
  /** Renames a file or directory */
  Rename(fromPath: string, toPath: string): boolean;
  /** Gets file/directory statistics */
  Stat(path: string): any;
}

/**
 * Interface for float operations.
 */
export interface ISGIFloat extends IBrsNode {
  /** Gets float value */
  GetFloat(): number;
  /** Sets float value */
  SetFloat(value: number): any;
}

/**
 * Interface for function operations.
 */
export interface ISGIFunction extends IBrsNode {
  /** Gets subroutine */
  GetSub(): any;
  /** Sets subroutine */
  SetSub(value: any): any;
}

/**
 * Interface for message port operations.
 */
export interface ISGIGetMessagePort extends IBrsNode {
  /** Gets message port */
  GetMessagePort(): any;
}

/**
 * Interface for HDMI status operations.
 */
export interface ISGIHdmiStatus extends IBrsNode {
  /** Gets HDCP version */
  GetHdcpVersion(): string;
  /** Checks if HDMI is connected */
  IsConnected(): boolean;
  /** Checks if HDCP is active for version */
  IsHdcpActive(version: string): boolean;
}

/**
 * Interface for HMAC operations.
 */
export interface ISGIHMAC extends IBrsNode {
  /** Finalizes HMAC operation */
  Final(): any;
  /** Processes message through HMAC */
  Process(message: any): any;
  /** Reinitializes HMAC */
  Reinit(): number;
  /** Sets up HMAC parameters */
  Setup(digestType: string, key: any): number;
  /** Updates HMAC with partial message */
  Update(partialMesssage: any): any;
}

/**
 * Interface for HTTP agent operations.
 */export interface ISGIHttpAgent extends IBrsNode {
  /** Adds cookies to request */
  AddCookies(cookies: any): boolean;
  /** Adds header to request */
  AddHeader(name: string, value: string): boolean;
  /** Clears all cookies */
  ClearCookies(): any;
  /** Enables cookie handling */
  EnableCookies(): any;
  /** Gets cookies for domain and path */
  GetCookies(domain: string, path: string): any;
  /** Initializes client certificates */
  InitClientCertificates(): boolean;
  /** Sets certificate verification depth */
  SetCertificatesDepth(depth: number): any;
  /** Sets certificate file */
  SetCertificatesFile(path: string): boolean;
  /** Sets multiple headers */
  SetHeaders(nameValueMap: any): boolean;

  /** Perform a fetch using agent defaults; per-request headers MUST override defaults */
  fetch?(url: string, init?: RequestInit): Promise<Response>;
  /** Build a RequestInit with agent defaults merged in (per-request MUST override) */
  applyTo?(init?: RequestInit): RequestInit;
  /** Remove a default header so a single call can "strip" it (e.g., token toggle) */
  RemoveHeader?(name: string): boolean;
}

/**
 * Interface for image metadata operations.
 */
export interface ISGIImageMetaData extends IBrsNode {
  /** Gets image metadata */
  GetMetadata(): any;
  /** Gets raw EXIF data */
  GetRawExif(): any;
  /** Gets specific EXIF tag */
  GetRawExifTag(ifd: number, tagnum: number): any;
  /** Gets thumbnail data */
  GetThumbnail(): any;
  /** Sets image URL */
  SetUrl(url: string): any;
}

/**
 * Interface for input events.
 */
export interface ISGROInputEvent {
  /** Checks if event is input event */
  IsInput(): boolean;
  /** Gets event information */
  GetInfo(): Record<string, any>;
}

/**
 * Interface for URL events.
 */
export interface ISGROURLEvent {
  /** Gets integer value */
  GetInt(): number;
  /** Gets response code */
  GetResponseCode(): number;
  /** Gets failure reason */
  GetFailureReason(): string;
  /** Gets string value */
  GetString(): string;
  /** Gets source identity */
  GetSourceIdentity(): number;
  /** Gets response headers as record */
  GetResponseHeaders(): Record<string, string>;
  /** Gets response headers as array */
  GetResponseHeadersArray(): Array<Record<string, string>>;
  /** Gets target IP address */
  GetTargetIpAddress(): string;
}

/**
 * Interface representing a channel store event in the SGRO system.
 */
export interface ISGROChannelStoreEvent<T> {
  /**
   * Retrieves the response associated with the event.
   * @returns The response data.
   */
  getResponse(): T;

  /**
   * Retrieves the source identity of the event.
   * @returns The source identity as a number.
   */
  getSourceIdentity(): number;

  /**
   * Retrieves the status of the event.
   * @returns The status as a number.
   */
  getStatus(): number;

  /**
   * Retrieves the status message of the event.
   * @returns The status message as a string.
   */
  getStatusMessage(): string;

  /**
   * Checks if the request associated with the event has failed.
   * @returns `true` if the request failed, otherwise `false`.
   */
  isRequestFailed(): boolean;

  /**
   * Checks if the request associated with the event was interrupted.
   * @returns `true` if the request was interrupted, otherwise `false`.
   */
  isRequestInterrupted(): boolean;

  /**
   * Checks if the request associated with the event succeeded.
   * @returns `true` if the request succeeded, otherwise `false`.
   */
  isRequestSucceeded(): boolean;
}

/**
 * Interface for handling input events and message ports.
 */
export interface ISGIInput extends IBrsNode {
  /** Enables transport events */
  EnableTransportEvents(): boolean;
  /** Handles event responses */
  EventResponse(aa: any): boolean;
  /** Gets the message port */
  GetMessagePort(): any;
  /** Sets the message port */
  SetMessagePort(port: any): any;
}

/**
 * Interface for handling integer values.
 */
export interface ISGIInt extends IBrsNode {
  /** Gets the integer value */
  GetInt(): number;
  /** Sets the integer value */
  SetInt(value: number): any;
}

/**
 * Interface for integer operations.
 */
export interface ISGIIntOps extends IBrsNode {
  /** Converts integer to string */
  ToStr(): string;
}

/**
 * Interface for linked list operations.
 */
export interface ISGIList extends IBrsNode {
  /** Adds element to head of list */
  AddHead(tval: any): any;
  /** Adds element to tail of list */
  AddTail(tval: any): any;
  /** Clears the list */
  Clear(): any;
  /** Gets count of elements in list */
  Count(): number;
  /** Gets head element */
  GetHead(): any;
  /** Gets current index */
  GetIndex(): any;
  /** Gets tail element */
  GetTail(): any;
  /** Removes head element */
  RemoveHead(): any;
  /** Removes element at current index */
  RemoveIndex(): any;
  /** Removes tail element */
  RemoveTail(): any;
  /** Resets current index */
  ResetIndex(): boolean;
}

/**
 * Interface for converting list to array.
 */
export interface ISGIListToArray extends IBrsNode {
  /** Converts list to array */
  ToArray(): any;
}

/**
 * Interface for localization operations.
 */
export interface ISGILocalization extends IBrsNode {
  /** Gets localized asset from directory */
  GetLocalizedAsset(dirName: string, fileName: string): string;
  /** Gets plural string based on count */
  GetPluralString(count: number, zeroString: string, oneString: string, pluralString: string): string;
}

/**
 * Interface for handling long integer values.
 */
export interface ISGILongInt extends IBrsNode {
  /** Gets the long integer value */
  GetLongInt(): bigint;
  /** Sets the long integer value */
  SetLongInt(value: bigint): any;
}

/**
 * Interface for message port operations.
 */
export interface ISGIMessagePort extends IBrsNode {
  /** Gets message from port */
  GetMessage(): any;
  /** Peeks at next message without removing it */
  PeekMessage(): any;
  /** Waits for message with timeout */
  WaitMessage(timeout: number): any;
}

/**
 * Interface for microphone operations.
 */
export interface ISGIMicrophone extends IBrsNode {
  /** Checks if recording is possible */
  CanRecord(): boolean;
  /** Records audio to file */
  RecordToFile(wavFilePath: string): boolean;
  /** Sets recording prompt */
  SetPrompt(prompt: string): any;
  /** Starts recording */
  StartRecording(): boolean;
  /** Stops recording */
  StopRecording(): boolean;
}

/**
 * Interface for path operations.
 */
export interface ISGIPath extends IBrsNode {
  /** Changes current path */
  Change(path: string): boolean;
  /** Checks if path is valid */
  IsValid(): boolean;
  /** Splits path into components */
  Split(): any;
}

/**
 * Interface for program guide operations.
 */
export interface ISGIProgramGuide extends IBrsNode {
  /** Gets channels by ID */
  GetChannels(id: number): any;
  /** Gets current and next programs for channel */
  GetNowNextPrograms(channel: string): any;
  /** Gets programs in time range for channel */
  GetPrograms(startTime: ISGRODateTime, channel: string, endTime: ISGRODateTime): any;
  /** Gets guide version */
  GetVersion(): number;
}

/**
 * Interface for regular expression operations.
 */
export interface ISGIRegex extends IBrsNode {
  /** Checks if string matches pattern */
  IsMatch(str: string): boolean;
  /** Gets first match */
  Match(str: string): any;
  /** Gets all matches */
  MatchAll(str: string): any;
  /** Replaces first match */
  Replace(str: string, replacement: string): string;
  /** Replaces all matches */
  ReplaceAll(str: string, replacement: string): string;
  /** Splits string on pattern */
  Split(str: string): any;
}

/**
 * Interface for region operations.
 */
export interface ISGIRegion extends IBrsNode {
  /** Creates copy of region */
  Copy(): any;
  /** Gets bitmap for region */
  GetBitmap(): any;
  /** Gets collision type */
  GetCollisionType(): number;
  /** Gets height */
  GetHeight(): number;
  /** Gets pre-translation X coordinate */
  GetPretranslationX(): number;
  /** Gets pre-translation Y coordinate */
  GetPretranslationY(): number;
  /** Gets scale mode */
  GetScaleMode(): number;
  /** Gets time value */
  GetTime(): number;
  /** Gets width */
  GetWidth(): number;
  /** Gets wrap state */
  GetWrap(): boolean;
  /** Gets X coordinate */
  GetX(): number;
  /** Gets Y coordinate */
  GetY(): number;
  /** Offsets region */
  Offset(x: any, y: any, w: any, h: any): any;
  /** Sets region from source */
  Set(srcRegion: any): any;
  /** Sets circular collision area */
  SetCollisionCircle(xOffset: number, yOffset: number, Radius: number): any;
  /** Sets rectangular collision area */
  SetCollisionRectangle(xOffset: number, yOffset: number, width: number, height: number): any;
  /** Sets collision type */
  SetCollisionType(collisiontype: number): any;
  /** Sets pre-translation coordinates */
  SetPretranslation(x: number, y: number): any;
  /** Sets scale mode */
  SetScaleMode(mode: number): any;
  /** Sets time value */
  SetTime(time: number): any;
  /** Sets wrap state */
  SetWrap(wrap: boolean): any;
}

/**
 * Interface for registry operations.
 */
export interface ISGIRegistry extends IBrsNode {
  /** Deletes registry section */
  Delete(section: string): boolean;
  /** Flushes registry changes */
  Flush(): boolean;
  /** Gets list of sections */
  GetSectionList(): string[];
  /** Gets available space */
  GetSpaceAvailable(): number;
}

/**
 * Interface for registry section operations.
 */
export interface ISGIRegistrySection extends IBrsNode {
  /** Deletes key from section */
  Delete(key: string): boolean;
  /** Checks if key exists */
  Exists(key: string): boolean;
  /** Flushes section changes */
  Flush(): boolean;
  /** Gets list of keys */
  GetKeyList(): string[];
  /** Reads value for key */
  Read(key: string): string;
  /** Reads multiple keys */
  ReadMulti(keysArray: any): any;
  /** Writes value for key */
  Write(key: string, value: string): boolean;
  /** Writes multiple key-value pairs */
  WriteMulti(Object: any): boolean;
}

/**
 * Interface for remote control information.
 */
export interface ISGIRemoteInfo extends IBrsNode {
  /** Gets remote model */
  GetModel(remoteIndex: number): number;
  /** Checks if remote has feature */
  HasFeature(feature: string, remoteIndex: number): boolean;
  /** Checks if remote is awake */
  IsAwake(remoteIndex: number): boolean;
}

/**
 * Interface for RSA cryptographic operations.
 */
export interface ISGIRSA extends IBrsNode {
  /** Sets digest algorithm */
  SetDigestAlgorithm(digestAlgorithm: string): boolean;
  /** Sets private key from file */
  SetPrivateKey(keyFileName: string): number;
  /** Sets public key from file */
  SetPublicKey(keyFileName: string): number;
  /** Signs digest */
  Sign(digest: ISGROByteArray): any;
  /** Verifies signature */
  Verify(digest: ISGROByteArray, signature: ISGROByteArray): number;
}

/**
 * Interface for screen operations.
 */
export interface ISGIScreen extends IBrsNode {
  /** Swaps display buffers */
  SwapBuffers(): any;
}

/**
 * Interface for setting message port.
 */
export interface ISGISetMessagePort extends IBrsNode {
  /** Sets message port */
  SetMessagePort(port: any): any;
}

/**
 * Interface for socket operations.
 */
export interface ISGISocket extends IBrsNode {
  /** Closes socket */
  Close(): any;
  /** Gets socket address */
  GetAddress(): any;
  /** Gets receive buffer count */
  GetCountRcvBuf(): number;
  /** Gets send buffer count */
  GetCountSendBuf(): number;
  /** Gets received from address */
  GetReceivedFromAddress(): any;
  /** Gets send to address */
  GetSendToAddress(): any;
  /** Receives data */
  Receive(data: any, startIndex: number, length: number): number;
  /** Receives string */
  ReceiveStr(length: number): string;
  /** Sends data */
  Send(data: any, startIndex: number, length: number): number;
  /** Sends string */
  SendStr(data: string): number;
  /** Sets socket address */
  SetAddress(sockAddr: any): boolean;
  /** Sets send to address */
  SetSendToAddress(sockAddr: any): boolean;
  /** Gets socket status */
  Status(): number;
}

/**
 * Interface for socket address operations.
 */
export interface ISGISocketAddress extends IBrsNode {
  /** Gets address */
  GetAddress(): string;
  /** Gets hostname */
  GetHostName(): string;
  /** Gets port */
  GetPort(): number;
  /** Checks if address is valid */
  IsAddressValid(): boolean;
  /** Sets address */
  SetAddress(address: string): boolean;
  /** Sets hostname */
  SetHostName(hostname: string): boolean;
  /** Sets port */
  SetPort(port: number): boolean;
}

/**
 * Interface for asynchronous socket operations.
 */
export interface ISGISocketAsync extends IBrsNode {
  /** Gets socket ID */
  GetID(): number;
  /** Checks for exception */
  IsException(): boolean;
  /** Checks if readable */
  IsReadable(): boolean;
  /** Checks if writable */
  IsWritable(): boolean;
  /** Sets exception notification */
  NotifyException(enable: boolean): any;
  /** Sets readable notification */
  NotifyReadable(enable: boolean): any;
  /** Sets writable notification */
  NotifyWritable(enable: boolean): any;
}

/**
 * Interface for socket cast options.
 */
export interface ISGISocketCastOption extends IBrsNode {
  /** Drops multicast group */
  DropGroup(ipAddress: any): boolean;
  /** Gets broadcast state */
  GetBroadcast(): boolean;
  /** Gets multicast loop state */
  GetMulticastLoop(): boolean;
  /** Gets multicast TTL */
  GetMulticastTTL(): number;
  /** Joins multicast group */
  JoinGroup(ipAddress: any): boolean;
  /** Sets broadcast state */
  SetBroadcast(enable: boolean): boolean;
  /** Sets multicast loop state */
  SetMulticastLoop(enable: boolean): boolean;
  /** Sets multicast TTL */
  SetMulticastTTL(ttl: number): boolean;
}

/**
 * Interface for socket connection operations.
 */
export interface ISGISocketConnection extends IBrsNode {
  /** Accepts connection */
  Accept(): any;
  /** Initiates connection */
  Connect(): boolean;
  /** Checks if connected */
  IsConnected(): boolean;
  /** Checks if listening */
  IsListening(): boolean;
  /** Starts listening */
  Listen(backlog: number): boolean;
}

/**
 * Interface for socket connection options.
 */
export interface ISGISocketConnectionoption extends IBrsNode {
  /** Gets keep-alive state */
  GetKeepAlive(): boolean;
  /** Gets linger time */
  GetLinger(): number;
  /** Gets max segment size */
  GetMaxSeg(): number;
  /** Gets no-delay state */
  GetNoDelay(): boolean;
  /** Sets keep-alive state */
  SetKeepAlive(enable: boolean): boolean;
  /** Sets linger time */
  SetLinger(time: number): boolean;
  /** Sets max segment size */
  SetMaxSeg(time: number): boolean;
  /** Sets no-delay state */
  SetNoDelay(enable: boolean): boolean;
}

/**
 * Interface for socket connection status.
 */
export interface ISGISocketConnectionstatus extends IBrsNode {
  /** Checks if connection aborted */
  eConnAborted(): boolean;
  /** Checks if connection refused */
  eConnRefused(): boolean;
  /** Checks if connection reset */
  eConnReset(): boolean;
  /** Checks if connected */
  eIsConn(): boolean;
  /** Checks if not connected */
  eNotConn(): boolean;
}

/**
 * Interface for socket options.
 */
export interface ISGISocketOption extends IBrsNode {
  /** Gets OOB inline state */
  GetOOBInline(): boolean;
  /** Gets receive buffer size */
  GetRcvBuf(): number;
  /** Gets receive timeout */
  GetReceiveTimeout(): number;
  /** Gets address reuse state */
  GetReuseAddr(): boolean;
  /** Gets send buffer size */
  GetSendBuf(): number;
  /** Gets send timeout */
  GetSendTimeout(): number;
  /** Gets TTL */
  GetTTL(): number;
  /** Sets OOB inline state */
  SetOOBInline(inline: boolean): boolean;
  /** Sets receive buffer size */
  SetRcvBuf(size: number): boolean;
  /** Sets receive timeout */
  SetReceiveTimeout(timeout: number): boolean;
  /** Sets address reuse state */
  SetReuseAddr(reuse: boolean): any;
  /** Sets send buffer size */
  SetSendBuf(size: number): boolean;
  /** Sets send timeout */
  SetSendTimeout(timeout: number): boolean;
  /** Sets TTL */
  SetTTL(ttl: number): boolean;
}

/**
 * Interface for socket status.
 */
export interface ISGISocketStatus extends IBrsNode {
  /** Checks if try again */
  eAgain(): boolean;
  /** Checks if already in progress */
  eAlready(): boolean;
  /** Checks if bad address */
  eBadAddr(): boolean;
  /** Checks if destination address required */
  eDestAddrReq(): boolean;
  /** Checks if host unreachable */
  eHostUnreach(): boolean;
  /** Checks if in progress */
  eInProgress(): boolean;
  /** Checks if invalid */
  eInvalid(): boolean;
  /** Checks if OK */
  eOK(): boolean;
  /** Checks if successful */
  eSuccess(): boolean;
  /** Checks if would block */
  eWouldBlock(): boolean;
}

/**
 * Interface for source identity operations.
 */
export interface ISGISourceIdentity extends IBrsNode {
  /** Gets source identity */
  GetSourceIdentity(): number;
}

/**
 * Interface for sprite operations.
 */
export interface ISGISprite extends IBrsNode {
  /** Checks for collision */
  CheckCollision(): any;
  /** Checks for multiple collisions */
  CheckMultipleCollisions(): any;
  /** Gets collidable flags */
  GetCollidableFlags(): number;
  /** Gets sprite data */
  GetData(): any;
  /** Gets drawable flag */
  GetDrawableFlag(): boolean;
  /** Gets member flags */
  GetMemberFlags(): number;
  /** Gets region */
  GetRegion(): any;
  /** Gets X coordinate */
  GetX(): number;
  /** Gets Y coordinate */
  GetY(): number;
  /** Gets Z coordinate */
  GetZ(): number;
  /** Moves sprite by offset */
  MoveOffset(xOffset: number, yOffset: number): any;
  /** Moves sprite to position */
  MoveTo(x: number, y: number): any;
  /** Offsets region */
  OffsetRegion(x: number, y: number, width: number, height: number): any;
  /** Removes sprite */
  Remove(): any;
  /** Sets collidable flags */
  SetCollidableFlags(flags: number): any;
  /** Sets sprite data */
  SetData(data: any): any;
  /** Sets drawable flag */
  SetDrawableFlag(enable: boolean): any;
  /** Sets member flags */
  SetMemberFlags(flags: number): any;
  /** Sets region */
  SetRegion(region: any): any;
  /** Sets Z coordinate */
  SetZ(z: number): any;
}

/**
 * Interface for string operations providing basic string manipulation functionality.
 */
export interface ISGIString extends IBrsNode {
  /** Gets the string value */
  GetString(): string;
  /** Sets the string value with specified length */
  SetString(s: string, len: number): any;
}

/**
 * Interface providing extended string manipulation operations.
 */
export interface ISGIStringOps extends IBrsNode {
  /** Appends a string of specified length */
  AppendString(s: string, len: number): any;
  /** Decodes a URI encoded string */
  DecodeUri(): string;
  /** Decodes a URI component encoded string */
  DecodeUriComponent(): string;
  /** Encodes a string as URI */
  EncodeUri(): string;
  /** Encodes a string as URI component */
  EncodeUriComponent(): string;
  /** Checks if string ends with specified substring */
  EndsWith(matchString: string): boolean;
  /** Checks if string ends with specified substring within length */
  EndsWith(matchString: string, length: number): boolean;
  /** Escapes special characters in string */
  Escape(): string;
  /** Gets HTML entity encoded string */
  GetEntityEncode(): string;
  /** Finds first occurrence of substring */
  Instr(substring: string): number;
  /** Finds first occurrence of substring from start index */
  Instr(start_index: number, substring: string): number;
  /** Gets leftmost characters of specified length */
  Left(len: number): string;
  /** Gets string length */
  Len(): number;
  /** Gets substring from start index */
  Mid(start_index: number): string;
  /** Gets substring of specified length from start index */
  Mid(start_index: number, num_chars: number): string;
  /** Gets rightmost characters of specified length */
  Right(len: number): string;
  /** Sets string value with specified length */
  SetString(s: string, len: number): any;
  /** Splits string by separator */
  Split(separator: string): any;
  /** Checks if string starts with specified substring */
  StartsWith(matchString: string): boolean;
  /** Checks if string starts with substring at position */
  StartsWith(matchString: string, matchPos: number): boolean;
  /** Converts string to float */
  ToFloat(): number;
  /** Converts string to integer */
  ToInt(): number;
  /** Splits string into tokens by delimiter */
  Tokenize(delim: string): any;
  /** Removes whitespace from start and end */
  Trim(): string;
  /** Unescapes special characters in string */
  Unescape(): string;
}

/**
 * Interface for system logging functionality.
 */
export interface ISGISystemLog extends IBrsNode {
  /** Enables logging for specified type */
  EnableType(logType: string): any;
}

/**
 * Interface for text-to-speech functionality.
 */
export interface ISGITextToSpeech extends IBrsNode {
  /** Flushes speech queue */
  Flush(): any;
  /** Gets available languages */
  GetAvailableLanguages(): any;
  /** Gets available voices */
  GetAvailableVoices(): any;
  /** Gets current language */
  GetLanguage(): string;
  /** Gets speech pitch */
  GetPitch(): number;
  /** Gets speech rate */
  GetRate(): number;
  /** Gets current voice */
  GetVoice(): string;
  /** Gets speech volume */
  GetVolume(): number;
  /** Checks if TTS is enabled */
  IsEnabled(): boolean;
  /** Speaks text */
  Say(text: string): number;
  /** Sets language */
  SetLanguage(name: string): any;
  /** Sets pitch */
  SetPitch(pitch: number): any;
  /** Sets rate */
  SetRate(rate: number): any;
  /** Sets voice */
  SetVoice(name: string): any;
  /** Sets volume */
  SetVolume(volume: number): any;
  /** Inserts silence duration */
  Silence(duration: number): number;
}

/**
 * Interface for texture management.
 */
export interface ISGITextureManager extends IBrsNode {
  /** Cancels texture request */
  CancelRequest(req: any): any;
  /** Cleans up textures */
  Cleanup(): any;
  /** Requests texture */
  RequestTexture(req: any): any;
  /** Unloads bitmap by URL */
  UnloadBitmap(url: string): any;
}

/**
 * Interface for texture request configuration.
 */
export interface ISGITextureRequest extends IBrsNode {
  /** Gets request ID */
  GetId(): number;
  /** Gets request state */
  GetState(): number;
  /** Sets async loading */
  SetAsync(async: boolean): any;
  /** Sets scaling mode */
  SetScaleMode(mode: number): any;
  /** Sets texture size */
  SetSize(width: number, height: number): any;
}

/**
 * Interface for time span operations.
 */
export interface ISGITimeSpan extends IBrsNode {
  /** Gets seconds until ISO8601 date */
  GetSecondsToISO8601Date(date: string): number;
  /** Marks current time */
  Mark(): any;
  /** Gets total milliseconds */
  TotalMilliseconds(): number;
  /** Gets total seconds */
  TotalSeconds(): number;
}

/**
 * Interface for string conversion.
 */
export interface ISGIToStr extends IBrsNode {
  /** Converts to string */
  ToStr(): string;
}

/**
 * Interface for URL transfer operations.
 */
export interface ISGIUrlTransfer extends IBrsNode {
  /** Cancels async operation */
  AsyncCancel(): boolean;
  /** Performs async GET to file */
  AsyncGetToFile(filename: string): boolean;
  /** Performs async GET to string */
  AsyncGetToString(): boolean;
  /** Performs async HEAD request */
  AsyncHead(): boolean;
  /** Performs async POST from file */
  AsyncPostFromFile(filename: string): boolean;
  /** Performs async POST from file to file */
  AsyncPostFromFileToFile(fromFile: string, toFile: string): boolean;
  /** Performs async POST from string */
  AsyncPostFromString(request: string): boolean;
  /** Enables response encodings */
  EnableEncodings(enable: boolean): boolean;
  /** Enables fresh connection */
  EnableFreshConnection(enable: boolean): boolean;
  /** Enables host verification */
  EnableHostVerification(enable: boolean): boolean;
  /** Enables peer verification */
  EnablePeerVerification(enable: boolean): boolean;
  /** Enables resume capability */
  EnableResume(enable: boolean): boolean;
  /** URL escapes text */
  Escape(text: string): string;
  /** Gets failure reason */
  GetFailureReason(): string;
  /** Gets transfer identity */
  GetIdentity(): number;
  /** Gets request string */
  GetRequest(): string;
  /** Performs GET to file */
  GetToFile(filename: string): number;
  /** Performs GET to string */
  GetToString(): string;
  /** Gets URL */
  GetUrl(): string;
  /** Performs HEAD request */
  Head(): any;
  /** Performs POST from file */
  PostFromFile(filename: string): number;
  /** Performs POST from string */
  PostFromString(request: string): number;
  /** Sets body retention on error */
  RetainBodyOnError(retain: boolean): boolean;
  /** Sets HTTP version */
  SetHttpVersion(version: string): any;
  /** Sets minimum transfer rate */
  SetMinimumTransferRate(bytes_per_second: number, period_in_seconds: number): boolean;
  /** Sets request string */
  SetRequest(req: string): any;
  /** Sets URL */
  SetUrl(url: string): any;
  /** Sets authentication */
  SetUserAndPassword(user: string, password: string): boolean;
  /** URL unescapes text */
  Unescape(text: string): string;
  /** URL encodes string */
  UrlEncode(url: string): string;
}

/**
 * Interface for video player functionality.
 */
export interface ISGIVideoPlayer extends IBrsNode {
  /** Adds content item */
  AddContent(contentItem: any): any;
  /** Changes audio track */
  ChangeAudioTrack(trackID: string): any;
  /** Clears content */
  ClearContent(): any;
  /** Gets audio tracks */
  GetAudioTracks(): any;
  /** Gets caption renderer */
  GetCaptionRenderer(): any;
  /** Gets playback duration */
  GetPlaybackDuration(): number;
  /** Pauses playback */
  Pause(): boolean;
  /** Starts playback */
  Play(): boolean;
  /** Pre-buffers content */
  PreBuffer(): boolean;
  /** Resumes playback */
  Resume(): boolean;
  /** Seeks to position */
  Seek(offsetMs: number): boolean;
  /** Sets CGMS protection level */
  SetCGMS(level: number): any;
  /** Sets content list */
  SetContentList(contentList: any): any;
  /** Sets destination rectangle */
  SetDestinationRect(rect: any): any;
  /** Sets destination rectangle by coordinates */
  SetDestinationRect(x: number, y: number, w: number, h: number): any;
  /** Enables/disables audio */
  setEnableAudio(enable: boolean): any;
  /** Sets loop mode */
  SetLoop(loop: boolean): any;
  /** Sets Macrovision level */
  SetMacrovisionLevel(level: number): any;
  /** Sets maximum video decode resolution */
  SetMaxVideoDecodeResolution(width: number, height: number): any;
  /** Sets next item */
  SetNext(item: number): any;
  /** Sets position notification period */
  SetPositionNotificationPeriod(period: number): any;
  /** Sets timed metadata keys */
  SetTimedMetaDataForKeys(keys: any): any;
  /** Stops playback */
  Stop(): boolean;
}

/**
 * Interface for XML element operations.
 */
export interface ISGIXMLElement extends IBrsNode {
  /** Adds attribute */
  AddAttribute(attr: string, value: string): any;
  /** Adds body element */
  AddBodyElement(): any;
  /** Adds element */
  AddElement(name: string): any;
  /** Adds element with body */
  AddElementWithBody(name: string, body: any): any;
  /** Adds text */
  AddText(text: string): any;
  /** Clears element */
  Clear(): any;
  /** Generates XML */
  GenXML(gen_header: boolean): string;
  /** Generates XML with header */
  GenXMLHdr(hdr: string): string;
  /** Gets attributes */
  GetAttributes(): any;
  /** Gets body */
  GetBody(): any;
  /** Gets child elements */
  GetChildElements(): any;
  /** Gets child nodes */
  GetChildNodes(): any;
  /** Gets element name */
  GetName(): string;
  /** Gets named elements */
  GetNamedElements(name: string): any;
  /** Gets named elements case-insensitive */
  GetNamedElementsCi(name: string): any;
  /** Gets text content */
  GetText(): string;
  /** Checks for attribute */
  HasAttribute(attr: string): boolean;
  /** Checks element name */
  IsName(name: string): boolean;
  /** Parses XML string */
  Parse(xml: string): boolean;
  /** Sets body */
  SetBody(body: any): any;
  /** Sets element name */
  SetName(name: string): any;
}

/**
 * Interface for XML list operations.
 */
export interface ISGIXMLList extends IBrsNode {
  /** Gets attributes */
  GetAttributes(): any;
  /** Gets child elements */
  GetChildElements(): any;
  /** Gets named elements */
  GetNamedElements(name: string): any;
  /** Gets named elements case-insensitive */
  GetNamedElementsCi(name: string): any;
  /** Gets text content */
  GetText(): string;
  /** Simplifies list */
  Simplify(): any;
}

/**
 * Enum for device encryption types.
 */
export enum DeviceCryptoEncryptType {
  Device = 'device',
  Channel = 'channel',
  Model = 'model'
}

export interface IROAudioGuide {
  /**
   * Speaks the given text via screen reader.
   * @param text - The string to be spoken.
   * @param flushSpeech - If true, interrupts current speech immediately.
   * @param dontRepeat - If true, prevents repeating identical speech.
   * @returns An ID associated with the spoken string.
   */
  Say(text: string, flushSpeech: boolean, dontRepeat: boolean): number;

  /**
   * Interrupts and stops any current text-to-speech.
   */
  Flush(): void;

  /**
   * Suppresses background audio for clarity during speech.
   * @param duration - Time in milliseconds to silence background audio.
   * @returns The number of milliseconds actually silenced.
   */
  Silence(duration: number): number;
}

/**
 * Interface representing the Roku Perfetto tracing object.
 * Perfetto is a performance tracing system available on Roku OS 15.1+.
 */
export interface IROPerfetto {
  /**
   * Records an instant event (point in time).
   * @param name - Event name
   * @param params - Optional parameters object
   */
  instantEvent(name: string, params?: JsonData): void;

  /**
   * Begins a duration event.
   * @param name - Event name
   * @param params - Optional parameters object
   */
  beginEvent(name: string, params?: JsonData): void;

  /**
   * Ends the current duration event.
   */
  endEvent(): void;

  /**
   * Creates a scoped event that automatically ends when the returned object is disposed.
   * @param name - Event name
   * @param params - Optional parameters object
   * @returns Scoped event object with end method, or null if not enabled
   */
  createScopedEvent(name: string, params?: JsonData): { end: () => void } | null;

  /**
   * Records a flow event (for tracking async operations).
   * @param flowId - Unique flow identifier (must be > 0)
   * @param name - Event name
   */
  flowEvent(flowId: number, name: string): void;

  /**
   * Terminates a flow event.
   * @param flowId - Unique flow identifier (must be > 0)
   * @param name - Event name
   */
  terminateFlow(flowId: number, name: string): void;
}

/**
 * DRM INTERFACES
 */

// drm-types.ts

/** Roku-style DRM key systems (lowercase for consistency) */
export type ISGIKeySystem = "playready" | "widevine";

/** Optional request/response wrapping (Roku 14.6-style) */
export type LicenseTemplateType = "JSON" | "XML" | "BASE64";

/** Shared attributes across all DRMs */
export interface ISGIBaseDrmParams extends IBrsNode {
  /**
   * Required: "playready" | "widevine"
   * Keep lowercase to avoid casing issues.
   */
  keySystem: ISGIKeySystem;

  /**
   * Required: License server URL (may include query params).
   * Some feeds call this "licenseUrl"; we normalize elsewhere.
   */
  licenseServerURL: string;

  /** Optional: OOB app-provided data (often base64; semantics are DRM-specific). */
  appData?: string;

  /** Optional: Device provisioning / serialization URL. */
  serializationURL?: string;

  /**
   * Future-proofing: tolerate unknown vendor fields without breaking types.
   * Example: custom headers, tokens, analytics aids, etc.
   */
  [k: string]: unknown;
}

/** PlayReady-only attributes */
export interface ISGIPlayReadyDrmParams extends ISGIBaseDrmParams {
  keySystem: "playready";

  /**
   * @deprecated Use licenseServerURL instead.
   * Historically: license acquisition data or URL depending on encodingType.
   */
  encodingKey?: string;

  /**
   * @deprecated Use licenseServerURL instead.
   * Historically:
   *  - "PlayReadyLicenseAcquisitionUrl"
   *  - "PlayReadyLicenseAcquisitionAndChallenge"
   */
  encodingType?:
  | "PlayReadyLicenseAcquisitionUrl"
  | "PlayReadyLicenseAcquisitionAndChallenge";
}

/** Widevine-only attributes */
export interface ISGIWidevineDrmParams extends ISGIBaseDrmParams {
  keySystem: "widevine";

  /** Optional: license renewal URL (fallback is licenseServerURL). */
  licenseRenewURL?: string;

  /** Optional: Widevine service certificate (base64). */
  serviceCert?: string;

  /**
   * Optional (ms): max wait before rotating WV keys.
   * Roku treats as string; number is fine here—stringify on output if needed.
   */
  lic_acq_window?: number | string;

  /**
   * Roku OS 14.5+: ignore PSSH in init segment.
   * Roku accepts "true"/"false"; boolean is fine here—stringify on output.
   */
  ignoreInitDataPssh?: boolean | "true" | "false";

  /**
   * Roku OS 14.6+: license request template (entire request without challenge).
   * Used together with templateType/requestField/responseField.
   */
  licReqTemplate?: string;

  /**
   * Roku OS 14.6+: how to wrap/transport the challenge.
   * - JSON: licReqTemplate is JSON, and challenge placed via requestField
   * - XML:  licReqTemplate is XML, and challenge replaces LICENSE_CHALLENGE
   * - BASE64: send base64(challenge) in POST body (no template)
   */
  templateType?: LicenseTemplateType;

  /**
   * Roku OS 14.6+: jsonpath/xpath to the element containing LICENSE_CHALLENGE
   * (JSON when templateType=JSON, XML when templateType=XML).
   * Example: ".parameters[0].body"
   */
  requestField?: string;

  /**
   * Roku OS 14.6+: jsonpath/xpath to the element containing base64 license
   * in the server response. Example: ".output.widevine2License.license"
   */
  responseField?: string;

  /**
   * Convenience: bearer/JWT or vendor token if you prefer to keep it on params.
   * (You can also set this via your ISGIHttpAgent headers.)
   */
  token?: string;
}

/** Union of supported DRM param shapes */
export type ISGIDrmParams = ISGIPlayReadyDrmParams | ISGIWidevineDrmParams;
