/* eslint-disable @typescript-eslint/no-explicit-any */
import { IROSGNodeEvent, ISGROSGNode } from '../../common/sg-api';
import { copyOnReadForSGField } from '@hs-src/hosanna-bridge-lib/sg-field-copy';

/**
 * `VirtualSGNodeEvent` is a class that represents an event triggered by a field change in an SG node.
 * It provides access to the event's data, field, node, and additional information.
 */
export class VirtualSGNodeEvent<T> implements IROSGNodeEvent<T> {
  private data: T;
  private roSGNode: ISGROSGNode;
  private node: string;
  private info: any;
  private field: string;

  /**
   * Creates a new instance of `VirtualSGNodeEvent`.
   * @param data - The data associated with the event.
   * @param field - The field that triggered the event.
   * @param roSGNode - The SG node associated with the event.
   * @param node - The identifier of the node.
   * @param info - Additional information about the event.
   */
  constructor(data: any, field: string, roSGNode: ISGROSGNode, node: string, info: any) {
    this.data = copyOnReadForSGField(data);
    this.roSGNode = roSGNode;
    this.field = field;
    this.node = node;
    this.info = info;
  }

  /**
   * Retrieves the data associated with the event.
   * @returns The event data.
   */
  getData(): T {
    return copyOnReadForSGField(this.data);
  }

  /**
   * Retrieves the field that triggered the event.
   * @returns The field name.
   */
  getField(): string {
    return this.field;
  }

  /**
   * Retrieves the SG node associated with the event.
   * @returns The SG node.
   */
  getRoSGNode(): ISGROSGNode {
    return this.roSGNode;
  }

  /**
   * Retrieves the identifier of the node associated with the event.
   * @returns The node identifier.
   */
  getNode(): string {
    return this.node;
  }

  /**
   * Retrieves additional information about the event.
   * @returns The additional information.
   */
  getInfo() {
    return this.info;
  }
}
