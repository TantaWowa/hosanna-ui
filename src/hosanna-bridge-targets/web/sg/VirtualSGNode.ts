/* eslint-disable @typescript-eslint/no-unsafe-function-type */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { I2DRectangle, ISGROMessagePort } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNNode } from '../../common/sg-api';
import { copyOnReadForSGField } from '@hs-src/hosanna-bridge-lib/sg-field-copy';
import {
  FieldObserver,
  IObservableWebSGNode,
  VirtualNodeFieldObserverManager,
} from './VirtualNodeFieldObserverManager';
import { SGAssociativeField, type FieldTransfer } from './SGAssociativeField';
import { optionalNode, SGNodeUpdate } from './SGNodeUpdate';
import { isSGSubtype, nativeParent, nativeSubtype } from './VirtualNodeUtils';

// Only renderers that depend on consecutive draws need this notification.
export const paintNeighbors = Symbol('paintNeighbors');

function refreshNeighbors(children: ISGNNode[], index: number): void {
  const child = children[index];
  if (child instanceof VirtualSGNode) {
    child[paintNeighbors]?.(children[index - 1], children[index + 1]);
  }
}

// A screen's host owns the launch. Keep the history out of node fields and observers.
const launchBeacons = new WeakMap<object, Set<string>>();

let uniqueSGId = 0;

/**
 * Generates a unique ID for SG nodes.
 * @returns A unique string identifier.
 */
function getUniqueSGId() {
  return `_sg_${uniqueSGId++}`;
}

/**
 * `VirtualSGNode` is a web-based implementation of the `ISGNNode` interface.
 * It provides functionality for managing fields, children, observers, and rendering logic for SG nodes.
 */
export class VirtualSGNode implements IObservableWebSGNode, ISGNNode {
  [key: string]: any;

  /**
   * The HTML div element associated with the node (if applicable).
   */
  div: HTMLDivElement | undefined;

  /**
   * Internal object ID (not used on some platforms).
   */
  _oid = undefined;

  /**
   * Change handler for the node (not implemented).
   */
  change = undefined;

  /**
   * Indicates whether the node is focusable.
   */
  focusable = true;

  /**
   * The currently focused child node (if any).
   */
  focusedChild = undefined;
  private _id: string = '';
  /**
   * Internal ID used to identify nodes in debugger views.
   * DO NOT USE THIS ID FOR ANYTHING ELSE.
   */
  _hid: string;

  /**
   * The bound view associated with the node (if any).
   */
  boundView: any | undefined;

  /**
   * A record of field observers, keyed by field names.
   */
  observers: Record<string, FieldObserver[]> = {};

  /**
   * The child nodes of this node.
   */
  children: ISGNNode[] = [];

  /**
   * The parent node of this node.
   */
  protected parent = GetGlobalAA().scene;

  /**
   * Indicates whether the node is currently focused.
   */
  protected isFocused = false;

  /**
   * A record of custom fields associated with the node.
   */
  protected customFields: Record<string, any> = {};
  private associativeFields?: Map<string, SGAssociativeField>;

  /**
   * A set of observed fields for the node.
   */
  protected observedFields = new Set<string>();

  /**
   * The field observer manager for this node.
   */
  protected nodeFieldObserverManager = new VirtualNodeFieldObserverManager(this);

  /**
   * Flag to track if we're in a batch update operation.
   * When true, field setters should not trigger immediate renders.
   */
  protected _isUpdating = false;

  /**
   * Marks visual work before synchronous field observers are notified.
   *
   * The immediate renderer does not need to track pending work. A renderer
   * which defers commits can override this so measurement from an observer can
   * force the current fields into its visual backing store.
   */
  protected prepareRenderAfterFieldChange(_fieldName?: string): void {
  }

  /**
   * Applies visual work requested by an individual field setter.
   *
   * Platform implementations may override this hook to coalesce visual work.
   * Field storage and observer delivery have already completed synchronously
   * before this method is called.
   */
  protected renderAfterFieldChange(_fieldName?: string): void {
    this.render();
  }

  /**
   * Retrieves the subtype of the node.
   * @throws Error if the subtype is not specified.
   */
  protected get _subType(): string {
    throw new Error(`WebSGNode ${this.constructor.name} does not specify the subtype`);
  }

