// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RokuGlassRenderingRigViewStruct, RokuGlassRenderingRig } from '@hs-generated/hosanna-ui-examples/rigs/views/RokuGlassRenderingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { RokuGlassRenderingRigState } from '@hs-generated/hosanna-ui-examples/rigs/views/RokuGlassRenderingRig-generated-struct';
export { RokuGlassRenderingRigViewStruct, RokuGlassRenderingRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { FragmentView } from '@hs-src/hosanna-ui/views/controls/FragmentView';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import {
  getRokuGlassRenderingMode,
  ROKU_GLASS_RENDERING_INITIAL_MODE,
  ROKU_GLASS_RENDERING_MODES,
  RokuGlassRenderingMode,
} from './RokuGlassRenderingModes';

@view('RokuGlassRenderingRig')
export class RokuGlassRenderingRigView extends BaseExampleScreenView<RokuGlassRenderingRigState> {
  @state activeMode: RokuGlassRenderingMode = ROKU_GLASS_RENDERING_INITIAL_MODE;

  protected override getViews(): ViewStruct<ViewState>[] {
    const active = getRokuGlassRenderingMode(this.activeMode);
    const isGeneratedReference = active.id === 'reference';
    const activeTitle = isGeneratedReference
      ? this.appConfig.get('rokuGlassRendering.reference.title') as string
      : active.title;
    const activeDescription = isGeneratedReference
      ? this.appConfig.get('rokuGlassRendering.reference.description') as string
      : active.description;

    return [
      FragmentView({
        id: 'rokuGlassDiagnosticBackground',
        fragmentStyleKey: 'rokuGlassRendering.background',
        width: 1920,
        height: 1080,
      }),
      Label({
        id: 'rokuGlassRigTitle',
        text: 'Roku Glass Rendering',
        width: 1728,
        height: 64,
        color: '#FFFFFFFF',
        fontKey: '~theme.fonts.heading-48',
      }).translation([96, 42]),
      Label({
        id: 'rokuGlassPlatformLabel',
        text: this.appConfig.get('rokuGlassRendering.reference.platformLabel') as string,
        width: 540,
        height: 34,
        color: '#F2C46DFF',
        fontKey: '~theme.fonts.text-bold-18',
        horizontalAlignment: 'right',
      }).translation([1284, 56]),
      Label({
        id: 'rokuGlassModeTitle',
        text: activeTitle,
        width: 1728,
        height: 42,
        color: '#46E4C3FF',
        fontKey: '~theme.fonts.text-bold-24',
      }).translation([96, 116]),
      Label({
        id: 'rokuGlassModeDescription',
        text: activeDescription,
        width: 1728,
        height: 38,
        color: '#D7E2F0FF',
        fontKey: '~theme.fonts.text-regular-20',
      }).translation([96, 158]),
      FragmentView({
        // FragmentView replaces a mounted fragment reliably across every
        // renderer when the declarative identity changes with the style.
        id: `rokuGlassActiveSurface-${active.id}`,
        fragmentStyleKey: active.fragmentStyleKey,
        width: 1140,
        height: 520,
      }).translation([390, 220]),
      FragmentView({
        id: 'rokuGlassComparableContent',
        fragmentStyleKey: 'rokuGlassRendering.content',
        width: 1140,
        height: 520,
      }).translation([390, 220]),
      HGroup(ROKU_GLASS_RENDERING_MODES.map((definition, index) =>
        Button({
          id: `rokuGlassMode-${definition.id}`,
          text: definition.buttonLabel,
          isSelected: definition.id === this.activeMode,
          width: 350,
          height: 72,
          styleKey: 'controls.Button.rokuGlassMode',
        })
          .isInitialFocus(index === 0)
          .onClick(() => this.selectMode(definition.id))
      ))
        .itemSpacing(28)
        .translation([407, 800]),
      Label({
        id: 'rokuGlassInstructions',
        text: 'LEFT / RIGHT chooses a technique · OK applies it · BACK returns to the sample list',
        width: 1728,
        height: 38,
        color: '#AAB8CAFF',
        fontKey: '~theme.fonts.text-regular-20',
      }).translation([96, 906]),
      Label({
        id: 'rokuGlassCoverageNotice',
        text: this.appConfig.get('rokuGlassRendering.reference.provenance') as string,
        width: 1728,
        height: 38,
        color: '#F2C46DFF',
        fontKey: '~theme.fonts.text-bold-20',
      }).translation([96, 952]),
    ];
  }

  private selectMode(mode: RokuGlassRenderingMode): void {
    this.activeMode = mode;
  }
}
