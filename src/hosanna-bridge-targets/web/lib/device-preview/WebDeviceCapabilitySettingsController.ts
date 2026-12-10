// hs:exclude-from-platform roku

export const HOSANNA_DEVICE_CAPABILITY_BUTTON_ID = 'hosanna-device-capability-settings';
export const HOSANNA_DEVICE_CAPABILITY_DIALOG_ID = 'hosanna-device-capability-dialog';
export const HOSANNA_DEVICE_CAPABILITY_SEARCH_ID = 'hosanna-device-capability-search';
export const HOSANNA_DEVICE_CAPABILITY_SUMMARY_ID = 'hosanna-device-capability-summary';

interface WebDeviceCapabilitySettingBase {
  id: string;
  label: string;
  description?: string;
  keywords?: readonly string[];
  disabled?: boolean;
}

export interface WebDeviceCapabilityToggleSetting extends WebDeviceCapabilitySettingBase {
  control: 'toggle';
  value: boolean;
}

export interface WebDeviceCapabilitySelectOption {
  value: string;
  label: string;
  keywords?: readonly string[];
}

export interface WebDeviceCapabilitySelectSetting extends WebDeviceCapabilitySettingBase {
  control: 'select';
  value: string;
  options: readonly WebDeviceCapabilitySelectOption[];
}

export interface WebDeviceCapabilityNumberSetting extends WebDeviceCapabilitySettingBase {
  control: 'number';
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export interface WebDeviceCapabilityActionSetting extends WebDeviceCapabilitySettingBase {
  control: 'action';
  actionLabel?: string;
}

export type WebDeviceCapabilitySetting =
  | WebDeviceCapabilityToggleSetting
  | WebDeviceCapabilitySelectSetting
  | WebDeviceCapabilityNumberSetting
  | WebDeviceCapabilityActionSetting;

export interface WebDeviceCapabilitySettingsSection {
  id: string;
  label: string;
  description?: string;
  keywords?: readonly string[];
  settings: readonly WebDeviceCapabilitySetting[];
}

/** Section and setting array order is the presentation order. */
export interface WebDeviceCapabilitySettingsModel {
  deviceLabel: string;
  profileLabel: string;
  summary?: string;
  sections: readonly WebDeviceCapabilitySettingsSection[];
}

export type WebDeviceCapabilitySettingValue = boolean | string | number;

export interface WebDeviceCapabilitySettingsActions {
  getModel(): WebDeviceCapabilitySettingsModel;
  setValue(settingId: string, value: WebDeviceCapabilitySettingValue): void;
  invokeAction(settingId: string): void;
  reset(): void;
}

/**
 * Owns the development-only device capability dialog. The state and bridge
 * remain injected so this host UI has no knowledge of Hosanna service wiring.
 */
export class WebDeviceCapabilitySettingsController {
  private readonly button: HTMLButtonElement;
  private readonly dialog: HTMLDialogElement;
  private readonly searchInput: HTMLInputElement;
  private readonly results: HTMLDivElement;
  private readonly closeButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly summary: HTMLDivElement;
  private readonly styles: HTMLStyleElement;
  private restoreFocusOnClose = true;
  private disposed = false;