  /**
   * Creates a new instance of `VirtualSGNode`.
   */
  constructor() {
    this._hid = getUniqueSGId();
    this.id = '';
  }

  /**
   * Gets the ID of the node.
   */
  get id(): string {
    return this._id;
  }

  /**
   * Sets the ID of the node.
   * @param value - The new ID value.
   */
  set id(value: string) {
    if (value !== '') {
      this._id = value;
      if (this.div) this.div.id = value;
    }
  }

  /*******************************************************************
   * Fields
   *******************************************************************/

  /**
   * Adds or replaces a field with the specified key and value.
   * @param key - The field key.
   * @param value - The field value.
   */
  AddReplace(key: string, value: any): void {
    if (!this.customFields.hasOwnProperty(key)) {
      this.addField(key, typeof value, true);
    }
    this[key] = value;
  }

  /**
   * Appends fields from another instance.
   * @param aa - The instance containing fields to append.
   */
  Append(aa: any) {
    for (const [key, value] of Object.entries(aa.customFields)) {
      this.AddReplace(key, value);
    }
  }

  /**
   * Clears all fields from the node.
   */
  Clear() {
    for (const key of Object.keys(this.customFields)) {
      delete this[key as keyof this];
      delete this.customFields[key];
    }
  }

  /**
   * Counts the number of fields in the node.
   * @returns The number of fields.
   */
  Count(): number {
    return Object.keys(this.customFields).length;
  }

  /**
   * Deletes a field by its key.
   * @param key - The field key to delete.
   * @returns `true` if the field was deleted, otherwise `false`.
   */
  Delete(key: string): boolean {
    if (this.customFields.hasOwnProperty(key)) {
      delete this.customFields[key];
      delete this[key];
      return true;
    }
    return false;
  }

  /**
   * Checks if a field exists by its key.
   * @param key - The field key to check.
   * @returns `true` if the field exists, otherwise `false`.
   */
  DoesExist(key: string): boolean {
    return this.customFields.hasOwnProperty(key);
  }

  /**
   * Retrieves all field entries as key-value pairs.
   * @returns An array of key-value pairs.
   */
  Items() {
    return Object.entries(this.customFields);
  }

  /**
   * Retrieves all field keys.
   * @returns An array of field keys.
   */
  Keys() {
    return Object.keys(this.customFields);
  }

  /**
   * Looks up a field by its key.
   * @param key - The field key to look up.
   * @returns The field value, or `undefined` if the field does not exist.
   */
  Lookup(key: string) {
    return this.customFields[key];
  }

  /**
   * Looks up a field by its key, ignoring case.
   * @param key - The field key to look up.
   * @returns The field value, or `undefined` if the field does not exist.
   */
  LookupCI(key: string) {
    const foundKey = Object.keys(this.customFields).find(
      (k) => k.toLowerCase() === key.toLowerCase(),
    );
    return foundKey ? this.customFields[foundKey] : undefined;
  }

  /**
   * Sets the mode to case-sensitive for field keys.
   * @throws Error indicating that the method is not implemented.
   */
  SetModeCaseSensitive() {
    throw new Error('Method not implemented.');
  }

  /*******************************************************************
   * Bounding Rects
   *******************************************************************/

  /**
   * Retrieves the bounding rectangle relative to an ancestor node.
   * @param ancestor - The ancestor node.
   * @returns The bounding rectangle.
   */
  ancestorBoundingRect(ancestor: ISGNNode): I2DRectangle {
    return this.localBoundingRect();
  }

  ancestorSubBoundingRect(itemnumber: string, ancestor: ISGNNode): I2DRectangle {
    return this.localBoundingRect();
  }

  boundingRect(): I2DRectangle {
    //TODO implement this
    return this.localBoundingRect();
  }

