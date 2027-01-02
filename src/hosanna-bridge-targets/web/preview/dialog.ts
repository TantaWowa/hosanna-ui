import { WebSGStandardDialog } from '../sg/WebSGStandardDialog';
import type { WebSGSceneSurface } from '../sg/WebSGSceneSurface';

interface DialogFields {
  title: string;
  message: string;
  optionsdialog: boolean;
}

export class WebPreviewDialog extends WebSGStandardDialog {
  private fields!: DialogFields;
  private readonly shade = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly title = document.createElement('div');
  private readonly message = document.createElement('div');
  private uri?: string;
  private scene?: WebSGSceneSurface;

  bind(fields: DialogFields) {
    this.fields = fields;
    this.width = 1280;
    this.height = 720;
    const shade = this.shade;
    shade.setAttribute('role', 'dialog');
    shade.setAttribute('aria-modal', 'true');
    shade.className = 'hs-dialog';
    this.panel.className = 'hs-dialog-panel';
    this.title.className = 'hs-dialog-title';
    this.message.className = 'hs-dialog-message';
    this.panel.append(this.title, this.message);
    shade.append(this.panel);
    this.div!.append(shade);
    Object.assign(fields, { title: '', message: '', optionsdialog: false });
  }

  refresh() {
    if (!this.fields) return;
    this.title.textContent = this.fields.title;
    this.message.textContent = this.fields.message;
    this.message.hidden = !this.fields.message;
    this.shade.setAttribute('aria-label', this.fields.title);
  }

  protected override refreshPalette(): void {
    this.paintMessagePalette(this.panel, [this.title, this.message], this.scene);
  }

  show(stage: HTMLElement, background?: Uint8Array, scene?: WebSGSceneSurface) {
    this.scene = scene;
    this.refreshPalette();
    if (background) {
      this.uri = URL.createObjectURL(new Blob([background]));
      this.panel.style.backgroundImage = 'url(' + this.uri + ')';
    }
    stage.append(this.div!);
  }

  hide() {
    this.scene = undefined;
    this.div!.remove();
    if (this.uri) URL.revokeObjectURL(this.uri);
    this.uri = undefined;
    this.panel.style.backgroundImage = '';
  }
}
