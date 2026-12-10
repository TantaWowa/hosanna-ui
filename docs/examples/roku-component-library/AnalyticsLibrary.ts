import {
  field,
  node,
  nodeFunction,
  sgContextNode,
  sgTop,
  taskNode,
} from '@hs-src/hosanna-bridge-lib/decorators';
import { createPortPromise, HsPromise } from '@hs-src/hosanna-bridge-lib/Promises';
import { ISGROMessagePort, ISGROUrlTransfer } from '@hs-src/hosanna-bridge-targets/common/sg-api';

@node('VendorAnalytics', 'Group')
export class VendorAnalytics {
  @sgTop top: unknown;
  @sgContextNode context: unknown;

  @field('string') writeKey = '';
  @field('assocarray') lastEvent = {};

  start() {
    console.info('VendorAnalytics ready');
  }

  @nodeFunction()
  track(name: string, properties: Record<string, unknown> = {}) {
    this.lastEvent = { name, properties, writeKey: this.writeKey };
  }
}

@taskNode('VendorAnalyticsTask')
export class VendorAnalyticsTask {
  @field('assocarray') args = {};
  @field('assocarray') output = {};

  start(args: { url: string; payload: Record<string, unknown> }) {
    return this.send(args.url, args.payload);
  }

  private send(url: string, payload: Record<string, unknown>): HsPromise<unknown> {
    const port = CreateObject<ISGROMessagePort>('roMessagePort');
    const transfer = CreateObject<ISGROUrlTransfer>('roUrlTransfer');
    transfer.SetMessagePort(port);
    transfer.SetUrl(url);
    transfer.AsyncPostFromString(JSON.stringify(payload));
    return createPortPromise(port, 30000);
  }
}