  localBoundingRect(): I2DRectangle {
    //TODO implement this
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  localSubBoundingRect(itemnumber: string): I2DRectangle {
    //TODO implement this
    return this.localBoundingRect();
  }

  sceneBoundingRect(): I2DRectangle {
    //TODO implement this
    return this.localBoundingRect();
  }

  sceneSubBoundingRect(itemnumber: string): I2DRectangle {
    //TODO implement this
    return this.localBoundingRect();
  }

  subBoundingRect(itemnumber: string): I2DRectangle {
    //TODO implement this
    return this.localBoundingRect();
  }

  /*******************************************************************
   * Node Children Management
   *******************************************************************/

  /**
   * Appends a child node to this node.
   * @param child - The child node to append.
   * @returns `true` if the child was appended successfully, otherwise `false`.
   */
  appendChild(child: ISGNNode): boolean {
    if (child) {
      // @ts-expect-error - private access
      if (child.setParent) {
        // @ts-expect-error - private access
        child.setParent(null);
      }
      this.children.push(child);
      // @ts-ignore - platform/config-dependent: private access
      if (child['setParent']) {
        // @ts-expect-error - private access
        child.setParent(this);
      }
      return true;
    }
    return false;
  }
  appendChildren(child_nodes: any): boolean {
    for (const child of child_nodes) {
      this.children.push(child);
      child.setParent(this);
    }
    return true;
  }

  [paintNeighbors]?(before?: ISGNNode, after?: ISGNNode): void;

  setParent(parent: ISGNNode, index?: number) {
    if (this.parent && this.parent !== parent) {
      this.parent.removeChild(this);
    }
    this.parent = parent;
    if (parent instanceof VirtualSGNode) {
      const at = Math.min(index ?? parent.children.length - 1, parent.children.length - 1);
      refreshNeighbors(parent.children, at - 1);
      refreshNeighbors(parent.children, at);
      refreshNeighbors(parent.children, at + 1);
    } else {
      this[paintNeighbors]?.();
    }
  }

  createChild<T extends ISGNNode = ISGNNode>(nodeType: string): T {
    // Assuming there's a factory or some generic constructor logic
    const child = CreateObject<ISGNNode>('roSGNode', nodeType);
    this.children.push(child);
    // @ts-expect-error - private access
    child.setParent(this);
    return child as T;
  }

  createChildren<T extends ISGNNode = ISGNNode>(num_children: number, subtype: string): T[] {
    const newChildren: T[] = [];
    for (let i = 0; i < num_children; i++) {
      const child = CreateObject<ISGNNode>('roSGNode', subtype);
      this.children.push(child);
      // @ts-expect-error - private access
      child.setParent(this);
      newChildren.push(child as T);
    }
    return newChildren;
  }

  getAll() {
    throw new Error('Method not implemented.');
  }

  getAllMeta() {
    throw new Error('Method not implemented.');
  }

  getChild(index: number) {
    return this.children[index];
  }

  /**
   * Retrieves the number of child nodes.
   * @returns The number of child nodes.
   */
  getChildCount(): number {
    return this.children.length;
  }

  getChildren(num_children: number, index: number) {
    //-1 means all children
    if (num_children === -1) {
      return this.children.slice(index);
    }
    return this.children.slice(index, index + num_children);
  }

  getParent(): ISGNNode | undefined {
    return this.parent;
  }

  getRoots() {
    //What does this do?
    throw new Error('Method not implemented.');
  }

  getRootsMeta() {
    //What does this do?
    throw new Error('Method not implemented.');
  }

  getScene(): ISGNNode {
    return GetGlobalAA().scene;
  }

  insertChild(child: ISGNNode, index: number): boolean {
    // Remove from current parent first to avoid duplicates (matches Roku SG API behavior).
    // Without this, re-inserting into the same parent duplicates the child in the array
    // because setParent skips removeChild when this.parent === parent.
    // @ts-expect-error - private access
    if (child.setParent) {
      // @ts-expect-error - private access
      child.setParent(null);
    }
    this.children.splice(index, 0, child);
    // @ts-ignore - platform/config-dependent: private access
    if (child['setParent']) {
      // @ts-expect-error - private access
      child.setParent(this, index);
    }
    return true;
  }

  insertChildren(child_nodes: any, index: number): boolean {
    for (let i = 0; i < child_nodes.length; i++) {
      this.insertChild(child_nodes[i], index + i);
    }
    return true;
  }

  removeChild(child: ISGNNode): boolean {
    const index = this.children.indexOf(child);
    if (index !== -1) {
      // Remove from logical children first
      this.children.splice(index, 1);
      // Web: detach DOM element if present
      if ((child as any).div) {
        (child as any).div.parentElement?.removeChild((child as any).div);
      }
      // Clear the child's parent when detaching its emulated node.
      if (typeof (child as any).setParent === 'function') {
        // Passing undefined signals explicit detach; since we've already removed from our children,
        // parent.removeChild invoked inside setParent will no-op.
        (child as any).setParent(undefined);
      }
      refreshNeighbors(this.children, index - 1);
      refreshNeighbors(this.children, index);
      return true;
    }
    return false;
  }

  removeChildIndex(index: number): boolean {
    const child = this.children[index];
    if (child) {
      this.removeChild(child);
    }
    return true;
  }

  removeChildren(child_nodes: ISGNNode[]): boolean {
    for (let i = 0; i < child_nodes.length; i++) {
      this.removeChild(child_nodes[i]);
    }
    return true;
  }

  removeChildrenIndex(num_children: number, index: number): boolean {
    const childrenToRemove = this.children.slice(index, index + num_children);
    return this.removeChildren(childrenToRemove);
  }

  reparent(newParent: ISGNNode, adjustTransform: boolean): boolean {
    if (newParent) {
      this.parent = newParent;
      return true;
    }
    return false;
  }

  replaceChild(newChild: ISGNNode, index: number): boolean {
    this.children[index] = newChild;
    return true;
  }

  replaceChildren(child_nodes: any, index: number): boolean {
    for (let i = 0; i < child_nodes.length; i++) {
      this.children[index + i] = child_nodes[i];
    }
    return true;
  }

  update(fields: any, addFields: boolean = false) {
    this.applyUpdate(fields, addFields);
  }

  // Pass the operation only to our internal path. Custom JS registrations
  // keep their public two-argument update method.
  private static populateChild(child: ISGNNode, fields: object, operation: SGNodeUpdate<ISGNNode>) {
    if (child instanceof VirtualSGNode && child.update === VirtualSGNode.prototype.update) {
      child.applyUpdate(fields, operation.addFields, operation);
    } else child.update(fields, operation.addFields);
  }

  private applyUpdate(fields: any, addFields: boolean, operation?: SGNodeUpdate<ISGNNode>) {
    // Start batch update - disable renders during field updates
    const wasUpdating = this._isUpdating;
    this._isUpdating = true;

    try {
      for (const key in fields) {
        const name = key.toLowerCase();
        if (name === 'children') {
          if (!Array.isArray(fields[key])) continue;
          operation ??= new SGNodeUpdate<ISGNNode>(
            addFields,
            type => CreateObject('roSGNode', type, optionalNode),
            VirtualSGNode.populateChild
          );
          for (const item of fields[key]) {
            const child = item instanceof VirtualSGNode ? item : operation.node(item, this._subType);
            if (!child || child === this) continue;
            let owner = this.getParent();
            while (owner instanceof VirtualSGNode && owner !== child) owner = owner.getParent();
            if (owner !== child) this.appendChild(child);
          }
        } else if (name !== 'subtype') {
          const descriptor = this.getPropertyDescriptor(key);
          if (descriptor) {
            this[key] = fields[key];
          } else if (this.customFields.hasOwnProperty(key)) {
            this.customFields[key] = fields[key];
          } else if (addFields) {
            this.addField(key, fields[key], false);
          }
        }
      }
    } finally {
      // Restore a containing update transaction. Only its outermost boundary
      // owns the consolidated render.
      this._isUpdating = wasUpdating;
      if (!wasUpdating && this.render && (this.div || (this as any).nativeView)) {
        this.render();
      }
    }
  }

  private getPropertyDescriptor(key: string) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let obj = this;
    while (obj != null) {
      const descriptor = Object.getOwnPropertyDescriptor(obj, key);
      if (descriptor) {
        return descriptor;
      }
      obj = Object.getPrototypeOf(obj);
    }
    return null;
  }

