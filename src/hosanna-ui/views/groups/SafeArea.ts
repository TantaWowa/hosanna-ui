// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { SafeAreaViewStruct, SafeArea } from '@hs-generated/hosanna-ui/views/groups/SafeArea-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { SafeAreaState } from '@hs-generated/hosanna-ui/views/groups/SafeArea-generated-struct';
export { SafeAreaViewStruct, SafeArea };

import type { IHosannaDevice, IHosannaInsets } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { aggregateView, state } from '../../lib/decorators';
import {
  HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
  type HosannaDeviceMetricsChangeEvent,
} from '../../lib/device-metrics-api';
import type { INotification } from '../../lib/notification-api';
import { onNotification } from '../../lib/notification-api';
import { BaseView } from '../lib/BaseView';
import { getLayoutChildren } from '../lib/utils';

export enum SafeAreaEdge {
  Top = 'top',
  Right = 'right',
  Bottom = 'bottom',
  Left = 'left',
}

export enum SafeAreaInsetType {
  /** Protect controls from both drawing obstructions and system gestures. */
  Interaction = 'interaction',
  /** Protect visual content only from bars, cutouts, and rounded display edges. */
  Drawing = 'drawing',
}

export const ALL_SAFE_AREA_EDGES: SafeAreaEdge[] = [
  SafeAreaEdge.Top,
  SafeAreaEdge.Right,
  SafeAreaEdge.Bottom,
  SafeAreaEdge.Left,
];

/**
 * Insets children within the current native safe area while leaving its own
 * renderer at the full size supplied by the parent. Nested SafeArea views
 * consume only the remaining inset amount that ancestors have not already
 * protected on each edge.
 */
@aggregateView('SafeArea')
export class SafeAreaView extends BaseView<SafeAreaState> {
  @inject('hosannaDevice', { eager: true }) private safeAreaDevice!: IHosannaDevice;

  @state edges: SafeAreaEdge[] = [...ALL_SAFE_AREA_EDGES];
  @state insetType = SafeAreaInsetType.Interaction;

  compositeView = true;

  protected override createRenderer(): ISGNGroup {
    return this.reserveRenderer('Group') as ISGNGroup;
  }

  override measure(): void {
    this.calculatedWidth = this.width;
    this.calculatedHeight = this.height;
    if (this.calculatedWidth === 0 || this.calculatedHeight === 0) {
      for (const child of getLayoutChildren(this.children)) {
        const translation = child.translation ?? [0, 0];
        this.calculatedWidth = Math.max(
          this.calculatedWidth,
          child.calculatedWidth + translation[0]
        );
        this.calculatedHeight = Math.max(
          this.calculatedHeight,
          child.calculatedHeight + translation[1]
        );
      }
    }
  }

  override layoutChildren(): void {
    if (!this.includeInLayout) return;
    const insets = this.getEffectiveInsets();
    const availableWidth = Math.max(0, this.calculatedWidth - insets.left - insets.right);
    const availableHeight = Math.max(0, this.calculatedHeight - insets.top - insets.bottom);

    if (this.renderer) {
      this.renderer.clippingRect = [
        insets.left,
        insets.top,
        availableWidth,
        availableHeight,
      ];
    }

    for (const child of getLayoutChildren(this.children)) {
      const translation = child.translation ?? [0, 0];
      child.layoutAt(
        insets.left + translation[0],
        insets.top + translation[1],
        availableWidth,
        availableHeight
      );
    }
  }

  @onNotification(HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION)
  protected onSafeAreaMetricsDidChange(
    _notification: INotification<HosannaDeviceMetricsChangeEvent>
  ): void {
    this.viewManager.invalidateViewLayout(this);
  }

  getEffectiveInsets(): IHosannaInsets {
    const requested = this.getRequestedInsets();
    const consumed = this.getConsumedAncestorInsets();
    const remaining = (edge: SafeAreaEdge, amount: number): number =>
      this.edges.includes(edge) ? Math.max(0, amount - consumed[edge]) : 0;
    return {
      top: remaining(SafeAreaEdge.Top, requested.top),
      right: remaining(SafeAreaEdge.Right, requested.right),
      bottom: remaining(SafeAreaEdge.Bottom, requested.bottom),
      left: remaining(SafeAreaEdge.Left, requested.left),
    };
  }

  private getRequestedInsets(): IHosannaInsets {
    const screenInfo = this.safeAreaDevice?.screenInfo;
    const source = this.insetType === SafeAreaInsetType.Drawing
      ? screenInfo?.safeAreaInsets
      : screenInfo?.interactionInsets ?? screenInfo?.safeAreaInsets;
    return {
      top: source?.top ?? 0,
      right: source?.right ?? 0,
      bottom: source?.bottom ?? 0,
      left: source?.left ?? 0,
    };
  }

  private getConsumedAncestorInsets(): IHosannaInsets {
    const result: IHosannaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    let ancestor = this.parent;
    while (ancestor) {
      if (ancestor instanceof SafeAreaView) {
        const requested = ancestor.getRequestedInsets();
        if (ancestor.edges.includes(SafeAreaEdge.Top)) {
          result.top = Math.max(result.top, requested.top);
        }
        if (ancestor.edges.includes(SafeAreaEdge.Right)) {
          result.right = Math.max(result.right, requested.right);
        }
        if (ancestor.edges.includes(SafeAreaEdge.Bottom)) {
          result.bottom = Math.max(result.bottom, requested.bottom);
        }
        if (ancestor.edges.includes(SafeAreaEdge.Left)) {
          result.left = Math.max(result.left, requested.left);
        }
      }
      ancestor = ancestor.parent;
    }
    return result;
  }
}
