import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { registerWebComponentLibrary } from '@hs-src/hosanna-bridge-targets/web/sg/WebComponentLibraryRegistry';
import { WebSGNode } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGNode';

/** Small vendor stand-in. Loader and namespace behavior remain framework-owned. */
class RigAnalyticsTracker extends WebSGNode {
  @sgField writeKey = '';
  @sgField eventCount = 0;
  @sgField lastEvent = '';

  override CallFunc(name: string, ...args: unknown[]): unknown {
    if (name !== 'track') return undefined;
    this.lastEvent = `${String(args[0])} (${this.writeKey})`;
    this.eventCount++;
    return this.eventCount;
  }
}

registerWebComponentLibrary('mock://rig-analytics', {
  nodes: { Tracker: RigAnalyticsTracker },
});