  clone(isDeepCopy: boolean) {
    const clone = Object.create(this.constructor.prototype) as this;

    clone.update(this, true);
  }

  findNode(name: string): ISGNNode | undefined {
    let foundNode = this.children.find((child) => child.id === name);
    if (!foundNode) {
      for (const child of this.children) {
        foundNode = child.findNode(name);
        if (foundNode) break;
      }
    }
    return foundNode;
  }

  isSameNode(node: any): boolean {
    //check if this node is the same as the given node
    return this === node;
  }

  isSubtype(nodeType: string): boolean {
    return isSGSubtype(this._subType, nodeType);
  }

  parentSubtype(nodeType: string): string {
    return nativeParent(nodeType);
  }

  subtype(): string {
    return nativeSubtype(this._subType);
  }

  // hs:ignore-next-line
  addField(fieldName: string, type: string, alwaysNotify: boolean): boolean {
    // Only add the field if it hasn't been added before
    if (!this.customFields.hasOwnProperty(fieldName)) {
      let transfer: SGAssociativeField | undefined;
      const write = (value: any, mode?: FieldTransfer) => {
        // JS can supply a sealed record or host object. A move must not
        // partially empty it or clear a value the copier kept by identity.
        if (mode === 'move' && Object.keys(value).some(key => !Object.getOwnPropertyDescriptor(value, key)?.configurable))
          return false;
        const oldValue = this.customFields[fieldName];
        // Roku notifies every container assignment, including equal contents.
        const stored = mode === 'reference' ? value : copyOnReadForSGField(value);
        if (mode === 'move' && stored === value) return false;
        this.customFields[fieldName] = stored;
        transfer?.commit(value, mode);
        if (alwaysNotify || oldValue !== value || (value && typeof value === 'object' && transfer)) {
          this.nodeFieldObserverManager.notifyChange(fieldName, this.customFields[fieldName]);
        }
        return true;
      };
      if (typeof type === 'string' && type.toLowerCase() === 'assocarray') {
        transfer = new SGAssociativeField(() => this.getField(fieldName), write);
        (this.associativeFields ??= new Map()).set(fieldName.toLowerCase(), transfer);
      }
      this.customFields[fieldName] = transfer ? undefined : type;
      Object.defineProperty(this, fieldName, {
        get: () => copyOnReadForSGField(this.customFields[fieldName]),
        set: write,
        enumerable: true,
        configurable: true,
      });
    }
    return true;
  }

