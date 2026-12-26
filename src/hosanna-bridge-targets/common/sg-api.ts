// hs:exclude-from-platform roku
/* eslint-disable @typescript-eslint/no-unsafe-function-type */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-empty-object-type */
/**
 * Enum representing different video codecs supported by the system.
 */
import { I2DRectangle, IBrsNode, IColor, IEvent, IHosannaRenderableFont, IRenderable, ISGIAssociativeArray, ISGIDrmParams, ISGIHttpAgent, ISGROFont, ISGROMessagePort, ITime, JsonData, ThumbnailTiles } from '@hs-src/hosanna-bridge-core/brs-api';

export enum VideoCodec {
  None = '',
  NoPlayableVideo = 'none',
  Unknown = 'unknown',
  HEVC = 'hevc',
  HEVC_B = 'hevc_b',
  MPEG1 = 'mpeg1',
  MPEG2 = 'mpeg2',
  MPEG4_2 = 'mpeg4_2',
  MPEG4_10B = 'mpeg4_10b',
  MPEG4_15 = 'mpeg4_15',
  AVC_VC1 = 'AVC vc1',
  WMV = 'wmv',
  VP8 = 'vp8',
  VP9 = 'vp9',
}

/**
 * Enum representing possible video error codes.
 */
export enum VideoErrorCode {
  NoError = 0,
  NetworkError = -1,
  ConnectionTimedOut = -2,
  UnknownError = -3,
  EmptyList = -4,
  MediaError = -5,
  DRMError = -6,
}

/**
 * Enum representing video control commands.
 */
export enum VideoControl {
  None = 'none',
  Play = 'play',
  Stop = 'stop',
  Pause = 'pause',
  Resume = 'resume',
  Replay = 'replay',
  Prebuffer = 'prebuffer',
  SkipContent = 'skipcontent',
}

/**
 * Enum representing possible video playback states.
 */
export enum VideoState {
  None = 'none',
  Buffering = 'buffering',
  Playing = 'playing',
  Paused = 'paused',
  Stopping = 'stopping',
  Stopped = 'stopped',
  Finished = 'finished',
  Error = 'error',
}

export enum AudioControl {
  None = 'none',
  Play = 'play',
  Stop = 'stop',
  Pause = 'pause',
  Resume = 'resume',
  Replay = 'replay',
  Prebuffer = 'prebuffer',
  SkipContent = 'skipcontent',
}

export enum AudioState {
  None = 'none',
  Buffering = 'buffering',
  Playing = 'playing',
  Paused = 'paused',
  Stopped = 'stopped',
  Finished = 'finished',
  Error = 'error',
}

/**
 * Enum representing supported media types.
 */
export enum MediaType {
  HLS = 'hls',
  MP3 = 'mp3',
  MP4 = 'mp4',
  Other = 'other',
  DASH = 'dash',
}

/**
 * Enum representing layout direction options.
 */
export enum SGLayoutDirection {
  Horizontal = 'horiz',
  Vertical = 'vert',
}

/**
 * Enum representing horizontal alignment options.
 */
export enum SGHorizontalAlignment {
  Left = 'left',
  Center = 'center',
  Right = 'right',
}

/**
 * Enum representing flex horizontal alignment options.
 */
export enum SGFHorizontalAlignment {
  Left = 'flex-start',
  Center = 'center',
  Right = 'flex-end',
}

/**
 * Enum representing vertical alignment options.
 */
export enum SGVerticalAlignment {
  Top = 'top',
  Center = 'center',
  Bottom = 'bottom',
}

/**
 * Roku SimpleLabel `horizOrigin` — local x=0 is anchored at the left/center/right of the text bounds.
 * @see https://developer.roku.com/docs/references/scenegraph/renderable-nodes/simplelabel.md
 */
export enum SGSimpleLabelHorizOrigin {
  Left = 'left',
  Center = 'center',
  Right = 'right',
}

/**
 * Roku SimpleLabel `vertOrigin` — local y=0 is anchored at the top/center/baseline/bottom of the text.
 */
export enum SGSimpleLabelVertOrigin {
  Top = 'top',
  Center = 'center',
  Baseline = 'baseline',
  Bottom = 'bottom',
}

/**
 * Enum representing flex vertical alignment options.
 */
export enum SGFVerticalAlignment {
  Top = 'flex-start',
  Center = 'center',
  Bottom = 'flex-end',
}

/**
 * Enum representing keyboard entry type options.
 */
export enum SGDyanmicKeyboardEntryType {
  AlphaNumeric = 'alphanumeric',
  Numeric = 'numeric',
}

/**
 * Enum representing the status of an image load operation.
 *
 * @enum {string}
 * @property {string} Failed - Indicates that the image failed to load.
 * @property {string} Loading - Indicates that the image is currently loading.
 * @property {string} None - Indicates that there is no image load operation in progress.
 * @property {string} Ready - Indicates that the image has successfully loaded.
 */
export enum SGImageLoadStatus {
  Failed = 'failed',
  Loading = 'loading',
  None = 'none',
  Ready = 'ready',
}

/**
 * Enum representing the load status of a font.
 *
 * @enum {string}
 * @property {string} NotRegistered - Indicates that the font is not registered.
 * @property {string} FailedToLoad - Indicates that the font failed to load.
 * @property {string} Ready - Indicates that the font has successfully loaded.
 */
export enum FontLoadStatus {
  NotRegistered = 'notRegistered',
  FailedToLoad = 'failedToLoad',
  Ready = 'ready'
}

/**
 * Enum representing the different display modes for loading images in the SG API.
 *
 * @enum {string}
 * @property {string} LimitSize - Display mode where the image size is limited.
 * @property {string} NoScale - Display mode where the image is not scaled.
 * @property {string} ScaleToZoom - Display mode where the image is scaled to zoom.
 * @property {string} ScaleToFit - Display mode where the image is scaled to fit within the container.
 * @property {string} ScaleToFill - Display mode where the image is scaled to fill the entire container.
 */
export enum SGImageLoadDisplayMode {
  LimitSize = 'limitSize',
  NoScale = 'noScale',
  ScaleToZoom = 'scaleToZoom',
  ScaleToFit = 'scaleToFit',
  ScaleToFill = 'scaleToFill',
}

/** Gradient fill styles exposed by SceneGraph Effect nodes. */
export enum SGGradientStyle {
  None = 'none',
  Linear = 'linear',
  Radial = 'radial',
}

/**
 * AnimatedImage uses the device-confirmed lower-case `noscale` default.
 * Existing Poster APIs retain their historical `noScale` spelling.
 */
export type AnimatedImageLoadDisplayMode = SGImageLoadDisplayMode | 'noscale';

/**
 * Playback commands exposed by Roku OS 15.3's AnimatedImage node.
 *
 * @remarks
 * Only `loop` is currently documented by Roku. The remaining commands mirror
 * the vocabulary exposed by the preliminary brs-engine implementation and are
 * intentionally kept in one enum while Roku's full contract is provisional.
 */
export enum AnimatedImageControl {
  None = 'none',
  Loop = 'loop',
  Play = 'play',
  Pause = 'pause',
  Stop = 'stop',
}

/** Load/decode states exposed by Roku OS 15.3's AnimatedImage node. */
export enum AnimatedImageState {
  None = 'none',
  Downloading = 'downloading',
  Ready = 'ready',
  Failed = 'failed',
}

/**
 * Represents the context in which a request for information (RFI) is made.
 * It can be either 'signin' or 'signup'.
 */
export enum SGRequestForInformationContextType {
  SignIn = 'signin',
  SignUp = 'signup',
}

/**
 * Interface representing a zoom row list that extends ISGNArrayGrid.
 */
export interface IZoomRowList extends ISGNArrayGrid { }

/**
 * Interface representing an SG node that extends multiple node-related interfaces.
 * @property {string} id - The unique identifier for the node.
 */
export interface ISGROSGNode extends ISGIAssociativeArray, ISGISGNodeBoundingRect, ISGISGNodeChildren, ISGISGNodeDict, ISGISGNodeField, ISGISGNodeFocus, ISGISGNodeHttpAgentAccess, IRenderable {
  id: string;
}

/**
 * Interface representing an SG screen that extends ISGISGScreen.
 */
export interface ISGROSGScreen extends ISGISGScreen { }

/**
 * Interface representing an app manager theme.
 */
export interface IAppManagerTheme { }

/**
 * Interface for node bounding rectangle operations.
 */
export interface ISGISGNodeBoundingRect extends IBrsNode {
  /** Gets bounding rect relative to ancestor */
  ancestorBoundingRect(ancestor: ISGROSGNode | undefined | null): I2DRectangle;
  /** Gets sub-item bounding rect relative to ancestor */
  ancestorSubBoundingRect(itemnumber: string, ancestor: ISGROSGNode): I2DRectangle;
  /** Gets bounding rect */
  boundingRect(): I2DRectangle;
  /** Gets local bounding rect */
  localBoundingRect(): I2DRectangle;
  /** Gets local sub-item bounding rect */
  localSubBoundingRect(itemnumber: string): I2DRectangle;
  /** Gets scene bounding rect */
  sceneBoundingRect(): I2DRectangle;
  /** Gets scene sub-item bounding rect */
  sceneSubBoundingRect(itemnumber: string): I2DRectangle;
  /** Gets sub-item bounding rect */
  subBoundingRect(itemnumber: string): I2DRectangle;
}

/**
 * Interface for node child operations.
 */
export interface ISGISGNodeChildren extends IBrsNode {
  /** Appends child node */
  appendChild(child: ISGNNode): boolean;
  /** Appends multiple child nodes */
  appendChildren(child_nodes: any): boolean;
  /** Creates child node */
  createChild<T extends ISGNNode = ISGNNode>(nodeType: string): T;
  /** Creates multiple child nodes */
  createChildren<T extends ISGNNode = ISGNNode>(num_children: number, subtype: string): T[];
  /** Gets all child nodes */
  getAll(): any;
  /** Gets all child node metadata */
  getAllMeta(): any;
  /** Gets child node at index */
  getChild(index: number): any;
  /** Gets number of child nodes */
  getChildCount(): number;
  /** Gets multiple child nodes */
  getChildren(num_children: number, index: number): any;
  /** Gets parent node */
  getParent(): ISGNNode | undefined;
  /** Gets root nodes */
  getRoots(): any;
  /** Gets root node metadata */
  getRootsMeta(): any;
  /** Gets scene node */
  getScene(): ISGNNode;
  /** Inserts child node at index */
  insertChild(child: ISGNNode, index: number): boolean;
  /** Inserts multiple child nodes at index */
  insertChildren(child_nodes: any, index: number): boolean;
  /** Removes child node */
  removeChild(child: ISGNNode): boolean;
  /** Removes child node at index */
  removeChildIndex(index: number): boolean;
  /** Removes multiple child nodes */
  removeChildren(child_nodes: ISGNNode[]): boolean;
  /** Removes multiple child nodes at index */
  removeChildrenIndex(num_children: number, index: number): boolean;
  /** Changes node parent */
  reparent(newParent: ISGNNode, adjustTransform: boolean): boolean;
  /** Replaces child node at index */
  replaceChild(newChild: ISGNNode, index: number): boolean;
  /** Replaces multiple child nodes at index */
  replaceChildren(child_nodes: any, index: number): boolean;
  /** Updates node fields */
  update(fields: any, addFields?: boolean): any;
}

