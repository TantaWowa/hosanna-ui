import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { IEvent } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNStandardDialog } from '../../common/sg-api';
import { effectColor } from './posterEffectStyles';
import { WebSGPaletteBinding, type WebSGRSGPalette } from './WebSGRSGPalette';
import type { WebSGSceneSurface } from './WebSGSceneSurface';
import { WebSGGroup } from './WebSGGroup';

export class WebSGStandardDialog extends WebSGGroup implements ISGNStandardDialog {
  @sgField buttonFocused: number = 0;
  @sgField buttonSelected: number = 0;
  @sgField close: boolean = false;
  @sgField height: number = 0;
  @sgField wasClosed: IEvent = { addHandler: () => {}, removeHandler: () => {} };
  @sgField width: number = 0;

  readonly paletteBinding = new WebSGPaletteBinding(palette => {
    this.customFields.palette = palette;
    this.refreshPalette();
    this.nodeFieldObserverManager.notifyChange('palette', palette);
  });

  constructor() {
    super();
    this.customFields.palette = undefined;
  }

  get palette(): WebSGRSGPalette | undefined {
    return this.paletteBinding.value;
  }

  set palette(value: WebSGRSGPalette | undefined) {
    this.paletteBinding.value = value;
  }

  // On the Ultra an open dialog repaints on local changes. A scene
  // change alone is picked up the next time the dialog resolves its colors.
  protected resolvePalette(scene?: WebSGSceneSurface): WebSGRSGPalette | undefined {
    return this.palette ?? scene?.palette;
  }

  protected refreshPalette(): void {}

  protected paintMessagePalette(
    panel: HTMLElement,
    text: (HTMLElement | null)[],
    scene?: WebSGSceneSurface,
  ) {
    const palette = this.resolvePalette(scene);
    const fill = palette?.color('DialogBackgroundColor');
    const foreground = palette?.color('DialogTextColor');
    panel.style.backgroundColor = fill === undefined ? '' : effectColor(fill);
    for (const item of text) {
      if (item) item.style.color = foreground === undefined ? '' : effectColor(foreground);
    }
  }

  override unmount(): void {
    this.paletteBinding.dispose();
    super.unmount();
  }
}
