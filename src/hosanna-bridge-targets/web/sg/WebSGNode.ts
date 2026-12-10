



// import { AppUtils } from '../../../lib/AppUtils';
import { VirtualSGNode } from '../../web/sg/VirtualSGNode';
import { ISGNNode } from '../../common/sg-api';
import { IObservableWebSGNode, WebNodeFieldObserverManager } from './WebNodeFieldObserverManager';
//need an annotation for fields, which will add a getter/setter for them that will notify observers
export class WebSGNode extends VirtualSGNode implements IObservableWebSGNode {
  //copy across methods that have the dom
  //for rendering
  div: HTMLDivElement | undefined;

  protected override nodeFieldObserverManager = new WebNodeFieldObserverManager(this);

  protected override get _subType(): string {
    return 'Node';
  }

  render(): void {
  }

  mount(): void {
  }

  unmount(): void {
  }

  callFunc(funcName: string, ...args: unknown[]): unknown {
    return this.CallFunc(funcName, ...args);
  }

  override setParent(parent: ISGNNode, index?: number) {
    super.setParent(parent, index);

    if (this.div && this.parent) {
      this.div.parentElement?.removeChild(this.div);
    }

    if (!this.div && parent && typeof (this as { mount?: () => void }).mount === 'function') {
      (this as { mount: () => void }).mount();
    }

    if (this.div && parent && 'div' in parent && parent.div && 'appendChild' in parent.div) {
      const childrenDiv = parent.div?.querySelector(`#childrenDiv-${(parent as WebSGNode)._hid}`);
      if (childrenDiv) {
        if (index !== undefined && index >= 0 && index < childrenDiv.children.length) {
          childrenDiv.insertBefore(this.div, childrenDiv.children[index]);
        } else {
          childrenDiv.appendChild(this.div);
        }
      } else {
        if (index !== undefined && index >= 0 && index < parent.div.children.length) {
          parent.div.insertBefore(this.div, parent.div.children[index]);
        } else {
          parent.div.appendChild(this.div);
        }
      }
    } else if (this.div && !parent) {
      // If the parent is null, remove the div from the DOM
      this.div.parentElement?.removeChild(this.div);
    }
  }


  override showDebugBounds(show: boolean): void {
    if (!this.div) {
      return;
    }

    // Toggle bounding boxes on or off
    if (show) {
      // Apply outline to this component and all child components
      this.applyOutline(this, '2px solid rgba(255, 255, 255, 0.7)');
    } else {
      // Remove outline from this component and all child components
      this.applyOutline(this, 'none');
    }
  }


  // Helper function to recursively apply an outline to a component and its children
  applyOutline(node: WebSGNode, outlineStyle: string) {
    if (node.div) {
      node.div.style.outline = outlineStyle;
    }

    // Apply the same outline style recursively to all children
    for (const child of node.children) {
      if (child instanceof WebSGNode) {
        // Make sure it's the right type
        this.applyOutline(child, outlineStyle);
      }
    }
  }


}