/**
 * Interface for node dictionary operations.
 */
export interface ISGISGNodeDict extends IBrsNode {
  /** Clones node */
  clone(isDeepCopy: boolean): any;
  /** Finds node by name */
  findNode(name: string): any;
  /** Checks if nodes are same */
  isSameNode(node: any): boolean;
  /** Checks if node is subtype */
  isSubtype(nodeType: string): boolean;
  /** Gets parent subtype */
  parentSubtype(nodeType: string): string;
  /** Gets node subtype */
  subtype(): string;
}

/**
 * Interface for node field operations.
 */
export interface ISGISGNodeField extends IBrsNode {
  /** Adds field to node */
  addField(fieldName: string, type: string, alwayNotify: boolean): boolean;
  /** Adds multiple fields */
  addFields(fields: any): boolean;
  /** Gets field value */
  getField<T = unknown>(fieldName: string): T;
  /** Gets all fields */
  getFields(): JsonData;
  /** Gets field type */
  getFieldType(fieldName: string): string;
  /** Gets all field types */
  getFieldTypes(): string[];
  /** Checks if field exists */
  hasField(fieldName: string): boolean;
  /** Observes field changes */
  observeField(fieldName: string, functionName: Function, infoFields?: string[]): boolean;
  observeField(fieldName: string, functionName: string, infoFields?: string[]): boolean;
  observeField(fieldName: string, port: any, infoFields?: string[]): boolean;
  /** Observes field changes with scope */
  observeFieldScoped(fieldName: string, functionName: string, infoFields?: string[]): boolean;
  observeFieldScoped(fieldName: string, functionName: Function, infoFields?: string[]): boolean;
  /** @deprecated Use observeFieldScopedEx for scoped message-port registration. */
  observeFieldScoped(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean;
  /** Registers a scoped port observer. Returns false without registering when Roku's Ex API is unavailable. */
  observeFieldScopedEx(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean;
  /** Queues field updates */
  queueFields(queueNode: boolean): boolean;
  /** Removes field */
  removeField(fieldName: string): boolean;
  /** Removes multiple fields */
  removeFields(fieldNames: any): boolean;
  /** Sets field value */
  setField(fieldName: string, value: any): boolean;
  /** Sets multiple field values */
  setFields(fields: any): boolean;
  /** Signals beacon */
  signalBeacon(beacon: string): number;
  /** Gets thread info */
  threadinfo(): any;
  /** Stops observing field */
  unobserveField(fieldName: string): boolean;
  /** Stops observing scoped field */
  unobserveFieldScoped(fieldName: string): boolean;
}

/**
 * Interface for node focus operations.
 */
export interface ISGISGNodeFocus extends IBrsNode {
  /** Checks if node has focus */
  hasFocus(): boolean;
  /** Checks if node is in focus chain */
  isInFocusChain(): boolean;
  /** Sets node focus */
  setFocus(on: boolean): boolean;
}

/**
 * Interface for node HTTP agent access.
 */
export interface ISGISGNodeHttpAgentAccess extends IBrsNode {
  /** Gets HTTP agent */
  getHttpAgent(): any;
  /** Sets HTTP agent */
  setHttpAgent(HTTP_agent: any): boolean;
}

/**
 * Interface for screen operations.
 */
export interface ISGISGScreen extends IBrsNode {
  /** Closes screen */
  Close(): any;
  /** Creates scene */
  CreateScene(sceneType: string): any;
  /** Gets global node */
  getGlobalNode(): ISGNNode;
  /** Gets message port */
  GetMessagePort(): ISGROMessagePort;
  /** Gets scene */
  GetScene(): ISGNNode;
  /** Sets message port */
  SetMessagePort(port: ISGROMessagePort): any;
  /** Shows screen */
  Show(): boolean;
}

/**
 * Interface representing an animation with timing and easing properties.
 */
export interface ISGNAnimation extends ISGNAnimationBase {
  /** Duration of the animation */
  duration?: ITime;
  /** Easing function name */
  easeFunction?: string;
  /** Percentage of easing at start */
  easeInPercent?: number;
  /** Percentage of easing at end */
  easeOutPercent?: number;
  /** Whether animation is optional */
  optional?: boolean;
  /** Whether animation will be skipped */
  willBeSkipped?: boolean;
}

/**
 * Base interface for animations with control and timing properties.
 */
export interface ISGNAnimationBase extends ISGNNode {
  /** Animation control state */
  control?: string;
  /** Delay before animation starts */
  delay?: ITime;
  /** Whether animation repeats */
  repeat?: boolean;
  /** Current animation state */
  state?: string;
}

/**
 * Interface for grid layout with array-based content.
 */
export interface ISGNArrayGrid extends ISGNGroup {
  /** Target item to animate to */
  animateToItem?: number;
  /** Array of column spacing values */
  columnSpacings?: number[];
  /** Array of column width values */
  columnWidths?: number[];
  /** Grid content node */
  content?: ISGNNode;
  /** Currently focused column */
  currFocusColumn?: number;
  /** Current focus feedback opacity */
  currFocusFeedbackOpacity?: number;
  /** Currently focused row */
  currFocusRow?: number;
  /** Currently focused section */
  currFocusSection?: number;
  /** Whether to draw focus feedback */
  drawFocusFeedback?: boolean;
  /** Whether to draw focus feedback on top */
  drawFocusFeedbackOnTop?: boolean;
  /** Fade focus feedback during auto-scroll */
  fadeFocusFeedbackWhenAutoScrolling?: boolean;
  /** Use fixed layout */
  fixedLayout?: boolean;
  /** Focus bitmap blend color */
  focusBitmapBlendColor?: IColor;
  /** Focus bitmap URI */
  focusBitmapUri?: string;
  /** Focused column */
  focusColumn?: number;
  /** Focus footprint bitmap URI */
  focusFootprintBitmapUri?: string;
  /** Focus footprint blend color */
  focusFootprintBlendColor?: IColor;
  /** Focused row */
  focusRow?: number;
  /** Horizontal focus animation style */
  horizFocusAnimationStyle?: string;
  /** Item clipping rectangle */
  itemClippingRect?: any;
  /** Item focus feedback opacity */
  itemcurrFocusFeedbackOpacity?: number;
  /** Currently focused item */
  itemFocused?: number;
  /** Currently selected item */
  itemSelected?: number;
  /** Item size */
  itemSize?: any;
  /** Item spacing */
  itemSpacing?: any;
  /** Currently unfocused item */
  itemUnfocused?: number;
  /** Target item to jump to */
  jumpToItem?: number;
  /** Number of columns */
  numColumns?: number;
  /** Number of render passes */
  numRenderPasses?: number;
  /** Number of rows */
  numRows?: number;
  /** Array of row heights */
  rowHeights?: number[];
  /** Array of row spacings */
  rowSpacings?: number[];
  /** Section divider bitmap URI */
  sectionDividerBitmapUri?: string;
  /** Section divider font */
  sectionDividerFont?: ISGROFont;
  /** Section divider height */
  sectionDividerHeight?: number;
  /** Section divider left offset */
  sectionDividerLeftOffset?: number;
  /** Section divider minimum width */
  sectionDividerMinWidth?: number;
  /** Section divider spacing */
  sectionDividerSpacing?: number;
  /** Section divider text color */
  sectionDividerTextColor?: IColor;
  /** Section divider width */
  sectionDividerWidth?: number;
  /** Skip focus animations */
  skipFocusAnimations?: boolean;
  /** Vertical focus animation style */
  vertFocusAnimationStyle?: string;
  /** Wrap divider bitmap URI */
  wrapDividerBitmapUri?: string;
  /** Wrap divider height */
  wrapDividerHeight?: number;
  /** Wrap divider width */
  wrapDividerWidth?: number;
}

/**
 * Interface for audio playback functionality.
 */
export interface ISGNAudio extends ISGNNode {
  /** Audio format */
  audioFormat?: string;
  /** Auto-play after seeking */
  autoplayAfterSeek?: boolean;
  /** Buffering status object */
  bufferingStatus?: { [key: string]: any };
  /** Audio content node */
  content?: ISGNNode;
  /** Content index */
  contentIndex?: number;
  /** Whether content is a playlist */
  contentIsPlaylist?: boolean;
  /** Audio control state */
  control?: AudioControl;
  /** Audio duration */
  duration?: ITime;
  /** Error code */
  errorCode?: number;
  /** Error message */
  errorMsg?: string;
  /** Loop playback */
  loop?: boolean;
  /** Mute audio */
  mute?: boolean;
  /** Next content index */
  nextContentIndex?: number;
  /** Notification interval */
  notificationInterval?: ITime;
  /** Current position */
  position?: ITime;
  /** Seek position */
  seek?: ITime;
  /** Current state */
  state?: AudioState;
  /** Stream info object */
  streamInfo?: { [key: string]: any };
  /** Streaming segment info */
  streamingSegment?: { [key: string]: any };
  /** Timed metadata */
  timedMetaData?: { [key: string]: any };
  /** Timed metadata selection keys */
  timedMetaDataSelectionKeys?: string[];
  /** Time to start streaming */
  timeToStartStreaming?: ITime;
}

/**
 * Interface for busy spinner component.
 */
export interface ISGNBusySpinner extends ISGNGroup {
  /** Spin direction */
  clockwise?: boolean;
  /** Spinner control state */
  control?: string;
  /** Poster font */
  poster?: ISGROFont;
  /** Spin interval timing */
  spinInterval?: ITime;
}

/**
 * Interface for button component.
 */
export interface ISGNButton extends ISGNGroup {
  /** Button selected event */
  buttonSelected?: IEvent;
  /** Focus bitmap URI */
  focusBitmapUri?: string;
  /** Focused icon URI */
  focusedIconUri?: string;
  /** Focused text color */
  focusedTextColor?: IColor;
  /** Focused text font */
  focusedTextFont?: ISGROFont;
  /** Focus footprint bitmap URI */
  focusFootprintBitmapUri?: string;
  /** Button height */
  height?: number;
  /** Icon URI */
  iconUri?: string;
  /** Maximum width */
  maxWidth?: number;
  /** Minimum width */
  minWidth?: number;
  /** Show focus footprint */
  showFocusFootprint?: boolean;
  /** Button text */
  text?: string;
  /** Text color */
  textColor?: IColor;
  /** Text font */
  textFont?: ISGROFont;
}

/**
 * Interface for button group component.
 */
export interface ISGNButtonGroup extends ISGNLayoutGroup {
  /** Currently focused button */
  buttonFocused?: number;
  /** Button height */
  buttonHeight?: number;
  /** Array of button texts */
  buttons?: string[];
  /** Currently selected button */
  buttonSelected?: number;
  /** Focus bitmap URI */
  focusBitmapUri?: string;
  /** Button to focus */
  focusButton?: number;
  /** Focused icon URI */
  focusedIconUri?: string;
  /** Focused text color */
  focusedTextColor?: IColor;
  /** Focused text font */
  focusedTextFont?: ISGROFont;
  /** Focus footprint bitmap URI */
  focusFootprintBitmapUri?: string;
  /** Icon URI */
  iconUri?: string;
  /** Maximum width */
  maxWidth?: number;
  /** Minimum width */
  minWidth?: number;
  /** Right justify buttons */
  rightJustify?: boolean;
  /** Text color */
  textColor?: IColor;
  /** Text font */
  textFont?: ISGROFont;
}

/**
 * Enum for channel store commands.
 */
export enum SGNChannelStoreCommands {
  /** Confirm partner order */
  ConfirmPartnerOrder = 'confirmPartnerOrder',
  /** Process order */
  DoOrder = 'doOrder',
  /** Get all purchases */
  GetAllPurchases = 'getAllPurchases',
  /** Get catalog */
  GetCatalog = 'getCatalog',
  /** Get channel credentials */
  GetChannelCred = 'getChannelCred',
  /** Get device attestation token */
  GetDeviceAttestationToken = 'getDeviceAttestationToken',
  /** Get purchases */
  GetPurchases = 'getPurchases',
  /** Get store catalog */
  GetStoreCatalog = 'getStoreCatalog',
  /** Get user data */
  GetUserData = 'getUserData',
  /** Get user region data */
  GetUserRegionData = 'getUserRegionData',
  /** Request partner order */
  RequestPartnerOrder = 'requestPartnerOrder',
  /** Store channel credential data */
  StoreChannelCredData = 'storeChannelCredData',
}

export enum SGNChannelStoreV2Commands {
  /** Process order */
  DoOrderV2 = 'DoOrder',
  /** Get catalog */
  GetCatalogV2 = 'GetCatalog',
  /** Query purchase options */
  QueryPurchaseOptions = 'QueryPurchaseOptions',
  /** Get purchases */
  GetPurchasesV2 = 'GetPurchases'
}

/**
 * Interface for channel store credentials.
 */
export interface ISGNChannelStoreChannelCred extends ISGNContentNode {
  /** Channel ID */
  channelID: string;
  /** Error code */
  errorCode: string;
  /** JSON data */
  json: string;
  /** Publisher device ID */
  publisherDeviceID: string;
  /** Status code */
  status: number;
}

/**
 * Interface for channel store user data.
 */
export interface ISGNChannelStoreUserData extends ISGNContentNode {
  /** Birth date */
  birth?: string;
  /** City */
  city?: string;
  /** Country */
  country?: string;
  /** Email */
  email?: string;
  /** First name */
  firstname?: string;
  /** Gender */
  gender?: string;
  /** Last name */
  lastname?: string;
  /** Phone number */
  phone?: string;
  /** State */
  state?: string;
  /** Street address */
  street?: string;
  /** ZIP code */
  zip?: string;
}

/**
 * Interface for requested user data info.
 */
export interface ISGNChannelStoreRequestedUserDataInfo extends ISGNContentNode {
  /** Context type */
  context?: SGRequestForInformationContextType;
  /** Force show data */
  forceShowData?: boolean;
}

/**
 * Interface for partner order request.
 */
export interface ISGNChannelStoreRequestPartnerOrder extends ISGNContentNode {
  /** Price display string */
  priceDisplay: string;
  /** Price value */
  price: string;
  /** Coupon code */
  couponCode: string;
  /** Content key */
  contentKey: string;
  /** Order code */
  code: string;
  /** Order title */
  title?: string;
}

/**
 * Interface for store channel credentials data status.
 */
export interface ISGNChannelStoreStoreChannelCredDataStatus extends ISGNContentNode {
  /** Status code */
  status: number;

/** Response string */
  response: string;
}

export interface ISGNChannelStoreRequest {
  /** Command to execute */
  command: SGNChannelStoreV2Commands | '';
  /** Request parameters */
  params: Record<string, any>;

/** Request context */
  context: Record<string, any>;
}

export enum BillingPhaseType {
  RegularPrice = 'RegularPrice',
  FreeTrial = 'FreeTrial',
  ReducedPrice = 'ReducedPrice',
}

export enum BillingFrequency {
  Monthly = 'Monthly',
  Quarterly = 'Quarterly',
  Yearly = 'Yearly',
}

export enum BillingDurationUnit {
  Day = 'Day',
  Month = 'Month',
  Quarter = 'Quarter',
  Year = 'Year',
}

// A single billing phase inside billingPlans[].phases[]

export interface IBillingPhase {
  billingFrequency?: BillingFrequency; // e.g. "Monthly"
  cost: string;             // e.g. "$0.99"
  name: string;             // e.g. "Regular price phase"
  type: BillingPhaseType;             // e.g. "RegularPrice"
  duration?: {
    quantity: number;
    unit: BillingDurationUnit;
  };
}

// A single billing plan object

export interface IBillingPlan {
  billingType: string;      // e.g. "Subscription"
  phases: IBillingPhase[];  // list of pricing phases
  productIds: string[];     // linked product identifiers
  purchaseId?: string;
  renewalDate?: string;
  state?: string;
  subscriptionId?: string;
}

export interface IRokuChannelStoreV2PurchaseOption {
  addon: boolean;           // is this option an add-on
  billingPlans: IBillingPlan[];
  cost: string;             // localized cost string
  description: string;      // option description
  name: string;             // e.g. "Monthly RRR"
  promotionApplied: boolean;
  rokuOfferId: string;      // unique Roku offer id
  sku: string;              // e.g. "monthly_sub"
  type: string;             // e.g. "MonthlySub"
}

export interface IEntitlement {
  entitlementKey: string;   // e.g. "monthly_subscription_FHD"
  entitlementScope: string; // e.g. "28ee06c3-7dc5-11ec-807b-0242ac110004"
}

export interface IRokuChannelStoreV2Product {
  addon: boolean;                  // whether product is an addon
  entitlementIds: IEntitlement[];  // list of entitlements
  name: string;                    // e.g. "monthly_subscription_FHD"
  productId: string;               // same as entitlementKey in this case
  purchaseOptions: string[];       // e.g. ["monthly_sub"]
  prerequisites: string[];         // list of prerequisite product ids
}

export interface IRokuChannelStoreV2ProductsMap {
  [productId: string]: IRokuChannelStoreV2Product;
}

export interface IRokuChannelStoreV2PurchaseOptionsMap {
  [sku: string]: IRokuChannelStoreV2PurchaseOption;
}

export interface IRokuChannelStoreGetCatalogV2Result {
  products: IRokuChannelStoreV2Product[];
  productsMap: IRokuChannelStoreV2ProductsMap;
  purchaseOptions: IRokuChannelStoreV2PurchaseOption[];
  purchaseOptionsMap: IRokuChannelStoreV2PurchaseOptionsMap;
}

export interface IRokuChannelStoreDoOrderV2Result {
  purchases: IRokuChannelStoreDoOrderV2PurchaseItem[];
}

export interface IRokuChannelStoreDoOrderV2PurchaseItem {
  amount: string;
  description: string;
  externalCode: string;
  freeTrialQuantity: number;
  freeTrialType: string;
  name: string;
  originalAmount: string;
  promotionApplied: boolean;
  purchaseId: string;
  purchaseStatus: string;
  qty: number;
  replacedSubscriptionId: string;
  rokuCustomerId: string;
  sku: string;
  total: string;
  trialCost: string;
  trialQuantity: number;
  trialType: string;
  type: string;
}

export interface IRokuChannelStoreV2EntitlementItem {
  entitlementKey: string;
  entitlementQty: number;
  entitlementScope: string;
  expirationDate: string;
  ownerAppId: string;
}

export interface IRokuChannelStoreV2PurchaseItem {
  addon: boolean;
  billingPlans: IBillingPlan[];
  cost: string;
  description: string;
  name: string;
  purchaseChannel: string;
  purchaseContext: string;
  purchaseDate: string;
  rokuCustomerId: string;
  sku: string;
  type: string;
}

export interface IRokuChannelStoreGetPurchasesV2Result {
  entitlements: IRokuChannelStoreV2EntitlementItem[];
  products: IRokuChannelStoreV2Product[];
  productsMap: {
    [key: string]: IRokuChannelStoreV2Product;
  };
  purchases: IRokuChannelStoreV2PurchaseItem[];
  purchasesMap: {
    [key: string]: IRokuChannelStoreV2PurchaseItem;
  }
}

export interface IRokuChannelStoreRequestResult {
  result: IRokuChannelStoreGetCatalogV2Result | IRokuChannelStoreDoOrderV2Result | IRokuChannelStoreGetPurchasesV2Result | JsonData;
  status: number;
  statusMessage: string;
}

/**
 * Interface for Roku channel store request status.
 */
export interface IRokuChannelStoreRequestStatus {
  command: SGNChannelStoreV2Commands | '';
  status: number;
  statusMessage: string;
  context: Record<string, any>;
  result: IRokuChannelStoreRequestResult;
  requestId: number;
}

export interface ISGNChannelStoreDeviceAttestationToken {
  status: number;
  token?: string;
}

/**
 * Interface for channel store functionality.
 */
export interface ISGNChannelStore extends ISGNNode {
  nonce: string;
  deviceAttestationToken: ISGNChannelStoreDeviceAttestationToken | undefined;
  /** Store catalog */
  catalog: ISGNContentNode | undefined;
  /** Channel credentials */
  channelCred: ISGNChannelStoreChannelCred | undefined;
  /** Channel credentials data */
  channelCredData: string;
  /** Current command */
  command: SGNChannelStoreCommands | '';
  /** Confirm partner order */
  confirmPartnerOrder: ISGNContentNode | undefined;
  /** Partner order confirmation status */
  confirmPartnerOrderStatus: ISGNContentNode | undefined;
  /** Delta order object */
  deltaOrder: object;
  /** Use fake server */
  fakeServer: boolean;
  /** Order */
  order: ISGNContentNode | undefined;
  /** Order status */
  orderStatus: ISGNContentNode | undefined;
  /** Purchases */
  purchases: ISGNContentNode | undefined;
  /** Partner order request */
  requestPartnerOrder: ISGNChannelStoreRequestPartnerOrder | undefined;
  /** Partner order request status */
  requestPartnerOrderStatus: ISGNContentNode | undefined;
  /** Requested user data */
  requestedUserData: string;
  /** Requested user data info */
  requestedUserDataInfo: ISGNChannelStoreRequestedUserDataInfo | undefined;
  /** Store catalog */
  storeCatalog: ISGNContentNode | undefined;
  /** Store channel credentials data status */
  storeChannelCredDataStatus: ISGNChannelStoreStoreChannelCredDataStatus | undefined;
  /** User data */
  userData: ISGNChannelStoreUserData | undefined;
  /** Request status, new field introduced in v.2 */
  requestStatus: IRokuChannelStoreRequestStatus | undefined;
  /** Channel store request */
  request: ISGNChannelStoreRequest | undefined;
}

/**
 * Interface for checklist component.
 */
export interface ISGNCheckList extends ISGNLabelList {
  /** Checked icon URI */
  checkedIconUri?: string;
  /** Array of checked states */
  checkedState?: boolean[];
  /** Check on select */
  checkOnSelect?: boolean;
  /** Focused checked icon URI */
  focusedCheckedIconUri?: string;
  /** Focused unchecked icon URI */
  focusedUncheckedIconUri?: string;
  /** Unchecked icon URI */
  uncheckedIconUri?: string;
}

/**
 * Interface for color field interpolator.
 */
export interface ISGNColorFieldInterpolator extends ISGNNode {
  /** Field to interpolate */
  fieldToInterp?: string;
  /** Interpolation fraction */
  fraction?: number;
  /** Key values */
  key?: number[];
  /** Key-value pairs */
  keyValue?: (string | number)[];
  /** Reverse interpolation */
  reverse?: boolean;
}

/**
 * Interface for component library.
 */
export interface ISGNComponentLibrary extends ISGNNode {
  /** Load status */
  loadStatus?: string;
  /** Library URI */
  uri?: string;
}

/**
 * Interface for content node.
 */
export interface ISGNContentNode extends ISGNNode {
  /** Content URL */
  url?: string;
  /** Content title */
  title?: string;
  /** Stream format */
  streamFormat?: MediaType;
  /** Is live content */
  live?: boolean;
  /** Playback start position */
  playStart?: number;
  /** DRM HTTP Agent */
  drmParams?: ISGIDrmParams;
  /** DRM Headers */
  drmHeaders?: JsonData;
  /** Sidecar subtitle tracks. TrackName is the track URI for external tracks. */
  subtitleTracks?: IVideoSubtitleTrackInfo[];
}

/**
 * Interface for dialog component.
 */
export interface ISGNDialog extends ISGNGroup {
  /** Background URI */
  backgroundUri?: string;
  /** Bullet point texts */
  bulletText?: string[];
  /** Bullet text color */
  bulletTextColor?: IColor;
  /** Bullet text font */
  bulletTextFont?: ISGROFont;
  /** Focused button */
  buttonFocused?: number;
  /** Button group */
  buttonGroup?: ISGNNode;
  /** Button texts */
  buttons?: string[];
  /** Selected button */
  buttonSelected?: number;
  /** Close dialog */
  close?: boolean;
  /** Divider URI */
  dividerUri?: string;
  /** Button to focus */
  focusButton?: number;
  /** Graphic height */
  graphicHeight?: number;
  /** Graphic URI */
  graphicUri?: string;
  /** Graphic width */
  graphicWidth?: number;
  /** Icon URI */
  iconUri?: string;
  /** Maximum height */
  maxHeight?: number;
  /** Message text */
  message?: string;
  /** Message color */
  messageColor?: IColor;
  /** Message font */
  messageFont?: ISGROFont;
  /** Use numbered bullets */
  numberedBullets?: boolean;
  /** Is options dialog */
  optionsDialog?: boolean;
  /** Dialog title */
  title?: string;
  /** Title color */
  titleColor?: IColor;
  /** Title font */
  titleFont?: ISGROFont;
  /** Dialog closed event */
  wasClosed?: IEvent;
  /** Dialog width */
  width?: number;
}

/**
 * Interface for custom keyboard component.
 */
export interface ISGNDynamicCustomKeyboard extends ISGNDynamicKeyboardBase { }

/**
 * Interface for dynamic keyboard component.
 */
export interface ISGNDynamicKeyboard extends ISGNDynamicKeyboardBase {
  /** Voice entry type */
  voiceEntryType?: SGDyanmicKeyboardEntryType;
  /** Voice input enabled */
  voiceEnabled?: boolean;
  /** Maximum text length */
  maxTextLength?: number;
}

/**
 * Base interface for dynamic keyboard components.
 */
export interface ISGNDynamicKeyboardBase extends ISGNGroup {
  /** Keyboard domain */
  domain?: string;
  /** Hide text box */
  hideTextBox?: boolean;
  /** Key grid */
  keyGrid?: any;
  /** Input text */
  text?: string;
  /** Text edit box */
  textEditBox?: any;
}

/**
 * Interface for dynamic key grid component.
 */
export interface ISGNDynamicKeyGrid extends ISGNGroup {
  /** Key to disable */
  disableKey?: string;
  /** Key to enable */
  enableKey?: string;
  /** Focus visibility */
  focusVisible?: boolean;
  /** Horizontal wrapping */
  horizWrap?: boolean;
  /** Jump to key indices */
  jumpToKey?: number[];
  /** Key definition URI */
  keyDefinitionUri?: string;
  /** Focused key */
  keyFocused?: string;
  /** Selected key */
  keySelected?: string;
  /** Grid mode */
  mode?: string;
  /** Color palette */
  palette?: any;
  /** Vertical wrapping */
  vertWrap?: boolean;
}

/**
 * Interface for mini keyboard component.
 */
export interface ISGNDynamicMiniKeyboard extends ISGNDynamicKeyboardBase {
  /** Voice entry type */
  voiceEntryType?: SGDyanmicKeyboardEntryType;
  /** Voice input enabled */
  voiceEnabled?: boolean;
  /** Maximum text length */
  maxTextLength?: number;
}

/**
 * Interface for PIN pad component.
 */
export interface ISGNDynamicPinPad extends ISGNDynamicKeyboardBase {
  /** Voice entry type */
  voiceEntryType?: SGDyanmicKeyboardEntryType;
  /** Voice input enabled */
  voiceEnabled?: boolean;
  /** Maximum text length */
  maxTextLength?: number;
}

/**
 * Interface for float field interpolator.
 */
export interface ISGNFloatFieldInterpolator extends ISGNNode {
  /** Field to interpolate */
  fieldToInterp?: string;
  /** Interpolation fraction */
  fraction?: number;
  /** Key values */
  key?: number[];
  /** Key-value pairs */
  keyValue?: number[];
  /** Reverse interpolation */
  reverse?: boolean;
}

/**
 * Interface for font component.
 */
export interface ISGNFont extends ISGNNode, IHosannaRenderableFont {
  /** Fallback glyph */
  fallbackGlyph?: string;
  /** Font size */
  size?: number;
  /** Font URI */
  uri?: string;
}

/**
 * Interface for grid panel component.
 */
export interface ISGNGridPanel extends ISGNPanel {
  /** Next panel index to create */
  createNextPanelIndex?: number;
  /** Create next panel on item focus */
  createNextPanelOnItemFocus?: boolean;
  /** Grid font */
  grid?: ISGROFont;
  /** Left label font */
  leftLabel?: ISGROFont;
  /** Next panel font */
  nextPanel?: ISGROFont;
  /** Right label font */
  rightLabel?: ISGROFont;
  /** Show section labels */
  showSectionLabels?: boolean;
}

/**
 * Interface for group component.
 */
export interface ISGNGroup extends ISGNNode {
  /** Child render order */
  childRenderOrder?: string;
  /** Clipping rectangle */
  clippingRect?: number[];
  /** Enable render tracking */
  enableRenderTracking?: boolean;
  /** Inherit parent opacity */
  inheritParentOpacity?: boolean;
  /** Inherit parent transform */
  inheritParentTransform?: boolean;
  /** Mute audio guide */
  muteAudioGuide?: boolean;
  /** Opacity value */
  opacity: number;
  /** Render pass */
  renderPass?: number;
  /** Render tracking */
  renderTracking?: string;
  /** Rotation angle */
  rotation: number;
  /** Scale values */
  scale: [number, number];
  /** Scale/rotate center point */
  scaleRotateCenter: [number, number];
  /** Translation values */
  translation: [number, number];
  /** Visibility */
  visible: boolean;
}

/**
 * Interface for info pane component.
 */
export interface ISGNInfoPane { }

/**
 * Interface for key definition file.
 */
export interface ISGNKeyDefintionFile { }

/**
 * Interface for keyboard component.
 */
export interface ISGNKeyboard extends ISGNGroup {
  /** Focus bitmap URI */
  focusBitmapUri?: string;
  /** Focused key color */
  focusedKeyColor?: IColor;
  /** Keyboard bitmap URI */
  keyboardBitmapUri?: string;
  /** Key color */
  keyColor?: IColor;
  /** Show text edit box */
  showTextEditBox?: boolean;
  /** Input text */
  text?: string;
  /** Text edit box */
  textEditBox?: any;
}

/**
 * Interface for keyboard dialog component.
 */
export interface ISGNKeyboardDialog extends ISGNDialog {
  /** Keyboard component */
  keyboard?: ISGNNode;
  /** Input text */
  text?: string;
}

/**
 * Interface for label component.
 */
export interface ISGNLabel extends ISGNLabelBase {
  /** Display partial lines */
  displayPartialLines?: boolean;
  /** Leading ellipsis */
  leadingEllipsis?: boolean;
  /** Line spacing */
  lineSpacing?: number;
  /** Truncate on delimiter */
  truncateOnDelimiter?: string;
}

/**
 * Roku MonoSpaceLabel typographic node — monospace layout for all glyphs (same field set as Label on supported firmware).
 * On device, `monospacedDigits` is redundant; it may still appear on the shared base shape but is ignored for this node type.
 */
export interface ISGNMonoSpaceLabel extends ISGNLabel { }

/**
 * Base interface for label components.
 */
export interface ISGNLabelBase extends ISGNGroup {
  /** Text color */
  color: IColor;
  /** Ellipsis text */
  ellipsisText: string;
  /** Ellipsize on boundary */
  ellipsizeOnBoundary: boolean;
  /** Label font */
  font?: ISGNFont | string;
  /** Label height */
  height: number;
  /** Horizontal alignment */
  horizAlign: SGHorizontalAlignment;
  /** Is text ellipsized */
  isTextEllipsized: boolean;
  /** Maximum lines */
  maxLines: number;
  /** Number of lines */
  numLines: number;
  /** Label text */
  text: string;
  /** Vertical alignment */
  vertAlign: SGVerticalAlignment;
  /** Label width */
  width: number;
  /** Word break characters */
  wordBreakChars?: string;
  /** Text wrapping */
  wrap: boolean;
  /** Monospaced digits */
  monospacedDigits?: boolean;
}

/**
 * Interface for label list component.
 */
export interface ISGNLabelList extends ISGNArrayGrid {
  /** Text color */
  color?: IColor;
  /** Focused text color */
  focusedColor?: IColor;
  /** Focused text font */
  focusedFont?: ISGROFont;
  /** Label font */
  font?: ISGROFont;
  /** Text horizontal alignment */
  textHorizAlign?: SGHorizontalAlignment;
}

/**
 * Interface for layout group component.
 */
export interface ISGNLayoutGroup extends ISGNGroup {
  /** Add spacing after child */
  addItemSpacingAfterChild?: boolean;
  /** Horizontal alignment */
  horizAlignment?: SGHorizontalAlignment;
  /** Item spacing values */
  itemSpacings?: number[];
  /** Layout direction */
  layoutDirection?: string;
  /** Vertical alignment */
  vertAlignment?: SGVerticalAlignment;
}

/**
 * Interface for list panel component.
 */
export interface ISGNListPanel extends ISGNPanel {
  /** Next panel index to create */
  createNextPanelIndex?: number;
  /** Create next panel on item focus */
  createNextPanelOnItemFocus?: boolean;
  /** Left label font */
  leftLabel?: ISGROFont;
  /** List font */
  list?: ISGROFont;
  /** Next panel font */
  nextPanel?: ISGROFont;
  /** Right label font */
  rightLabel?: ISGROFont;
  /** Show section labels */
  showSectionLabels?: boolean;
}

/**
 * Interface for markup grid component.
 */
export interface ISGNMarkupGrid extends ISGNArrayGrid {
  /** Image well bitmap URI */
  imageWellBitmapUri?: string;
  /** Item component name */
  itemComponentName?: string;
}

/**
 * Interface for markup list component.
 */
export interface ISGNMarkupList extends ISGNArrayGrid {
  /** Item component name */
  itemComponentName?: string;
}

/**
 * Interface for mask group component.
 */
export interface ISGNMaskGroup extends ISGNGroup {
  /** Mask bitmap height */
  maskBitmapHeight?: number;
  /** Mask bitmap width */
  maskBitmapWidth?: number;
  /** Mask offset */
  maskOffset?: any;
  /** Mask shape style key (theme.shapes entry); takes precedence over maskUri when resolvable */
  shapeStyle?: string;
  /** Mask size */
  maskSize?: any;
  /** Mask URI */
  maskUri?: string;
}

/**
 * Interface for mini keyboard component.
 */
export interface ISGNMiniKeyboard extends ISGNGroup {
  /** Focus bitmap URI */
  focusBitmapUri?: string;
  /** Focused key color */
  focusedKeyColor?: IColor;
  /** Keyboard bitmap URI */
  keyboardBitmapUri?: string;
  /** Key color */
  keyColor?: IColor;
  /** Lowercase mode */
  lowerCase?: boolean;
  /** Show text edit box */
  showTextEditBox?: boolean;
  /** Input text */
  text?: string;
  /** Text edit box */
  textEditBox?: any;
}

/**
 * Interface for multi-style label component.
 */
export interface ISGNMultiStyleLabel extends ISGNLabelBase {
  /** Text drawing styles keyed by markup tag name. */
  drawingStyles?: { [key: string]: any };
}

/**
 * Interface for base node component.
 */
export interface ISGNNode extends ISGROSGNode {
  /** Change object */
  change?: { [key: string]: any };
  /** Is focusable */
  focusable?: boolean;
  /** Focused child */
  focusedChild?: ISGNNode;
  /** Node ID */
  id: string;

  CallFunc(funcName: string, ...args: unknown[]): unknown;
}

/**
 * Interface for overhang component.
 */
export interface ISGNOverhang extends ISGNGroup { }

/**
 * Interface for overhang panel set scene.
 */
export interface ISGNOverhangPanelSetScene extends ISGNScene { }

/**
 * Interface for panel component.
 */
export interface ISGNPanel extends ISGNGroup { }

/**
 * Interface for panel set component.
 */
export interface ISGNPanelSet extends ISGNGroup {
  /** Panel set height */
  height?: number;
  /** Is going back */
  isGRoingBack?: boolean;
  /** Number of panels */
  numPanels?: number;
  /** Slide duration */
  slideDuration?: number;
  /** Panel set width */
  width?: number;
}

/**
 * Interface for parallel animation component.
 */
export interface ISGNParallelAnimation extends ISGNAnimationBase { }

/**
 * Interface for parental control PIN pad.
 */
export interface ISGNParentalControlPinPad { }

/**
 * Interface for PIN dialog component.
 */
export interface ISGNPinDialog extends ISGNDialog {
  /** PIN value */
  pin?: string;
  /** PIN pad font */
  pinPad?: ISGROFont;
  /** PIN pad focused */
  pinPadFocused?: boolean;
  /** Privacy hint color */
  privacyHintColor?: IColor;
}

/**
 * Interface for PIN pad component.
 */
export interface ISGNPinPad extends ISGNGroup {
  /** Focus bitmap URI */
  focusBitmapUri?: string;
  /** Focused key color */
  focusedKeyColor?: IColor;
  /** Focus visibility */
  focusVisible?: boolean;
  /** Focused item */
  itemFocused?: number;
  /** Keyboard bitmap URI */
  keyboardBitmapUri?: string;
  /** Key color */
  keyColor?: IColor;
  /** PIN value */
  pin?: string;
  /** PIN display bitmap URI */
  pinDisplayBitmapUri?: string;
  /** PIN display text color */
  pinDisplayTextColor?: IColor;
  /** PIN length */
  pinLength?: number;
  /** Secure mode */
  secureMode?: boolean;
  /** Show PIN display */
  showPinDisplay?: boolean;
}

/**
 * Roku OS 16.0 shader effects attached through a Poster node's effect field.
 * @see https://developer.roku.com/dev/docs/effect
 */
export interface ISGNEffect extends ISGNGroup {
  /** Whether the current platform can render effects. */
  readonly supported: boolean;
  /** Corner radii clockwise from top left on verified Roku OS 16.0.4; accepts 0, 1, or 4 pixel values. */
  borderRadius: number[];
  /** Border stroke width in pixels. */
  borderWidth: number;
  /** Gap between the content rectangle and border stroke, in pixels. */
  borderPadding: number;
  /** Border color. */
  borderColor: IColor;
  /** Gradient colors; the first 2 to 8 values are used. */
  gradientColors: IColor[];
  /** Fractional positions matching gradientColors; an empty array distributes them evenly. */
  gradientStops: number[];
  /** Linear gradient angle in degrees, clockwise from up. */
  gradientAngle: number;
  /** Radial gradient center, normalized to the node's width and height. */
  gradientCentre: [number, number];
  /** Radial gradient radii relative to node size; defaults to [0.5, 0.5] on verified Roku OS 16.0.4. */
  gradientRadius: [number, number];
  /** Gradient fill style. */
  gradientStyle: SGGradientStyle;
  /** Apply the gradient over the content. */
  gradientFillContent: boolean;
  /** Apply the gradient over the border. */
  gradientFillBorder: boolean;
}

/**
 * Interface for poster component.
 */
export interface ISGNPoster extends ISGNGroup {
  /** Audio guide text */
  audioGuideText?: string;
  /** Bitmap height */
  bitmapHeight?: number;
  /** Bitmap margins */
  bitmapMargins?: { [key: string]: any };
  /** Bitmap width */
  bitmapWidth?: number;
  /** Blend color */
  blendColor?: IColor;
  /** Roku OS 16.0 effect; requires shaderCompatible before assigning uri. */
  effect?: ISGNEffect;
  /** Failed bitmap opacity */
  failedBitmapOpacity?: number;
  /** Failed bitmap URI */
  failedBitmapUri?: string;
  /** Poster height */
  height?: number;
  /** Load display mode */
  loadDisplayMode?: string;
  /** Load height */
  loadHeight?: number;
  /** Loading bitmap opacity */
  loadingBitmapOpacity?: number;
  /** Loading bitmap URI */
  loadingBitmapUri?: string;
  /** Load status */
  loadStatus?: string;
  /** Load synchronously */
  loadSync?: boolean;
  /** Load width */
  loadWidth?: number;
  /** Allow effects to sample the bitmap; set before uri because decoding fixes this capability. */
  shaderCompatible?: boolean;
  /** Poster URI */
  uri?: string;
  /** Poster width */
  width?: number;
}

/**
 * Roku OS 15.3 AnimatedImage SceneGraph node.
 *
 * @remarks
 * The field list and defaults have been confirmed from a device node dump.
 * Roku has not yet published the complete control/state behavior, so consumers
 * should use the enums above instead of introducing additional string values.
 * A blank mimeType selects animated WebP; Lottie uses
 * `video/lottie+json`.
 */
export interface ISGNAnimatedImage extends ISGNGroup {
  /** Text exposed to platform accessibility/audio-guide services. */
  audioGuideText?: string;
  /** Playback command. */
  control?: AnimatedImageControl;
  /** Human-readable load/decode error, or an empty string on success. */
  error?: string;
  /** Opacity of the bitmap displayed after a load/decode failure. */
  failedBitmapOpacity?: number;
  /** Bitmap displayed after a load/decode failure. */
  failedBitmapUri?: string;
  /** Rendered height. A value of 0 falls back to mediaHeight. */
  height?: number;
  /** Image sizing behavior. */
  loadDisplayMode?: AnimatedImageLoadDisplayMode;
  /** Decode/display height hint. */
  loadHeight?: number;
  /** Opacity of the bitmap displayed while content is downloading. */
  loadingBitmapOpacity?: number;
  /** Bitmap displayed while content is downloading. */
  loadingBitmapUri?: string;
  /** Decode/display width hint. */
  loadWidth?: number;
  /** Natural decoded media height. */
  mediaHeight?: number;
  /** Natural decoded media width. */
  mediaWidth?: number;
  /** `video/lottie+json` for Lottie; blank selects animated WebP. */
  mimeType?: string;
  /** Current load/decode state. */
  state?: AnimatedImageState;
  /** Local package URI or HTTP(S) URL. */
  uri?: string;
  /** Rendered width. A value of 0 falls back to mediaWidth. */
  width?: number;
}

/**
 * Interface for poster grid component that extends array grid functionality.
 */
export interface ISGNPosterGrid extends ISGNArrayGrid {
  /** Base size for posters in the grid */
  basePosterSize?: any;
  /** Color for primary caption text */
  caption1Color?: IColor;
  /** Font settings for primary caption */
  caption1Font?: ISGROFont;
  /** Maximum number of lines for primary caption */
  caption1NumLines?: number;
  /** Color for secondary caption text */
  caption2Color?: IColor;
  /** Font settings for secondary caption */
  caption2Font?: ISGROFont;
  /** Maximum number of lines for secondary caption */
  caption2NumLines?: number;
  /** URI for caption background bitmap image */
  captionBackgroundBitmapUri?: string;
  /** Horizontal alignment of captions */
  captionHorizAlignment?: SGHorizontalAlignment;
  /** Spacing between caption lines */
  captionLineSpacing?: number;
  /** Vertical alignment of captions */
  captionVertAlignment?: string;
  /** Whether caption scrolling is enabled */
  enableCaptionScrolling?: boolean;
  /** Opacity of bitmap shown when poster fails to load */
  failedBitmapOpacity?: number;
  /** URI for bitmap shown when poster fails to load */
  failedBitmapUri?: string;
  /** URI for image well bitmap */
  imageWellBitmapUri?: string;
  /** Opacity of bitmap shown while poster is loading */
  loadingBitmapOpacity?: number;
  /** URI for bitmap shown while poster is loading */
  loadingBitmapUri?: string;
  /** Display mode for posters */
  posterDisplayMode?: string;
  /** Whether to show background for empty captions */
  showBackgroundForEmptyCaptions?: boolean;
  /** Whether to use texture atlas */
  useAtlas?: boolean;
}

/**
 * Interface for progress dialog component.
 */
export interface ISGNProgressDialog extends ISGNDialog {
  /** Spinner node shown during busy state */
  busySpinner?: ISGNNode;
}

/**
 * Interface for radio button list component.
 */
export interface ISGNRadioButtonList extends ISGNLabelList {
  /** URI for checked radio button icon */
  checkedIconUri?: string;
  /** Index of currently checked item */
  checkedItem?: number;
  /** Whether to check item on selection */
  checkOnSelect?: boolean;
  /** URI for focused checked radio button icon */
  focusedCheckedIconUri?: string;
}

/**
 * Interface for rectangle component.
 */
export interface ISGNRectangle extends ISGNGroup {
  effect?: ISGNEffect;
  /** Whether blending is enabled */
  blendingEnabled: boolean;
  /** Rectangle fill color */
  color: any;
  /** Rectangle height */
  height: number;
  /** Rectangle width */
  width: number;
}

/**
 * Interface for rounded-rectangle shape component.
 */
export interface ISGNShape extends ISGNGroup {
  /** Shape type. V1 supports roundRect only. */
  kind: 'roundRect';
  /** Shape fill color */
  fillColor: IColor;
  /** Corner radius in pixels, pill, or [topLeft, topRight, bottomRight, bottomLeft]. */
  cornerRadius: number | 'pill' | [number, number, number, number];
  /** Optional stroke color */
  strokeColor?: IColor;
  /** Optional stroke width */
  strokeWidth?: number;
  /** Optional shadow definitions */
  shadows?: Array<{ inset?: boolean; x: number; y: number; blur: number; spread?: number; color: string }>;
  /** Optional reusable shape style key */
  shapeStyleKey?: string;
  /** Optional image URI used by platforms that render Shape through a Poster fallback. */
  fallbackUri?: string;
  /** Shape height */
  height: number;
  /** Shape width */
  width: number;
}

/**
 * Interface for row list component.
 */
export interface ISGNRowList extends ISGNArrayGrid {
  /** Currently focused column */
  currFocusColumn?: number;
  /** Opacity of bitmap shown when item fails to load */
  failedBitmapOpacity?: number;
  /** URI for bitmap shown when item fails to load */
  failedBitmapUri?: string;
  /** X-axis focus offsets for rows */
  focusXOffset?: number[];
  /** URI for image well bitmap */
  imageWellBitmapUri?: string;
  /** Whether rows have indefinite item counts */
  indefiniteRowItemCount?: boolean[];
  /** Component name for list items */
  itemComponentName?: string;
  /** Target item indices to jump to per row */
  jumpToRowItem?: number[];
  /** Opacity of bitmap shown while item is loading */
  loadingBitmapOpacity?: number;
  /** URI for bitmap shown while item is loading */
  loadingBitmapUri?: string;
  /** Right offset for row counter */
  rowCounterRightOffset?: number;
  /** Animation style for row focus */
  rowFocusAnimationStyle?: string;
  /** Indices of focused items per row */
  rowItemFocused?: number[];
  /** Indices of selected items per row */
  rowItemSelected?: number[];
  /** Size of items per row */
  rowItemSize?: { x: number; y: number }[];
  /** Spacing between items per row */
  rowItemSpacing?: { x: number; y: number }[];
  /** Color of row labels */
  rowLabelColor?: IColor;
  /** Font settings for row labels */
  rowLabelFont?: ISGROFont;
  /** Position offset for row labels */
  rowLabelOffset?: { x: number; y: number }[];
  /** Component name for row titles */
  rowTitleComponentName?: string;
  /** Whether to show row counter per row */
  showRowCounter?: boolean[];
  /** Whether to show counter for short rows */
  showRowCounterForShortRows?: boolean;
  /** Whether to show labels per row */
  showRowLabel?: boolean[];
  /** Whether items have variable widths per row */
  variableWidthItems?: boolean[];
}

/**
 * Interface for RSG palette component.
 */
export interface ISGNRSGPalette extends ISGNNode {
  /** Color definitions */
  colors?: { [key: string]: any };
}

/**
 * Interface for scene component.
 */
export interface ISGNScene extends ISGNGroup {
  /** Whether back button exits scene */
  backExitsScene?: boolean;
  /** Scene background color */
  backgroundColor?: IColor;
  /** URI for scene background */
  backgroundURI?: string;
  /** Current design resolution settings */
  currentDesignResolution?: { [key: string]: any };
  /** Dialog component */
  dialog?: ISGNStandardDialog | ISGNDialog; // ISGNDialog is a legacy type
  /** Optional topmost group for debug UI above dialogs/content */
  getDebugOverlayGroup?(): ISGNGroup | undefined;
  /** Scene palette */
  palete?: any;
}

/**
 * Interface for scrollable text component.
 */
export interface ISGNScrollableText extends ISGNGroup {
  /** Text color */
  color?: IColor;
  /** Font settings */
  font?: ISGROFont;
  /** Component height */
  height?: number;
  /** Horizontal text alignment */
  horizAlign?: SGHorizontalAlignment;
  /** Spacing between text lines */
  lineSpacing?: number;
  /** URI for scrollbar thumb bitmap */
  scrollbarThumbBitmapUri?: string;
  /** URI for scrollbar track bitmap */
  scrollbarTrackBitmapUri?: string;
  /** Text content */
  text?: string;
  /** Vertical text alignment */
  vertAlign?: string;
  /** Component width */
  width?: number;
}

/**
 * Interface for scrolling label component.
 */
export interface ISGNScrollingLabel extends ISGNGroup {
  /** Text color */
  color?: IColor;
  /** Font settings */
  font?: ISGROFont;
  /** Component height */
  height?: number;
  /** Horizontal text alignment */
  horizAlign?: SGHorizontalAlignment;
  /** Maximum width */
  maxWidth?: number;
  /** Number of scroll repetitions */
  repeatCount?: number;
  /** Scrolling speed */
  scrollSpeed?: number;
  /** Text content */
  text?: string;
  /** Vertical text alignment */
  vertAlign?: string;
}

/**
 * Interface for sequential animation component.
 */
export interface ISGNSequentialAnimation extends ISGNAnimationBase { }

/**
 * Roku [SimpleLabel](https://developer.roku.com/docs/references/scenegraph/renderable-nodes/simplelabel.md) —
 * extends `Group`; single-line text with `fontUri` / `fontSize` and origin-based positioning (`horizOrigin` / `vertOrigin`).
 * `width` / `height` are not in Roku’s SimpleLabel field table; Hosanna uses them for web layout / measurement.
 */
export interface ISGNSimpleLabel extends ISGNGroup {
  /** Display string (single line on device). */
  text: string;
  /** Text color (device default 0xddddddff). */
  color: IColor;
  /** Built-in `font:*` name or `pkg:` path to a TrueType/OpenType file. */
  fontUri: string;
  /** Font size in points (ignored for fixed-size built-in system fonts per Roku docs). */
  fontSize: number;
  /** Horizontal anchor for local x=0. */
  horizOrigin: SGSimpleLabelHorizOrigin;
  /** Vertical anchor for local y=0. */
  vertOrigin: SGSimpleLabelVertOrigin;
  /** Hosanna / web layout (not a Roku SimpleLabel XML field). */
  width?: number;
  /** Hosanna / web layout (not a Roku SimpleLabel XML field). */
  height?: number;
}

/**
 * Interface for sound effect component.
 */
export interface ISGNSoundEffect extends ISGNNode {
  /** Playback control state */
  control?: string;
  /** Loading status */
  loadStatus?: string;
  /** Current state */
  state?: string;
  /** Sound file URI */
  uri?: string;
  /** Playback volume */
  volume?: number;
}

/**
 * Interface for standard dialog component.
 */
export interface ISGNStandardDialog extends ISGNGroup {
  /** Index of focused button */
  buttonFocused?: any;
  /** Index of selected button */
  buttonSelected?: any;
  /** Whether dialog is closed */
  close?: boolean;
  /** Dialog height */
  height?: number;
  /** Dialog palette */
  palette?: any;
  /** Event fired when dialog closes */
  wasClosed?: IEvent;
  /** Dialog width */
  width?: number;
}

/**
 * Interface for standard keyboard dialog component.
 */
export interface ISGNStandardKeyboardDialog extends ISGNStandardDialog {
  /** Dialog button labels */
  buttons?: string[];
  /** Input field */
  Field?: any;
  /** Keyboard input domain */
  keyboardDomain?: string;
  /** Dialog messages */
  message?: string[];
  /** Input text */
  text?: string;
  /** Text edit box component */
  textEditBox?: ISGNTextEditBox;
  /** Dialog title */
  title?: string;
}

/**
 * Interface for standard message dialog component.
 */
export interface ISGNStandardMessageDialog extends ISGNStandardDialog {
  /** Bottom message text */
  bottomMessage?: string[];
  /** Bullet point text */
  bulletText?: string[];
  /** Bullet point style */
  bulletType?: string;
  /** Dialog button labels */
  buttons?: string[];
  /** Dialog messages */
  message?: string[];
  /** Dialog title */
  title?: string;
}

/**
 * Interface for standard PIN pad dialog component.
 */
export interface ISGNStandardPinPadDialog extends ISGNStandardDialog {
  /** Dialog button labels */
  buttons?: string[];
  /** Dialog messages */
  message?: string[];
  /** PIN value */
  pin?: string;
  /** Text edit box component */
  textEditBox?: any;
  /** Dialog title */
  title?: string;
}

/**
 * Interface for standard progress dialog component.
 */
export interface ISGNStandardProgressDialog extends ISGNStandardDialog {
  /** Dialog message */
  message?: string;
  /** Dialog title */
  title?: string;
}

/**
 * Interface for standard dialog action card item component.
 */
export interface ISGNStdDlgActionCardItem extends ISGNStdDlgItemBase {
  /** Icon status */
  iconStatus?: any;
  /** Icon type */
  iconType?: string;
}

/**
 * Base interface for standard dialog area components.
 */
export interface ISGNStdDlgAreaBase extends ISGNGroup { }

/**
 * Interface for standard dialog bullet text item component.
 */
export interface ISGNStdDlgBulletTextItem extends ISGNStdDlgItemBase {
  /** Bullet point text */
  bulletText?: string[];
  /** Bullet point style */
  bulletType?: string;
}

/**
 * Interface for standard dialog button component.
 */
export interface ISGNStdDlgButton extends ISGNGroup {
  /** Whether button is disabled */
  disabled?: boolean;
  /** Button text */
  text?: string;
}

/**
 * Interface for standard dialog button area component.
 */
export interface ISGNStdDlgButtonArea extends ISGNStdDlgAreaBase { }

/**
 * Interface for standard dialog content area component.
 */
export interface ISGNStdDlgContentArea extends ISGNStdDlgAreaBase { }

/**
 * Interface for standard dialog custom item component.
 */
export interface ISGNStdDlgCustomItem extends ISGNStdDlgItemBase {
  /** Fixed width field */
  fixedWidthField?: number;
  /** Width field */
  widthField?: number;
}

/**
 * Interface for standard dialog determinate progress item component.
 */
export interface ISGNStdDlgDeterminateProgressItem extends ISGNStdDlgItemBase {
  /** Progress percentage */
  percent?: string;
  /** Progress text */
  text?: string;
}

/**
 * Interface for standard dialog graphic item component.
 */
export interface ISGNStdDlgGraphicItem extends ISGNStdDlgItemBase {
  /** Graphic alignment */
  graphicAlign?: string;
  /** Graphic height */
  graphicHeight?: number;
  /** Graphic image URI */
  graphicUri?: string;
  /** Graphic width */
  graphicWidth?: number;
  /** Item text */
  text?: string;
}

/**
 * Base interface for standard dialog item components.
 */
export interface ISGNStdDlgItemBase extends ISGNGroup {
  /** Whether item is scrollable */
  scrollable?: boolean;
}

/**
 * Interface for standard dialog item group component.
 */
export interface ISGNStdDlgItemGroup extends ISGNStdDlgItemBase {
  /** Index of selected item */
  selectedIndex?: number;
}

/**
 * Interface for standard dialog keyboard item component.
 */
export interface ISGNStdDlgKeyboardItem extends ISGNStdDlgItemBase {
  /** Keyboard layout */
  keyLayout?: string;
  /** Input text */
  text?: string;
  /** Text edit box component */
  textEditBox?: any;
}

/**
 * Interface for standard dialog multi-style text item component.
 */
export interface ISGNStdDlgMultiStyleTextItem extends ISGNStdDlgItemBase {
  /** Audio guide text */
  audioGuideText?: string;
  /** Text drawing styles */
  drawingStyles?: { [key: string]: any };
  /** Item text */
  text?: string;
}

/**
 * Interface for standard dialog progress item component.
 */
export interface ISGNStdDlgProgressItem extends ISGNStdDlgItemBase {
  /** Progress text */
  text?: string;
}

/**
 * Interface for standard dialog side card area component.
 */
export interface ISGNStdDlgSideCardArea extends ISGNStdDlgAreaBase {
  /** Whether area extends to dialog edge */
  extendToDialogEdge?: boolean;
  /** Horizontal alignment */
  horizAlign?: SGHorizontalAlignment;
  /** Whether to show divider */
  showDivider?: boolean;
  /** Area width */
  width?: number;
}

/**
 * Interface for standard dialog text item component.
 */
export interface ISGNStdDlgTextItem extends ISGNStdDlgItemBase {
  /** Audio guide text */
  audioGuideText?: string;
  /** Named text style */
  namedTextStyle?: string;
  /** Item text */
  text?: string;
}

/**
 * Interface for standard dialog title area component.
 */
export interface ISGNStdDlgTitleArea extends ISGNStdDlgAreaBase {
  /** Primary icon URI */
  primaryIcon?: string;
  /** Primary icon vertical offset */
  primaryIconVertOffset?: number;
  /** Primary title text */
  primaryTitle?: string;
  /** Secondary icon URI */
  secondaryIcon?: string;
  /** Secondary icon vertical offset */
  secondaryIconVertOffset?: number;
}

/**
 * Interface for target group component.
 */
export interface ISGNTargetGroup extends ISGNGroup {
  /** Target item to animate to */
  animateToItem?: number;
  /** Target set to animate to */
  animateToTargetSet?: any;
  /** Group content */
  content?: ISGNNode;
  /** Index of currently focused item */
  currFocusItemIndex?: number;
  /** Current target set */
  currTargetSet?: any;
  /** Default focus index for target set */
  defaultTargetSetFocusIndex?: any;
  /** Animation duration */
  duration?: ITime;
  /** Component name for items */
  itemComponentName?: string;
  /** Index of focused item */
  itemFocused?: number;
  /** Index of selected item */
  itemSelected?: number;
  /** Index of unfocused item */
  itemUnfocused?: number;
  /** Target item to jump to */
  jumpToItem?: number;
  /** Whether to show target rectangles */
  showTargetRects?: boolean;
  /** Target set */
  targetSet?: any;
  /** Whether focus wraps around */
  wrap?: boolean;
}

/**
 * Interface for target list component.
 */
export interface ISGNTargetList extends ISGNTargetGroup {
  /** Key for advancing */
  advanceKey?: string;
  /** Focused target sets */
  focusedTargetSet?: any[];
  /** Key for reversing */
  reverseKey?: string;
  /** Unfocused target set */
  unfocusedTargetSet?: any;
}

/**
 * Interface for target set component.
 */
export interface ISGNTargetSet extends ISGNNode {
  /** Target color */
  color?: IColor;
  /** Focus index */
  focusIndex?: number;
  /** Target rectangle coordinates */
  targetRects?: { x: number; y: number; width: number; height: number }[];
}

/**
 * Interface for task component.
 */
export interface ISGNTask extends ISGNNode {
  /** Task control state */
  control?: TaskControl;
  /** Function name to execute */
  functionName?: string;
  /** Current state */
  state?: string;
}

/**
 * Interface for text edit box component.
 */
export interface ISGNTextEditBox extends ISGNGroup {
  /** Wrap and accept newlines in the browser; ignored by Roku and secure inputs. */
  multiline?: boolean;
  /** Font size in design pixels. Zero/unset preserves the platform default. */
  textFontSize?: number;
  /** Uniform multiline text inset in design pixels; unset retains the host default. */
  textPadding?: number;
  /** Multiline line height in design pixels; zero/unset retains the host default. */
  textLineHeight?: number;
  /** Whether box is active */
  active?: boolean;
  /** Solid background color */
  backgroundColor?: IColor;
  /**
   * Programmatic browser input focus. Setting true focuses the input; false
   * blurs it. Synced from browser editing state. Not present on Roku.
   */
  focused?: boolean;
  /** True while the browser input is focused. Observable. Not present on Roku. */
  isEditing?: boolean;
  /** Increments when the user submits via the keyboard action key. Observable. Not present on Roku. */
  submitCount?: number;
  /** Background image URI */
  backgroundUri?: string;
  /** Whether to clear on down key press */
  clearOnDownKey?: boolean;
  /** Text cursor position */
  cursorPosition?: number;
  /** Placeholder hint text */
  hintText?: string;
  /** Color of hint text */
  hintTextColor?: IColor;
  /** Whether to show leading ellipsis */
  leadingEllipsis?: boolean;
  /** Maximum text length */
  maxTextLength?: number;
  /** Whether text is obscured */
  secureMode?: boolean;
  /** Input text */
  text?: string;
  /** Text color */
  textColor?: IColor;
  /** Box width */
  width?: number;
}

/**
 * Interface for time grid component.
 */
export interface ISGNTimeGrid { }

/**
 * Interface for timer component.
 */
export interface ISGNTimer extends ISGNNode {
  /** Timer control state */
  control?: string;
  /** Timer duration */
  duration?: ITime;
  /** Event fired when timer completes */
  fire?: IEvent;
  /** Whether timer repeats */
  repeat?: boolean;
}

/**
 * Interface for 2D vector field interpolator component.
 */
export interface ISGNVector2DFieldInterpolator extends ISGNNode {
  /** Field to interpolate */
  fieldToInterp?: string;
  /** Interpolation fraction */
  fraction?: number;
  /** Key frame values */
  key?: number[];
  /** Key frame target values */
  keyValue?: number[];
  /** Whether to reverse interpolation */
  reverse?: boolean;
}

/**
 * Enum for video caption display modes.
 */
export enum VideoCaptionMode {
  /**
   * Follow the caption preference when supported by the renderer.
   */
  System = 'System',
  Off = 'Off',
  On = 'On',
  InstantReplay = 'Instant replay',
  WhenMuted = 'When mute',
}

/**
 * Interface for video subtitle track information.
 */
export interface IVideoSubtitleTrackInfo {
  /** Track description */
  Description: string;
  /** Track language */
  Language: string;
  /** Track name */
  TrackName: string;
  /** Whether track has accessibility description */
  HasAccessibilityDescription: boolean;
  /** Whether track has accessibility captions */
  HasAccessibilityCaption: boolean;
  /** Whether track has accessibility sign language */
  HasAccessibilitySign: boolean;
}

/**
 * Interface for video audio track information.
 */
export interface IVideoAudioTrackInfo {
  /** Track language */
  Language: string;
  /** Track name */
  Name: string;
  /** Track ID */
  Track: string;
  /** Audio format (optional, e.g., "ISO/IEC 14496-3, Advanced Audio Coding, ASC header") */
  Format?: string;
  /** Whether track has accessibility description */
  HasAccessibilityDescription: boolean;
  /** Whether track has accessibility Enhanced Audio Description */
  HasAccessibilityEAI: boolean;
}

/** One audio selection rule. Put rules in priority order in `values`. */
export interface IVideoAudioSelectionPreference {
  language?: string[];
  /** Roku accepts string values such as "true" and "false", not booleans. */
  descriptive?: string | string[];
}

/** One subtitle selection rule. Put rules in priority order in `values`. */
export interface IVideoSubtitleSelectionPreference extends IVideoAudioSelectionPreference {
  caption?: string;
  easyReader?: string;
}

/** Audio track priorities, available on Roku OS 12.5 and later. */
export interface IVideoAudioSelectionPreferences {
  values: IVideoAudioSelectionPreference[];
  /** Defaults to false, preserving system preferences when they match a track. */
  overrideSystem?: boolean;
}

/** Subtitle track priorities, available on Roku OS 12.5 and later. */
export interface IVideoSubtitleSelectionPreferences {
  values: IVideoSubtitleSelectionPreference[];
  overrideSystem?: boolean;
}

/** Positions of the last rendered samples. Unavailable values are undefined. */
export interface IVideoPositionInfo {
  audio?: number;
  clip_id?: number;
  /** 0: relative to videoStart; 1: UTC. */
  epoch?: 0 | 1;
  video?: number;
}

/** Stream metadata plus its presentation timestamp and transport. */
export interface IVideoTimedMetaData2 {
  [key: string]: unknown;
  data: Record<string, unknown>;
  position: number;
  source: 'emsg' | 'id3' | 'hls' | 'unk';
}

export interface IVideoStreamInfo {
  isUnderrun: boolean;
  isResume: boolean;
  /** Measured network bitrate in bits per second. */
  measuredBitrate: number;
  streamBitrate: number;
  streamUrl: string;
}

export interface IVideoCompletedStreamInfo extends IVideoStreamInfo {
  isFullResult: boolean;
}

/** Caption boundaries and scaling, available on Roku OS 15.3 and later. */
export interface IVideoCaptionRenderArea {
  /** Defaults to fullscreen. Only override mode uses the explicit rectangle. */
  mode?: 'fullscreen' | 'auto' | 'override';
  /** Defaults to true in override mode and false in the other modes. */
  overridePlacement?: boolean;
  /** Defaults to by-width. */
  scaleFonts?: 'off' | 'by-width' | 'by-height';
  /** Defaults to false in override mode and true in the other modes. */
  keepSafeMargins?: boolean;
  /** Rectangle in pixels, relative to the video position in the UI. */
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

/** One entry in the Video node's CDN-switch notification. */
export interface IVideoCdnSwitch {
  URLFilter: string;
  ContentFilter?: string;
  Priority: number;
  Weight: number;
  ServiceLocation?: string;
}

/** The Video node's internal BIF display. */
export interface ISGNBifDisplay extends ISGNGroup {
  frameBgBlendColor?: IColor;
  frameBgImageUri?: string;
  /** Write a stream time in seconds to request the nearest BIF. */
  getNearestFrame?: number;
  /** Read the URI of the requested BIF. */
  nearestFrame?: string;
}

/** The Video node's internal trick-play bar. */
export interface ISGNTrickPlayBar extends ISGNGroup {
  currentTimeMarkerBlendColor?: IColor;
  textColor?: IColor;
  thumbBlendColor?: IColor;
  filledBarBlendColor?: IColor;
  liveFilledBarBlendColor?: IColor;
  filledBarImageUri?: string;
  trackBlendColor?: IColor;
  trackImageUri?: string;
}

/** The Video node's internal buffering or retrieving progress bar. */
export interface ISGNProgressBar extends ISGNGroup {
  width?: number;
  height?: number;
  emptyBarBlendColor?: IColor;
  emptyBarImageUri?: string;
  filledBarBlendColor?: IColor;
  filledBarImageUri?: string;
  trackBlendColor?: IColor;
  trackImageUri?: string;
  percentage?: number;
}

/**
 * Shared Roku Video contract. Declaring a field does not imply that the browser
 * emulator implements its native playback behavior.
 * @see https://developer.roku.com/dev/docs/video
 */
export interface ISGNVideo extends ISGNGroup {
  seekMode: string;
  /** Whether video UI is enabled */
  enableUI: boolean;
  /** Whether trick play is enabled */
  enableTrickPlay: boolean;
  /** Interval for notifications */
  notificationInterval: number;
  /** Video content node */
  content?: ISGNNode;
  /** Current content index */
  contentIndex?: number;
  /** Whether content is a playlist */
  contentIsPlaylist?: boolean;
  /** Video control state */
  control?: VideoControl;
  /** Enable asynchronous stop on Roku OS 12.5+. Wait for stopped before reuse. */
  asyncStopSemantics?: boolean;
  /** Subtitle track selection priorities, available on Roku OS 12.5+. */
  subtitleSelectionPreferences?: IVideoSubtitleSelectionPreferences;
  /** Audio track selection priorities, available on Roku OS 12.5+. */
  audioSelectionPreferences?: IVideoAudioSelectionPreferences;
  /** Decoder statistics */
  decoderStats?: any;
  /** Whether decoder stats are enabled */
  enableDecoderStats?: boolean;
  /** Video error code */
  errorCode?: VideoErrorCode;
  /** Error information */
  errorInfo?: any;
  /** Error message */
  errorMsg?: string;
  /** Error string */
  errorStr?: string;
  /** License status */
  licenseStatus?: any;
  /** Next content index */
  nextContentIndex?: number;
  /** Index of focused playback action button */
  playbackActionButtonFocused?: number;
  /** Text color for focused playback button */
  playbackActionButtonFocusedTextColor?: IColor;
  /** Font for focused playback button */
  playbackActionButtonFocusedTextFont?: ISGROFont;
  /** Blend color for focus indicator */
  playbackActionButtonFocusIndicatorBlendColor?: IColor;
  /** Playback action buttons */
  playbackActionButtons?: any;
  /** Index of selected playback button */
  playbackActionButtonSelected?: number;
  /** Text color for unfocused playback button */
  playbackActionButtonUnfocusedTextColor?: IColor;
  /** Font for unfocused playback button */
  playbackActionButtonUnfocusedTextFont?: ISGROFont;
  /** Playback start information */
  playStartInfo?: any;
  /** Currently streaming segment information */
  streamingSegment?: any;
  /** Most recently downloaded segment information */
  downloadedSegment?: any;
  /** Video playback state */
  state?: VideoState;
  /** URI of video content */
  contentUri?: string;
  /** Type of media */
  mediaType?: MediaType;
  /** Thumbnail tiles */
  thumbnailTiles?: ThumbnailTiles
  /** Whether video loops */
  loop?: boolean;
  /** Video duration */
  duration?: number;
  /** Current playback position */
  position?: number;
  /** Positions of the last rendered audio and video samples. */
  positionInfo?: IVideoPositionInfo;
  /** ID of the currently playing clip. */
  clipId?: number;
  /** Seek position */
  seek?: number;
  /** Resume playback after seek rebuffering. Defaults to true. */
  autoplayAfterSeek?: boolean;
  /** Information about the stream currently playing or buffering. */
  streamInfo?: IVideoStreamInfo;
  /** Information about the last completed or interrupted stream. */
  completedStreamInfo?: IVideoCompletedStreamInfo;
  /** Playback startup time in seconds; zero outside the playing state. */
  timeToStartStreaming?: number;
  /** Start of the buffered range while live video is paused, in seconds. */
  pauseBufferStart?: number;
  /** End of the buffered range while live video is paused, in seconds. */
  pauseBufferEnd?: number;
  /** Presentation position within the paused live buffer, in seconds. */
  pauseBufferPosition?: number;
  /** Whether the paused live buffer could not retain all incoming video. */
  pauseBufferOverflow?: boolean;
  /** Offset for converting relative pause-buffer times to UTC. */
  pauseBufferEpochOffset?: number;
  /** Allow trick-play scrubbing within a live stream's availability window. */
  enableLiveAvailabilityWindow?: boolean;
  /** Allow thumbnailTiles updates during live HLS/DASH playback. */
  enableThumbnailTilesDuringLive?: boolean;
  /** Background overlay URI for the native playback UI. */
  trickPlayBackgroundOverlay?: string;
  /** Internal native playback UI nodes. */
  bifDisplay?: ISGNBifDisplay;
  trickPlayBar?: ISGNTrickPlayBar;
  bufferingBar?: ISGNProgressBar;
  bufferingTextColor?: IColor;
  retrievingBar?: ISGNProgressBar;
  retrievingTextColor?: IColor;
  /** Renderable node shown while playback is paused. */
  pivotNode?: ISGNGroup;
  /** Buffering status */
  bufferingStatus?: any;
  /** Video format/codec */
  videoFormat?: VideoCodec;
  /** Whether audio is muted */
  mute: boolean;
  /** Video width */
  width: number;
  /** Video height */
  height: number;
  /** Global caption display mode */
  globalCaptionMode: VideoCaptionMode;
  /** Whether captions are suppressed */
  suppressCaptions: boolean;
  /** Selected subtitle track */
  subtitleTrack: string;
  /** Currently active subtitle track */
  currentSubtitleTrack: string;
  /** Available subtitle tracks */
  availableSubtitleTracks: IVideoSubtitleTrackInfo[];
  /** Caption style settings */
  captionStyle: any;
  /** Caption positioning and scaling, available on Roku OS 15.3+. */
  captionRenderArea?: IVideoCaptionRenderArea;
  /** Audio track */
  audioTrack: string;
  /** Currently active audio track */
  currentAudioTrack: string;
  /** Available audio tracks */
  availableAudioTracks: IVideoAudioTrackInfo[];
  /** HLS audio switching without interrupting video, available on Roku OS 13+. */
  seamlessAudioTrackSelection?: boolean;
  /** Format of the currently playing audio stream. */
  audioFormat?: string;
  /** Description-track volume, from 0 to 100. Defaults to 50. */
  supplementaryAudioVolume?: number;
  /** Timed metadata emitted by the current stream */
  timedMetaData?: { [key: string]: any };
  /** Timed metadata including its timestamp and source. */
  timedMetaData2?: IVideoTimedMetaData2;
  /** Timed metadata keys to keep when native stream metadata is emitted */
  timedMetaDataSelectionKeys?: string[];
  /** CDN-switch notification entries. */
  cdnSwitch?: IVideoCdnSwitch[];
  /** Maximum decode size [width, height]; zero means unlimited. */
  maxVideoDecodeResolution?: [number, number];
  /** Analog copy protection: none, no more copies, copy once, or no copies. */
  cgms?: 0 | 1 | 2 | 3;
  /** Allow screensaver activation when video occupies less than half the screen. */
  enableScreenSaverWhilePlaying?: boolean;
  /** Suppress the screensaver, including for audio-only playback. */
  disableScreenSaver?: boolean;
  /** Whether the current content is blocked. */
  contentBlocked?: boolean;
  /**
   * Playback speed multiplier; 1 is normal speed. Maps to the native Video node
   * `playbackSpeed` field on Roku (OS 11.5+, trick-play-capable streams),
   * `HTMLMediaElement.playbackRate` in the browser.
   */
  playbackSpeed?: number;
  drmHttpAgent?: ISGIHttpAgent;
  /** Current web cast route kind, when supported by the platform */
  castKind?: 'airplay' | 'chromecast' | 'none';
  /** Whether a cast target is available */
  castAvailable?: boolean;
  /** Whether playback is routed to a wireless/cast target */
  castActive?: boolean;
  /** Shows the platform cast picker when supported */
  showCastPicker?: () => Promise<void>;
  /** Returns the platform cast controller when the target exposes one */
  getCastController?: () => unknown;
}

/**
 * Interface for voice-enabled text edit box component.
 */
export interface ISGNVoiceTextEditBox extends ISGNTextEditBox {
  /** Whether dictation is active */
  isDictating?: boolean;
  /** Whether voice input is enabled */
  voiceEnabled?: boolean;
  /** Type of voice entry */
  voiceEntryType?: string;
  /** Regex filter for voice input */
  voiceInputRegexFilter?: string;
  /** Width of voice tooltip */
  voiceToolTipWidth?: number;
}

/**
 * Interface for managing field observers on nodes.
 */
export interface ISGNodeFieldObserverManager {
  /** Observe changes to a field */
  observeField(fieldName: string, portOrString: string | ISGROMessagePort, infoFields?: string[]): boolean;
  /** Observe changes to a field with scoping */
  observeFieldScoped(fieldName: string, callback: Function | string, infoFields?: string[]): boolean;
  /** @deprecated Use observeFieldScopedEx for scoped message-port registration. */
  observeFieldScoped(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean;
  /** Observe changes through a port in the current scope. */
  observeFieldScopedEx(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean;
  /** Stop observing a field */
  unobserveField(fieldName: string): boolean;
  /** Stop observing a scoped field */
  unobserveFieldScoped(fieldName: string): boolean;
  /** Notify observers of field change */
  notifyChange(fieldName: string, value: any): boolean;
}

/**
 * Interface for node field change events.
 */
export interface IROSGNodeEvent<T> {
  /** Gets the new field value */
  getData(): T;
  /** Gets the name of the changed field */
  getField(): string;
  /** Gets the node reference */
  getRoSGNode(): ISGROSGNode;
  /** Gets the ID of the changed node */
  getNode(): string;
  /** Gets context field values at time of change */
  getInfo(): Record<string, any>;
}

/**
 * Enum for task control states.
 */
export enum TaskControl {
  Run = 'RUN',
  Stop = 'STOP',
}

export enum VideoDRMType {
  PlayReady = "playready",
  Widevine = "widevine",
  FairPlay = "fairplay",
  Auto = "auto"
}