  constructor(
    private readonly hostRoot: HTMLElement,
    toolbar: HTMLElement,
    private readonly actions: WebDeviceCapabilitySettingsActions,
  ) {
    this.styles = createCapabilityStyles();
    this.hostRoot.appendChild(this.styles);

    this.button = createButton(HOSANNA_DEVICE_CAPABILITY_BUTTON_ID, 'Configure device capabilities');
    this.button.className = 'hosanna-device-capability-button';
    this.button.textContent = '⚙ Capabilities';
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.addEventListener('click', () => this.openDialog());
    toolbar.appendChild(this.button);

    this.dialog = document.createElement('dialog');
    this.dialog.id = HOSANNA_DEVICE_CAPABILITY_DIALOG_ID;
    this.dialog.className = 'hosanna-device-preview-dialog hosanna-device-capability-dialog';
    this.dialog.setAttribute('aria-labelledby', 'hosanna-device-capability-dialog-title');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) {
        this.closeDialog();
      }
    });
    this.dialog.addEventListener('close', () => {
      this.button.setAttribute('aria-expanded', 'false');
      if (this.restoreFocusOnClose && this.button.isConnected) {
        this.button.focus();
      }
    });
    this.dialog.addEventListener('keydown', (event) => this.handleDialogKeydown(event));
    this.dialog.addEventListener('keyup', stopHostInputPropagation);
    this.hostRoot.appendChild(this.dialog);

    const header = document.createElement('div');
    header.className = 'hosanna-device-preview-dialog-header';
    const title = document.createElement('h2');
    title.id = 'hosanna-device-capability-dialog-title';
    title.textContent = 'Device capabilities';
    header.appendChild(title);
    const headerActions = document.createElement('div');
    headerActions.className = 'hosanna-device-capability-header-actions';
    this.resetButton = createButton('hosanna-device-capability-reset', 'Reset device capabilities');
    this.resetButton.textContent = 'Reset';
    this.resetButton.addEventListener('click', () => {
      this.actions.reset();
      this.refresh();
    });
    headerActions.appendChild(this.resetButton);
    this.closeButton = createButton('hosanna-device-capability-close', 'Close capability settings');
    this.closeButton.textContent = '×';
    this.closeButton.addEventListener('click', () => this.closeDialog());
    headerActions.appendChild(this.closeButton);
    header.appendChild(headerActions);
    this.dialog.appendChild(header);

    this.summary = document.createElement('div');
    this.summary.id = HOSANNA_DEVICE_CAPABILITY_SUMMARY_ID;
    this.summary.className = 'hosanna-device-capability-summary';
    this.summary.setAttribute('aria-label', 'Current emulated device');
    this.dialog.appendChild(this.summary);

    this.searchInput = document.createElement('input');
    this.searchInput.id = HOSANNA_DEVICE_CAPABILITY_SEARCH_ID;
    this.searchInput.type = 'search';
    this.searchInput.className = 'hosanna-device-preview-search';
    this.searchInput.placeholder = 'Filter by capability, group, or keyword';
    this.searchInput.setAttribute('aria-label', 'Filter device capabilities');
    this.searchInput.autocomplete = 'off';
    this.searchInput.addEventListener('input', () => this.renderResults());
    this.dialog.appendChild(this.searchInput);

    this.results = document.createElement('div');
    this.results.className = 'hosanna-device-preview-results hosanna-device-capability-results';
    this.results.setAttribute('aria-live', 'polite');
    this.dialog.appendChild(this.results);
    this.refresh();
  }

  refresh(): void {
    if (this.disposed) {
      return;
    }
    const model = this.actions.getModel();
    this.button.title = `Configure capabilities for ${model.deviceLabel} (${model.profileLabel})`;
    this.button.setAttribute(
      'aria-label',
      `Configure device capabilities for ${model.deviceLabel}, ${model.profileLabel}`,
    );
    this.renderSummary(model);
    if (this.dialog.open) {
      this.renderResults(model);
    }
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    if (this.dialog.open) {
      this.closeDialog(false);
    }
    this.dialog.remove();
    this.button.remove();
    this.styles.remove();
  }

  private openDialog(): void {
    if (this.disposed || this.dialog.open) {
      return;
    }
    this.restoreFocusOnClose = true;
    this.button.setAttribute('aria-expanded', 'true');
    this.searchInput.value = '';
    const model = this.actions.getModel();
    this.renderSummary(model);
    this.renderResults(model);
    if (typeof this.dialog.showModal === 'function') {
      this.dialog.showModal();
    } else {
      this.dialog.setAttribute('open', '');
    }
    this.searchInput.focus();
  }

  private closeDialog(restoreFocus = true): void {
    if (!this.dialog.open) {
      return;
    }
    this.restoreFocusOnClose = restoreFocus;
    if (typeof this.dialog.close === 'function') {
      this.dialog.close();
    } else {
      this.dialog.removeAttribute('open');
      this.button.setAttribute('aria-expanded', 'false');
      if (restoreFocus && this.button.isConnected) {
        this.button.focus();
      }
    }
  }

  private renderSummary(model: WebDeviceCapabilitySettingsModel): void {
    this.summary.replaceChildren();
    const labels = document.createElement('p');
    labels.className = 'hosanna-device-capability-summary-labels';
    const device = document.createElement('strong');
    device.textContent = model.deviceLabel;
    labels.append(device, document.createTextNode(` · ${model.profileLabel}`));
    this.summary.appendChild(labels);
    if (model.summary) {
      const details = document.createElement('p');
      details.className = 'hosanna-device-capability-summary-details';
      details.textContent = model.summary;
      this.summary.appendChild(details);
    }
  }

  private renderResults(model = this.actions.getModel()): void {
    const sections = filterWebDeviceCapabilitySections(this.searchInput.value, model.sections);
    this.results.replaceChildren();
    if (sections.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'hosanna-device-preview-empty';
      empty.textContent = 'No matching device capabilities.';
      this.results.appendChild(empty);
      return;
    }

    for (const sectionModel of sections) {
      const section = document.createElement('section');
      section.className = 'hosanna-device-preview-group hosanna-device-capability-section';
      section.dataset.capabilitySection = sectionModel.id;
      const heading = document.createElement('h3');
      heading.textContent = sectionModel.label;
      section.appendChild(heading);
      if (sectionModel.description) {
        const description = document.createElement('p');
        description.className = 'hosanna-device-capability-section-description';
        description.textContent = sectionModel.description;
        section.appendChild(description);
      }
      const list = document.createElement('div');
      list.className = 'hosanna-device-capability-list';
      for (const setting of sectionModel.settings) {
        list.appendChild(this.createSettingRow(setting));
      }
      section.appendChild(list);
      this.results.appendChild(section);
    }
  }

  private createSettingRow(setting: WebDeviceCapabilitySetting): HTMLDivElement {
    const row = document.createElement('div');
    row.className = 'hosanna-device-capability-setting';
    row.dataset.capabilitySetting = setting.id;
    row.dataset.control = setting.control;
    const copy = document.createElement('div');
    copy.className = 'hosanna-device-capability-setting-copy';
    const label = document.createElement('label');
    const controlId = `hosanna-device-capability-control-${toDomId(setting.id)}`;
    label.className = 'hosanna-device-capability-setting-label';
    label.htmlFor = controlId;
    label.textContent = setting.label;
    copy.appendChild(label);
    if (setting.description) {
      const description = document.createElement('span');
      description.id = `${controlId}-description`;
      description.className = 'hosanna-device-capability-setting-description';
      description.textContent = setting.description;
      copy.appendChild(description);
    }
    row.appendChild(copy);

    const controlHost = document.createElement('div');
    controlHost.className = 'hosanna-device-capability-setting-control';
    const control = this.createSettingControl(setting, controlId);
    if (setting.description) {
      control.setAttribute('aria-describedby', `${controlId}-description`);
    }
    controlHost.appendChild(control);
    if (setting.control === 'number' && setting.unit) {
      const unit = document.createElement('span');
      unit.className = 'hosanna-device-capability-setting-unit';
      unit.textContent = setting.unit;
      controlHost.appendChild(unit);
    }
    row.appendChild(controlHost);
    return row;
  }

  private createSettingControl(
    setting: WebDeviceCapabilitySetting,
    controlId: string,
  ): HTMLInputElement | HTMLSelectElement | HTMLButtonElement {
    if (setting.control === 'toggle') {
      const input = document.createElement('input');
      input.id = controlId;
      input.type = 'checkbox';
      input.className = 'hosanna-device-capability-toggle';
      input.checked = setting.value;
      input.disabled = setting.disabled === true;
      input.addEventListener('change', () => {
        this.actions.setValue(setting.id, input.checked);
        this.refreshSetting(setting.id);
      });
      return input;
    }
    if (setting.control === 'select') {
      const select = document.createElement('select');
      select.id = controlId;
      select.disabled = setting.disabled === true;
      for (const optionModel of setting.options) {
        const option = document.createElement('option');
        option.value = optionModel.value;
        option.textContent = optionModel.label;
        select.appendChild(option);
      }
      select.value = setting.value;
      select.addEventListener('change', () => {
        this.actions.setValue(setting.id, select.value);
        this.refreshSetting(setting.id);
      });
      return select;
    }
    if (setting.control === 'number') {
      const input = document.createElement('input');
      input.id = controlId;
      input.type = 'number';
      input.value = String(setting.value);
      input.disabled = setting.disabled === true;
      if (setting.min !== undefined) input.min = String(setting.min);
      if (setting.max !== undefined) input.max = String(setting.max);
      if (setting.step !== undefined) input.step = String(setting.step);
      input.addEventListener('change', () => {
        const value = Number(input.value);
        if (Number.isFinite(value)) {
          this.actions.setValue(setting.id, value);
          this.refreshSetting(setting.id);
        }
      });
      return input;
    }
    const button = createButton(controlId, setting.actionLabel ?? setting.label);
    button.className = 'hosanna-device-capability-action';
    button.textContent = setting.actionLabel ?? 'Trigger';
    button.disabled = setting.disabled === true;
    button.addEventListener('click', () => {
      this.actions.invokeAction(setting.id);
      this.refreshSetting(setting.id);
    });
    return button;
  }

  private refreshSetting(settingId: string): void {
    this.refresh();
    const row = Array.from(this.results.querySelectorAll<HTMLElement>('[data-capability-setting]'))
      .find((candidate) => candidate.dataset.capabilitySetting === settingId);
    row?.querySelector<HTMLElement>('button, input, select')?.focus();
  }

  private handleDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeDialog();
      return;
    }
    const controls = Array.from(
      this.results.querySelectorAll<HTMLElement>(
        '[data-capability-setting] button:not([disabled]), [data-capability-setting] input:not([disabled]), [data-capability-setting] select:not([disabled])',
      ),
    );
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      event.target === this.searchInput && controls.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = direction === 1 ? 0 : controls.length - 1;
      controls[nextIndex].focus();
      return;
    }
    if (event.key === 'Enter' && event.target === this.searchInput && controls.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      const firstControl = controls[0];
      if (firstControl.matches('select, input[type="number"]')) {
        firstControl.focus();
      } else {
        firstControl.click();
      }
      return;
    }
    if (event.key === 'Tab') {
      this.trapDialogTab(event);
      return;
    }
    // Do not leak typing or navigation keys from host settings into the app.
    event.stopPropagation();
  }

  private trapDialogTab(event: KeyboardEvent): void {
    const focusable = Array.from(
      this.dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled])'),
    );
    if (focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
    event.stopPropagation();
  }
}