  addFields(fields: any): boolean {
    for (const key in fields) {
      if (!this.customFields.hasOwnProperty(key)) {
        this.addField(key, fields[key], false);
      }
    }
    return true;
  }

  getField(fieldName: string) {
    return this[fieldName];
  }

  getFields() {
    return Object.keys(this.customFields);
  }

  getFieldType(fieldName: string): string {
    return this.customFields[fieldName] || '';
  }

  getFieldTypes() {
    return Object.values(this.customFields);
  }

  hasField(fieldName: string): boolean {
    return this.customFields.hasOwnProperty(fieldName);
  }

  MoveIntoField(fieldName: string, data: object): number {
    return this.associativeFields?.get(fieldName.toLowerCase())?.moveInto(data) ?? -1;
  }

  MoveFromField(fieldName: string): object | undefined {
    return this.associativeFields?.get(fieldName.toLowerCase())?.moveFrom();
  }

  SetRef(fieldName: string, data: object): boolean {
    return this.associativeFields?.get(fieldName.toLowerCase())?.setRef(data) ?? false;
  }

  CanGetRef(fieldName: string): boolean {
    return this.GetRef(fieldName) !== undefined;
  }

  GetRef(fieldName: string): object | undefined {
    return this.associativeFields?.get(fieldName.toLowerCase())?.reference;
  }

  queueFields(queueNode: boolean): boolean {
    throw new Error('Method not implemented.');
  }

  removeField(fieldName: string): boolean {
    if (this.customFields.hasOwnProperty(fieldName)) {
      this.associativeFields?.delete(fieldName.toLowerCase());
      delete this.customFields[fieldName];
      delete this[fieldName];
    }
    return true;
  }

  removeFields(fieldNames: any): boolean {
    for (const fieldName of fieldNames) {
      this.removeField(fieldName);
    }
    return true;
  }

  setField(fieldName: string, value: any): boolean {
    if (this.customFields.hasOwnProperty(fieldName) || fieldName in this) {
      this[fieldName] = value;
      return true;
    }
    return false;
  }

  setFields(fields: any): boolean {
    // Start batch update - disable renders during field updates
    const wasUpdating = this._isUpdating;
    this._isUpdating = true;

    try {
      for (const key in fields) {
        if (this.customFields.hasOwnProperty(key)) {
          this[key] = fields[key];
        }
      }
    } finally {
      // Restore a containing update transaction. Only its outermost boundary
      // owns the consolidated render.
      this._isUpdating = wasUpdating;
      if (!wasUpdating && this.render && (this.div || (this as any).nativeView)) {
        this.render();
      }
    }

    return true;
  }

