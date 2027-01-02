import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { getWebDesignHeightFromGlobalAa, getWebDesignWidthFromGlobalAa } from '../lib/web-design-resolution';
import { nativeSubtype } from './VirtualNodeUtils';
import { WebSGEntry } from './WebSGEntry';
import { WebSGPoster } from './WebSGPoster';
import { WebSGStandardDialog } from './WebSGStandardDialog';
import { metrics } from './fontMetrics';
import { wrapParagraph } from './textLayout';
import { paintLine } from './WebSGMeasuredLabel';
import './WebSGDialog.css';

type Kind = 'dialog' | 'pindialog' | 'keyboarddialog' | 'progressdialog';

// OS 16 reports a common width field, but uses different minimum surfaces
// for the two stock inputs. The height includes the transparent panel caps.
const surfaces = {
  dialog: { hd: 199 + 2 / 3, fhd: 297 },
  pindialog: { hd: 479 + 2 / 3, fhd: 718 },
  keyboarddialog: { hd: 483 + 2 / 3, fhd: 722 },
  progressdialog: { hd: 222 + 2 / 3, fhd: 332 },
};

export class WebSGDialog extends WebSGStandardDialog {
  @sgField title = '';
  @sgField message = '';
  @sgField optionsDialog = false;
  @sgField text = '';
  @sgField pin = '';
  @sgField backgroundUri = '';

  private readonly shade = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly heading = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly artwork = new WebSGPoster();
  private readonly hint?: HTMLElement;
  private entry?: WebSGEntry;
  private active = false;
  private retainedFocus = false;
  private closeHandler?: () => void;
  private readonly sceneWidth = getWebDesignWidthFromGlobalAa();
  private readonly sceneHeight = getWebDesignHeightFromGlobalAa();
  private readonly unit = this.sceneHeight / 720;
  // Roku's nine-patch caps are display pixels, even in an HD channel.
  private readonly pixels = this.unit === 1 ? 1.5 : 1;
  private readonly baseHeight: number;

  constructor(private readonly kind: Kind) {
    super();
    this.width = 700 * this.unit;
    this.baseHeight = this.unit === 1.5 ? surfaces[kind].fhd : surfaces[kind].hd * this.unit;
    this.focusable = !!this.inputKind;
    this.shade.className = 'hs-legacy-dialog';
    this.shade.setAttribute('role', 'dialog');
    this.shade.setAttribute('aria-modal', 'true');
    this.shade.style.setProperty('--unit', this.toCssPx(this.unit) + 'px');
    this.shade.dataset.kind = kind;
    this.shade.toggleAttribute('data-hd', this.pixels > 1);
    this.panel.className = 'hs-legacy-panel';
    this.heading.className = 'hs-legacy-title';
    this.body.className = 'hs-legacy-message';
    this.artwork.mount();
    const texture = document.createElement('div');
    // CSS snaps the panel to a scene pixel. Retain the display pixel
    // origin for the cap edges when projecting the bitmap into HD.
    const top = this.toCssPx((this.sceneHeight - this.panelHeight) / 2);
    const offset = Math.round(top * this.pixels) / this.pixels - Math.round(top);
    texture.className = 'hs-legacy-artwork';
    texture.style.transform = 'translateY(' + offset + 'px) scale(' + 1 / this.pixels + ')';
    texture.append(this.artwork.div!);
    this.panel.append(texture, this.heading, this.body);
    if (kind === 'progressdialog') {
      const ring = document.createElement('div');
      ring.setAttribute('role', 'progressbar');
      this.panel.append(ring);
    }
    if (kind === 'pindialog') {
      this.hint = document.createElement('div');
      this.hint.className = 'hs-legacy-hint';
      this.panel.append(this.hint);
    }
    this.shade.append(this.panel);
  }

  override get _subType() {
    return nativeSubtype(this.kind);
  }

  get inputKind() {
    if (this.kind === 'keyboarddialog') return 'keyboard';
    if (this.kind === 'pindialog') return 'pinpad';
    return undefined;
  }

  private get panelWidth() {
    if (this.kind === 'pindialog') return this.width - 30 * this.unit;
    if (this.kind === 'keyboarddialog') return Math.max(this.width, 1022 * this.unit);
    return this.width;
  }

