// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { FragmentShapeFocusRigViewStruct, FragmentShapeFocusRig } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentShapeFocusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { FragmentShapeFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/FragmentShapeFocusRig-generated-struct';
export { FragmentShapeFocusRigViewStruct, FragmentShapeFocusRig };

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGNPoster, ISGNRectangle, ISGNEffect } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { IViewFragment, ViewFragmentCallbackType, ViewFragmentCallbackHandler } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { FragmentView, FragmentViewView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/** Isolates the public provider status path used by CollectionView cells. */
@view('FragmentShapeFocusRig')
export class FragmentShapeFocusRigView extends BaseExampleScreenView<FragmentShapeFocusRigState> {
  @inject() private viewFragmentProvider!: IViewFragmentProvider;
  @state private report = 'Waiting for fragment';
  private fragment?: IViewFragment;
  private largeBadge = false;
  private reportTimer?: ReturnType<typeof setTimeout>;
  private badgeEffectsSupported = false;

  constructor() {
    super();
    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    if (rectangle.hasField('effect')) {
      this.badgeEffectsSupported = CreateObject<ISGNEffect>('roSGNode', 'Effect').supported;
    }
    const app = AppUtils.resolve<{ launchArgs?: Record<string, unknown> }>('app', false);
    if (app?.launchArgs?.fragmentBadgeImages === 'true') this.badgeEffectsSupported = false;
  }
  private content = { width: 48, height: 48, position: [32, 32] };

  static registerCallbacks(provider: IViewFragmentProvider): void {
    provider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(
      ViewFragmentCallbackType.OnMount, 'fragmentShapeFocusMount', (host, fragment) => {
        const owner = (host as FragmentViewView).viewOwner as FragmentShapeFocusRigView | undefined;
        owner?.showPreview(fragment);
      },
    );
  }

  private showPreview(fragment: IViewFragment): void {
    this.fragment = fragment;
    if (this.reportTimer !== undefined) return;
    this.reportTimer = setTimeout(() => {
      this.reportTimer = undefined;
      this.updateReport();
    }, 0);
  }

  private toggleFocus(): void {
    if (!this.fragment) return;
    this.viewFragmentProvider.applyViewStatus(this.fragment,
      String(this.fragment.viewStatus) === ViewStatus.Focused ? ViewStatus.Normal : ViewStatus.Focused);
    this.updateReport();
  }

  private rebind(): void {
    this.largeBadge = !this.largeBadge;
    this.content = this.largeBadge
      ? { width: 72, height: 64, position: [120, 64] }
      : { width: 48, height: 48, position: [32, 32] };
    this.getSubView<FragmentViewView>('fragmentShapeFocusPreview')?.updateData(this.content);
    this.updateReport();
  }

  private updateReport(): void {
    if (!this.fragment) return;
    const node = this.fragment.viewsById.badge as ISGNPoster;
    if (typeof node.width !== 'number' || typeof node.height !== 'number') {
      this.report = 'FAIL | missing badge dimensions';
      return;
    }
    const width = node.width;
    const height = node.height;
    const x = node.translation[0];
    const y = node.translation[1];
    const expected = this.content;
    const shadow = this.fragment.viewsById.badgeShadow as ISGNPoster;
    const focused = String(this.fragment.viewStatus) === ViewStatus.Focused;
    const shadowMatches = shadow.visible === focused && shadow.width === width + 16 && shadow.height === height + 16
      && shadow.translation[0] === x - 8 && shadow.translation[1] === y - 4;
    const passes = shadowMatches && width === expected.width && height === expected.height
      && x === expected.position[0] && y === expected.position[1];
    this.report = `${passes ? 'PASS' : 'FAIL'} | ${this.fragment.viewStatus} | ${width} x ${height} @ ${x},${y}`;
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ width: 1920, height: 1080, color: '#CCD6E0FF' }),
      Label({ text: 'Fragment badge: focus and geometry', width: 1600, height: 64, color: '#10243AFF', fontKey: 'LargeBold,44' }).translation([120, 100]),
      Label({ text: 'Toggle status without rebinding. The badge must stay behind its number.', width: 1600, height: 50, color: '#32465AFF', fontKey: 'Medium,26' }).translation([120, 190]),
      Label({ id: 'fragmentBadgeRenderingMode', text: this.badgeEffectsSupported ? 'Badge rendering: Effect + generated shadow' : 'Badge rendering: generated-image fallback', width: 1600, height: 40, color: '#32465AFF', fontKey: 'Medium,24' }).translation([120, 240]),
      Rectangle({ width: 700, height: 260, color: '#FFFFFF88' }).translation([120, 290]),
      FragmentView({ id: 'fragmentShapeFocusPreview', fragmentStyleKey: this.badgeEffectsSupported ? 'fragmentShapeFocus' : 'fragmentShapeFocusImage', itemContent: this.content }).translation([150, 310]),
      Label({ id: 'fragmentShapeFocusReport', text: this.report, width: 1500, height: 64, color: '#10243AFF', fontKey: 'MediumBold,32' }).translation([120, 590]),
      HGroup([
        Button({ id: 'fragmentShapeFocusToggle', text: 'Toggle focus', width: 340, height: 80 }).onClick(() => this.toggleFocus()).isInitialFocus(),
        Button({ id: 'fragmentShapeFocusRebind', text: 'Rebind size / position', width: 480, height: 80 }).onClick(() => this.rebind()),
      ]).translation([120, 710]).itemSpacing(40),
      Label({ text: 'Rebind alternates 48 x 48 @ 32,32 and 72 x 64 @ 120,64. Focus adds its own shadow outsets.', width: 1600, height: 70, wrap: true, color: '#32465AFF', fontKey: 'Medium,24' }).translation([120, 860]),
    ];
  }

  override onUnmount(): void {
    if (this.reportTimer !== undefined) clearTimeout(this.reportTimer);
    this.reportTimer = undefined;
    this.fragment = undefined;
    super.onUnmount();
  }

  override onWillReuse(): void {
    super.onWillReuse();
    this.largeBadge = false;
    this.content = { width: 48, height: 48, position: [32, 32] };
  }
}