  signalBeacon(beacon: string): number {
    let host = GetGlobalAA();
    while (host.__hs_parent_aa) host = host.__hs_parent_aa;
    let sent = launchBeacons.get(host);
    if (!sent) {
      sent = new Set<string>();
      launchBeacons.set(host, sent);
    }

    const name = beacon.toLowerCase();
    const launched = sent.has('applaunchcomplete');
    switch (name) {
      case 'applaunchcomplete':
        break;
      case 'appdialoginitiate':
        if (launched) return 4;
        break;
      case 'appdialogcomplete':
        // On OS 16.0.4 repeated completion is accepted until launch finishes.
        return !launched && sent.has('appdialoginitiate') ? 0 : 4;
      case 'epglaunchinitiate':
      case 'epglaunchcomplete':
        if (!launched) return 1;
        if (name === 'epglaunchcomplete' && !sent.has('epglaunchinitiate')) return 4;
        break;
      default:
        return 2;
    }
    if (sent.has(name)) return 3;
    sent.add(name);
    return 0;
  }

  threadinfo() {
    throw new Error('Method not implemented.');
  }

  hasFocus(): boolean {
    return this.isFocused;
    throw new Error('Method not implemented.');
  }

  isInFocusChain(): boolean {
    //"Checks whether the subject node or any of its descendants in the SceneGraph node tree have remote control focus.",
    //iterate over children recursively and check if any of them have focus

    let hasFocus = false;
    for (const child of this.children) {
      if (child.hasFocus()) {
        hasFocus = true;
      } else {
        hasFocus = child.isInFocusChain();
      }
    }
    return hasFocus;
  }

  setFocus(on: boolean): boolean {
    this.isFocused = on;
    return true;
  }

  getHttpAgent() {
    throw new Error('Method not implemented.');
  }

  setHttpAgent(HTTP_agent: any): boolean {
    throw new Error('Method not implemented.');
  }

  // IRenderable methods
  render(): void {
    throw new Error('This node cannot be rendered: ' + this.subtype());
  }

  mount(): void {
    throw new Error('This node cannot be mounted' + this);
  }

  unmount(): void {
    throw new Error('This node cannot be umounted' + this);
  }

  showDebugBounds(show: boolean): void {
  }

  // Helper function to recursively apply an outline to a component and its children
  applyOutline(node: VirtualSGNode, outlineStyle: string) {

  }

  /*******************************************************************
   * Observers
   *******************************************************************/

  /**
   * Adds an observer to a specific field.
   * @param fieldName - The name of the field to observe.
   * @param portOrString - The message port or function to associate with the observer.
   * @param infoFields - Optional fields to observe for additional information.
   * @returns `true` if the observer was added successfully, otherwise `false`.
   */
  observeField(
    fieldName: string,
    portOrString: Function | string | ISGROMessagePort,
    infoFields?: string[],
  ): boolean {
    return this.nodeFieldObserverManager.observeField(fieldName, portOrString, infoFields);
  }
  observeFieldScoped(fieldName: string, callback: Function | string, infoFields?: string[]): boolean;
  /** @deprecated Use observeFieldScopedEx for scoped message-port registration. */
  observeFieldScoped(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean;
  observeFieldScoped(
    fieldName: string,
    portOrString: string | Function | ISGROMessagePort,
    infoFields?: string[],
  ): boolean {
    return this.nodeFieldObserverManager.observeFieldScoped(fieldName, portOrString, infoFields);
  }

  observeFieldScopedEx(fieldName: string, port: ISGROMessagePort, infoFields?: string[]): boolean {
    return this.nodeFieldObserverManager.observeFieldScopedEx(fieldName, port, infoFields);
  }

  unobserveField(fieldName: string): boolean {
    return this.nodeFieldObserverManager.unobserveField(fieldName);
  }

  unobserveFieldScoped(fieldName: string): boolean {
    return this.nodeFieldObserverManager.unobserveFieldScoped(fieldName);
  }

  /** Functions */

  CallFunc(funcName: string, ...args: unknown[]): unknown {
    console.info('Calling function: ' + funcName + ' with args: ' + args.join(', '));
    console.warn(`This function is not implemented on this platform: ${funcName}/n If you want to implement it so you can emulate it on this platform, please override the CallFunc method in the subclass.`);

    return this[funcName](...args);
  }
}