  private get panelHeight() {
    // Preserve explicit line breaks and give wrapped messages room to grow.
    return this.baseHeight + Math.max(0, this.body.childElementCount - 1) * 24 * this.unit;
  }

  override localBoundingRect() {
    // Dialog coordinates include the distance from the Scene origin.
    return {
      x: 0,
      y: 0,
      width: (this.sceneWidth + this.panelWidth) / 2,
      height: (this.sceneHeight + this.panelHeight) / 2,
    };
  }

  private label(host: HTMLElement, text: string, size: number) {
    if (host.textContent === text && (host !== this.body || this.artwork.width === this.panelWidth * this.pixels)) return;
    if (!text) {
      host.replaceChildren();
      return;
    }
    const font = metrics({ size: this.toCssPx(size * this.unit) }, true, true);
    host.style.font = font.css;
    const width = host === this.body ? this.toCssPx(Math.max(1, this.panelWidth - 118 * this.unit)) : 0;
    const lines = text.split('\n').flatMap(line => wrapParagraph(line, width, font));
    host.replaceChildren(...lines.map(line => paintLine(line || ' ', font)));
  }

  override render() {
    super.render();
    if (this.entry) this.entry.setDialogValue(this.kind === 'pindialog' ? this.pin : this.text);
    if (!this.active) return;
    const { style } = this.shade;
    style.width = this.toCssPx(this.sceneWidth) + 'px';
    style.height = this.toCssPx(this.sceneHeight) + 'px';
    this.shade.setAttribute('aria-label', this.title);
    this.panel.style.width = this.toCssPx(this.panelWidth) + 'px';
    this.label(this.heading, this.title, 28);
    if (this.hint) this.label(this.hint, '(press * to hide/show highlight in keypad)', 18);
    this.label(this.body, this.message, 22);
    this.body.hidden = !this.message;
    this.panel.style.height = this.toCssPx(this.panelHeight) + 'px';
    const height = Math.floor(this.panelHeight * this.pixels);
    if (this.artwork.height !== height) this.artwork.height = height;
    const width = this.panelWidth * this.pixels;
    if (this.artwork.width !== width) this.artwork.width = width;
  }

  bindInput(entry: WebSGEntry) {
    this.entry = entry;
    const bottom = this.unit === 1.5 ? 804 : (536 + 5 / 6) * this.unit;
    entry.translation = [(this.sceneWidth - entry.width) / 2, bottom - entry.height];
    this.shade.append(entry.div!);
  }

  watchClose(handler: () => void) {
    this.closeHandler = handler;
    this.observeFieldScoped('close', handler);
  }

  show(stage?: HTMLElement, background = this.backgroundUri) {
    if (!this.entry && this.inputKind) {
      const field = this.kind === 'pindialog' ? 'pin' : 'text';
      this.bindInput(
        WebSGEntry.forDialog(this.inputKind, value => {
          if (this[field] !== value) this[field] = value;
        })
      );
    }
    this.active = true;
    this.retainedFocus = false;
    this.render();
    this.artwork.setResolvedUri(this.backgroundUri, background);
    this.panel.toggleAttribute('data-artwork', !!background);
    this.div!.append(this.shade);
    stage?.append(this.div!);
    this.entry?.setFocus(true);
  }

  override isInFocusChain() {
    return this.active || this.retainedFocus;
  }

  hide(transient = false) {
    if (!this.active) return;
    this.active = false;
    this.retainedFocus = transient;
    // Keep the caller's observers if the scene replaces or reuses this node.
    if (this.closeHandler) this.nodeFieldObserverManager.unobserveField('close', this.closeHandler);
    this.closeHandler = undefined;
    this.entry?.setFocus(false);
    this.artwork.setResolvedUri('', '');
    this.shade.remove();
    this.div?.remove();
    if (!transient) this.nodeFieldObserverManager.notifyChange('wasClosed', undefined);
  }

  handleKey(action: string, dismiss: () => void) {
    if (!this.active) return;
    if (action === 'back' || (action === 'options' && this.optionsDialog)) dismiss();
    else if (action === 'options' && this.kind === 'pindialog') this.entry?.toggleHighlight();
    else this.entry?.handleKey(action);
  }
}
