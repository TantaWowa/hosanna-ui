import { WebSGStandardDialog } from '../sg/WebSGStandardDialog';
import { WebSGEntry } from './entry';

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

  constructor(private readonly kind: string) {
    super();
  }

  bind(fields: DialogFields, entry?: WebSGEntry) {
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
    if (entry) {
      const grid = entry.div!;
      grid.style.position = 'relative';
      grid.style.margin = '18px auto 0';
      this.panel.append(grid);
    }
    if (this.kind === 'progressdialog') {
      const spinner = document.createElement('div');
      spinner.setAttribute('role', 'progressbar');
      this.panel.append(spinner);
    }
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

  show(stage: HTMLElement, background?: Uint8Array) {
    if (background) {
      this.uri = URL.createObjectURL(new Blob([background]));
      this.panel.style.backgroundImage = 'url(' + this.uri + ')';
    }
    stage.append(this.div!);
  }

  hide() {
    this.div!.remove();
    if (this.uri) URL.revokeObjectURL(this.uri);
    this.uri = undefined;
    this.panel.style.backgroundImage = '';
  }
}