export function filterWebDeviceCapabilitySections(
  query: string,
  sections: readonly WebDeviceCapabilitySettingsSection[],
): WebDeviceCapabilitySettingsSection[] {
  const terms = normalizeSearch(query).split(' ').filter(Boolean);
  if (terms.length === 0) {
    return sections.map((section) => ({ ...section, settings: [...section.settings] }));
  }
  const filtered: WebDeviceCapabilitySettingsSection[] = [];
  for (const section of sections) {
    const settings = section.settings.filter((setting) => {
      const haystack = normalizeSearch([
        section.id,
        section.label,
        section.description,
        ...(section.keywords ?? []),
        setting.id,
        setting.label,
        setting.description,
        ...(setting.keywords ?? []),
        ...getControlSearchTerms(setting),
      ].filter(Boolean).join(' '));
      return terms.every((term) => haystack.includes(term));
    });
    if (settings.length > 0) {
      filtered.push({ ...section, settings });
    }
  }
  return filtered;
}

function getControlSearchTerms(setting: WebDeviceCapabilitySetting): string[] {
  if (setting.control === 'select') {
    return setting.options.flatMap((option) => [option.value, option.label, ...(option.keywords ?? [])]);
  }
  if (setting.control === 'toggle') {
    return [setting.value ? 'on enabled available' : 'off disabled unavailable'];
  }
  if (setting.control === 'number') {
    return [String(setting.value), setting.unit ?? ''];
  }
  return [setting.actionLabel ?? 'trigger action event'];
}

