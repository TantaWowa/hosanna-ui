// hs:no-module
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { BaseApp } from '../lib/BaseApp';
import type { INodePool } from '../lib/NodePool';
import type { IViewFragmentProvider } from '../views/lib/ViewFragmentProvider';

// Called by SceneGraph only for system lifecycle events on Instant Resume apps.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function hs_suspendFragmentPosters(args: object): void {
  const provider = AppUtils.resolveOptional<IViewFragmentProvider>('viewFragmentProvider');
  provider?.suspendLoadingPosters?.();
  const pool = AppUtils.resolveOptional<INodePool>('nodePool');
  pool?.suspendLoadingPosters?.();
  AppUtils.resolveOptional<BaseApp>('app')?.onRokuSuspend(args);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function hs_resumeFragmentPosters(args: object): void {
  const provider = AppUtils.resolveOptional<IViewFragmentProvider>('viewFragmentProvider');
  provider?.resumeLoadingPosters?.();
  const pool = AppUtils.resolveOptional<INodePool>('nodePool');
  pool?.resumeLoadingPosters?.();
  AppUtils.resolveOptional<BaseApp>('app')?.onRokuResume(args);
}
