import { node } from '@hs-src/hosanna-bridge-lib/decorators';
import { HsSGNode } from '@hs-src/hosanna-bridge-lib/node-library';
import { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * Public SceneGraph surface of the VendorAnalytics node.
 * Property signatures become XML <field> entries; method signatures become
 * XML <function> entries.
 */
export interface IVendorAnalytics extends ISGNNode {
  writeKey: string;
  enabled: boolean;
  lastEvent: Record<string, unknown>;
  track(name: string, properties?: Record<string, unknown>): void;
  flush(): number;
}

/**
 * Sample node-library entry point: a headless vendor SDK node.
 * Roku consumers: analytics = CreateObject("roSGNode", "VendorAnalytics")
 */
@node('VendorAnalytics', 'Group')
export class VendorAnalytics extends HsSGNode<IVendorAnalytics> {
  private queued: Record<string, unknown>[] = [];

  start() {
    // stable lifecycle hook — called once the wrapper has assigned top
  }

  track(name: string, properties: Record<string, unknown> = {}) {
    if (this.top.enabled === false) {
      return;
    }
    const event = { name, properties, writeKey: this.top.writeKey };
    this.queued.push(event);
    this.top.lastEvent = event;
  }

  flush(): number {
    const count = this.queued.length;
    this.queued = [];
    return count;
  }
}