function createButton(id: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  return button;
}

function stopHostInputPropagation(event: Event): void {
  event.stopPropagation();
}

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
}

function toDomId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
}

function createCapabilityStyles(): HTMLStyleElement {
  const style = document.createElement('style');
  style.dataset.deviceCapabilityStyles = 'true';
  style.textContent = `
    #hosanna-device-preview-controls .hosanna-device-capability-dialog {
      width: min(720px, calc(100vw - 24px));
      max-width: 720px;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    #hosanna-device-preview-controls #hosanna-device-capability-close {
      min-width: 44px;
      padding: 0;
      font-size: 22px;
    }
    #hosanna-device-preview-controls #hosanna-device-capability-reset {
      color: #bfdbfe;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-summary {
      margin: 0 16px 12px;
      padding: 10px 12px;
      border: 1px solid #334155;
      border-radius: 9px;
      background: rgba(30,41,59,.72);
    }
    #hosanna-device-preview-controls .hosanna-device-capability-summary p {
      margin: 0;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-summary-details {
      margin-top: 3px !important;
      color: #94a3b8;
      font-size: 11px;
      font-weight: 500;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-results {
      max-height: min(560px, calc(100vh - 230px));
    }
    #hosanna-device-preview-controls .hosanna-device-capability-section-description {
      margin: 0 4px 7px;
      color: #94a3b8;
      font-size: 11px;
      font-weight: 500;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-list {
      display: grid;
      gap: 5px;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(128px, auto);
      align-items: center;
      gap: 14px;
      min-height: 54px;
      padding: 8px 10px;
      border: 1px solid #334155;
      border-radius: 8px;
      background: #1e293b;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-copy {
      display: flex;
      min-width: 0;
      flex-direction: column;
      gap: 2px;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-label {
      color: #f8fafc;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-description,
    #hosanna-device-preview-controls .hosanna-device-capability-setting-unit {
      color: #94a3b8;
      font-size: 11px;
      font-weight: 500;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-control {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-control input[type="number"],
    #hosanna-device-preview-controls .hosanna-device-capability-setting-control select {
      box-sizing: border-box;
      min-height: 38px;
      max-width: 190px;
      border: 1px solid #475569;
      border-radius: 7px;
      padding: 6px 8px;
      outline: none;
      background: #0f172a;
      color: #f8fafc;
      font: inherit;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-control input[type="number"] {
      width: 92px;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-setting-control input:focus-visible,
    #hosanna-device-preview-controls .hosanna-device-capability-setting-control select:focus-visible {
      border-color: #60a5fa;
      box-shadow: 0 0 0 2px rgba(96,165,250,.24);
    }
    #hosanna-device-preview-controls .hosanna-device-capability-toggle {
      width: 22px;
      height: 22px;
      accent-color: #3b82f6;
      cursor: pointer;
    }
    #hosanna-device-preview-controls .hosanna-device-capability-action {
      min-width: 104px;
      border: 1px solid #475569;
      background: #0f172a;
    }
    @media (max-width: 540px) {
      #hosanna-device-preview-controls .hosanna-device-capability-setting {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 8px;
      }
      #hosanna-device-preview-controls .hosanna-device-capability-setting-control select {
        max-width: 132px;
      }
    }
  `;
  return style;
}
