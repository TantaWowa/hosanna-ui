// hs:exclude-from-platform roku
import {
  getDevicePresetDefaultOrientation,
  type DevicePreset,
} from '@hs-src/hosanna-ui/lib/device-presets';
import { mountExecutionPicker } from './WebExecutionPicker';
import { getCurrentWebLaunchParams } from '../web-launch-state';
import {
  getPresetMetrics,
  getWebDevicePreset,
  type WebDeviceChromeMode,
  WEB_DEVICE_PRESET_LIST,
} from '../web-device-presets';
import {
  WebDeviceCapabilitySettingsController,
  type WebDeviceCapabilitySettingsActions,
} from './WebDeviceCapabilitySettingsController';

export const HOSANNA_DEVICE_PREVIEW_CONTROLS_ID = 'hosanna-device-preview-controls';
export const HOSANNA_DEVICE_PREVIEW_DIALOG_ID = 'hosanna-device-preview-dialog';
export const HOSANNA_DEVICE_CHROME_TOGGLE_SHORTCUT = 'Shift+C';

type PreviewGroup = 'tv';

interface PreviewMetadata {
  previewGroup?: PreviewGroup;
  previewSubgroup?: string;
  previewSearchTerms?: readonly string[];
  previewTier?: 'core' | 'extended';
}

type PreviewPreset = DevicePreset & PreviewMetadata;

export interface WebDevicePickerActions {
  navigateToDevice(deviceId: string): void;
  getChromeState(): WebDevicePickerChromeState;
  toggleChromeVisibility(): void;
  capabilitySettings?: WebDeviceCapabilitySettingsActions;
}

export interface WebDevicePickerChromeState {
  sourceMode: WebDeviceChromeMode;
  visible: boolean;
}

export interface WebDevicePickerPresentation {
  visible: boolean;
  layout?: {
    outerLeft: number;
    outerTop: number;
    outerWidth: number;
    outerHeight: number;
    apertureLeft: number;
    apertureTop: number;
    apertureWidth: number;
    apertureHeight: number;
  };
}

const GROUP_ORDER: readonly PreviewGroup[] = ['tv'];
const GROUP_LABELS: Record<PreviewGroup, string> = { tv: 'Roku' };

/**
 * Development-only native DOM controls. The toolbar is a host-level sibling
 * of both the SceneGraph stage and the inert chrome artwork; it never becomes
 * an input-active child of either one.
 */
export class WebDevicePickerController {
  private readonly root: HTMLDivElement;
  private readonly rail: HTMLDivElement;
  private readonly deviceButton: HTMLButtonElement;
  private readonly chromeButton: HTMLButtonElement;
  private readonly collapseButton: HTMLButtonElement;
  private readonly expandButton: HTMLButtonElement;
  private readonly dialog: HTMLDialogElement;
  private readonly searchInput: HTMLInputElement;
  private readonly results: HTMLDivElement;
  private readonly closeButton: HTMLButtonElement;
  private readonly removeExecutionPicker?: () => void;
  private readonly capabilitySettingsController?: WebDeviceCapabilitySettingsController;
  private chromePresentation: WebDevicePickerPresentation = { visible: false };
  private disposed = false;
  private controlsCollapsed = false;

  private readonly scenePointerDownHandler = (): void => {
    const activeElement = document.activeElement;
    if (activeElement && this.root.contains(activeElement)) {
      // Touch emulation prevents the browser's default pointer-down focus
      // change. Return keyboard input to the app when its scene is pressed.
      (activeElement as HTMLElement).blur();
    }
  };

  private readonly globalKeydownHandler = (event: KeyboardEvent): void => {
    if (
      event.repeat ||
      event.key.toUpperCase() !== 'C' ||
      !event.shiftKey ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      isNativeControlEvent(event)
    ) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.toggleChromeVisibility();
  };

  constructor(
    private readonly sceneDiv: HTMLDivElement,
    private readonly actions: WebDevicePickerActions,
  ) {
    this.root = document.createElement('div');
    this.root.id = HOSANNA_DEVICE_PREVIEW_CONTROLS_ID;
    this.root.dataset.hosannaHostControl = 'true';
    this.root.dataset.previewScene = sceneDiv.id;
    this.root.appendChild(createStyles());

    this.rail = document.createElement('div');
    this.rail.id = 'hosanna-device-preview-toolbar';
    this.rail.className = 'hosanna-device-preview-rail';
    this.rail.setAttribute('role', 'toolbar');
    this.rail.setAttribute('aria-label', 'Device preview controls');
    this.root.appendChild(this.rail);

    this.deviceButton = createButton('hosanna-device-preview-device', 'Choose preview device');
    this.deviceButton.classList.add('hosanna-device-preview-device-button');
    this.deviceButton.setAttribute('aria-haspopup', 'dialog');
    this.deviceButton.setAttribute('aria-expanded', 'false');
    this.deviceButton.addEventListener('click', () => this.openDialog());
    this.rail.appendChild(this.deviceButton);


    this.chromeButton = createButton(
      'hosanna-device-preview-chrome-mode',
      `Toggle frame (${HOSANNA_DEVICE_CHROME_TOGGLE_SHORTCUT})`,
    );
    this.chromeButton.addEventListener('click', () => this.toggleChromeVisibility());
    this.rail.appendChild(this.chromeButton);

    if (this.actions.capabilitySettings) {
      this.capabilitySettingsController = new WebDeviceCapabilitySettingsController(
        this.root,
        this.rail,
        this.actions.capabilitySettings,
      );
    }

    this.collapseButton = createButton('hosanna-device-preview-collapse', 'Collapse preview controls');
    this.collapseButton.textContent = 'Hide controls';
    this.collapseButton.setAttribute('aria-controls', this.rail.id);
    this.collapseButton.setAttribute('aria-expanded', 'true');
    this.collapseButton.addEventListener('click', () => this.setControlsCollapsed(true));
    this.rail.appendChild(this.collapseButton);

    this.expandButton = createButton('hosanna-device-preview-expand', 'Expand preview controls');
    this.expandButton.className = 'hosanna-device-preview-expand';
    this.expandButton.textContent = 'Preview';
    this.expandButton.setAttribute('aria-controls', this.rail.id);
    this.expandButton.setAttribute('aria-expanded', 'true');
    this.expandButton.hidden = true;
    this.expandButton.addEventListener('click', () => this.setControlsCollapsed(false));
    this.root.appendChild(this.expandButton);

    this.dialog = document.createElement('dialog');
    this.dialog.id = HOSANNA_DEVICE_PREVIEW_DIALOG_ID;
    this.dialog.className = 'hosanna-device-preview-dialog';
    this.dialog.setAttribute('aria-labelledby', 'hosanna-device-preview-dialog-title');
    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog) {
        this.closeDialog();
      }
    });
    this.dialog.addEventListener('close', () => {
      this.deviceButton.setAttribute('aria-expanded', 'false');
      this.deviceButton.focus();
    });
    this.dialog.addEventListener('keydown', (event) => this.handleDialogKeydown(event));
    this.root.appendChild(this.dialog);

    const header = document.createElement('div');
    header.className = 'hosanna-device-preview-dialog-header';
    const title = document.createElement('h2');
    title.id = 'hosanna-device-preview-dialog-title';
    title.textContent = 'Choose a preview device';
    header.appendChild(title);
    this.closeButton = createButton('hosanna-device-preview-close', 'Close device picker');
    this.closeButton.textContent = '×';
    this.closeButton.addEventListener('click', () => this.closeDialog());
    header.appendChild(this.closeButton);
    this.dialog.appendChild(header);

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.className = 'hosanna-device-preview-search';
    this.searchInput.placeholder = 'Filter by device, class, platform, or size';
    this.searchInput.setAttribute('aria-label', 'Filter preview devices');
    this.searchInput.autocomplete = 'off';
    this.searchInput.addEventListener('input', () => this.renderResults());
    this.dialog.appendChild(this.searchInput);

    this.results = document.createElement('div');
    this.results.className = 'hosanna-device-preview-results';
    this.results.setAttribute('aria-live', 'polite');
    this.dialog.appendChild(this.results);

    document.documentElement.appendChild(this.root);
    this.removeExecutionPicker = mountExecutionPicker(this.rail, () => this.positionNextToPreview());
    window.addEventListener('keydown', this.globalKeydownHandler, true);
    sceneDiv.addEventListener('pointerdown', this.scenePointerDownHandler, true);
  }

  refresh(): void {
    if (this.disposed) {
      return;
    }
    const params = getCurrentWebLaunchParams();
    const current = findCurrentPreset(params.get('device'));
    this.deviceButton.textContent = current ? `▣ ${current.label}` : '▣ Choose device';
    this.deviceButton.title = current
      ? `Current preview: ${current.label}`
      : 'Choose preview device';
    this.deviceButton.setAttribute('aria-label', current ? `Choose preview device: ${current.label}` : 'Choose preview device');
    const chromeState = this.actions.getChromeState();
    this.chromeButton.textContent = `Frame: ${chromeState.visible ? 'On' : 'Off'}`;
    this.chromeButton.title = `Toggle frame (${HOSANNA_DEVICE_CHROME_TOGGLE_SHORTCUT}). Initial URL mode: ${chromeState.sourceMode}.`;
    this.chromeButton.dataset.mode = chromeState.sourceMode;
    this.chromeButton.dataset.visible = String(chromeState.visible);
    this.chromeButton.setAttribute('aria-label', `Device frame is ${chromeState.visible ? 'on' : 'off'}. Activate to toggle.`);
    this.capabilitySettingsController?.refresh();
    this.renderResults();
    this.positionNextToPreview();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    window.removeEventListener('keydown', this.globalKeydownHandler, true);
    this.sceneDiv.removeEventListener('pointerdown', this.scenePointerDownHandler, true);
    if (this.dialog.open) {
      this.closeDialog(false);
    }
    this.removeExecutionPicker?.();
    this.capabilitySettingsController?.dispose();
    this.root.remove();
  }

  setChromePresentation(presentation: WebDevicePickerPresentation): void {
    this.chromePresentation = presentation.layout
      ? { visible: presentation.visible, layout: { ...presentation.layout } }
      : { visible: presentation.visible };
    this.refresh();
  }

  /** Device-specific layout controls sit beside the canonical device selector. */
  private setControlsCollapsed(collapsed: boolean): void {
    if (this.disposed || this.controlsCollapsed === collapsed) return;
    this.controlsCollapsed = collapsed;
    this.rail.hidden = collapsed;
    this.expandButton.hidden = !collapsed;
    this.collapseButton.setAttribute('aria-expanded', String(!collapsed));
    this.expandButton.setAttribute('aria-expanded', String(!collapsed));
    this.positionNextToPreview();
    (collapsed ? this.expandButton : this.collapseButton).focus();
  }

  private openDialog(): void {
    if (this.dialog.open) {
      return;
    }
    this.deviceButton.setAttribute('aria-expanded', 'true');
    this.searchInput.value = '';
    this.renderResults();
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
    if (typeof this.dialog.close === 'function') {
      this.dialog.close();
    } else {
      this.dialog.removeAttribute('open');
      this.deviceButton.setAttribute('aria-expanded', 'false');
      if (restoreFocus) {
        this.deviceButton.focus();
      }
    }
    if (!restoreFocus && document.activeElement === this.deviceButton) {
      this.deviceButton.blur();
    }
  }

  private renderResults(): void {
    const currentId = findCurrentPreset(getCurrentWebLaunchParams().get('device'))?.id;
    const filtered = filterWebDevicePreviewPresets(this.searchInput.value, WEB_DEVICE_PRESET_LIST);
    this.results.replaceChildren();
    if (filtered.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'hosanna-device-preview-empty';
      empty.textContent = 'No matching preview devices.';
      this.results.appendChild(empty);
      return;
    }

    for (const group of GROUP_ORDER) {
      const groupPresets = filtered.filter((preset) => getWebDevicePreviewGroup(preset) === group);
      if (groupPresets.length === 0) {
        continue;
      }
      const section = document.createElement('section');
      section.className = 'hosanna-device-preview-group';
      const heading = document.createElement('h3');
      heading.textContent = GROUP_LABELS[group];
      section.appendChild(heading);

      const subgroupKeys = unique(groupPresets.map((preset) => getPreviewMetadata(preset).previewSubgroup ?? ''));
      for (const subgroup of subgroupKeys) {
        const subgroupPresets = groupPresets.filter(
          (preset) => (getPreviewMetadata(preset).previewSubgroup ?? '') === subgroup,
        );
        if (subgroup !== '') {
          const subgroupHeading = document.createElement('h4');
          subgroupHeading.textContent = titleCase(subgroup);
          section.appendChild(subgroupHeading);
        }
        const list = document.createElement('div');
        list.className = 'hosanna-device-preview-list';
        for (const preset of subgroupPresets) {
          const button = createDeviceResult(preset, preset.id === currentId);
          button.addEventListener('click', () => this.actions.navigateToDevice(preset.id));
          list.appendChild(button);
        }
        section.appendChild(list);
      }
      this.results.appendChild(section);
    }
  }

  private handleDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeDialog();
      return;
    }
    const buttons = Array.from(
      this.results.querySelectorAll<HTMLButtonElement>('button[data-device-preset]'),
    );
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && buttons.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex = currentIndex === -1
        ? (direction === 1 ? 0 : buttons.length - 1)
        : (currentIndex + direction + buttons.length) % buttons.length;
      buttons[nextIndex].focus();
      return;
    }
    if (event.key === 'Enter' && event.target === this.searchInput && buttons.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      buttons[0].click();
      return;
    }
    if (event.key === 'Tab') {
      this.trapDialogTab(event);
      return;
    }
    // Do not leak typing and navigation keys from the host picker into the app.
    event.stopPropagation();
  }

  private trapDialogTab(event: KeyboardEvent): void {
    const focusable = [
      this.closeButton,
      this.searchInput,
      ...Array.from(this.results.querySelectorAll<HTMLButtonElement>('button:not([disabled])')),
    ];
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

  private toggleChromeVisibility(): void {
    this.actions.toggleChromeVisibility();
  }

  private positionNextToPreview(): void {
    if (this.disposed || !this.root.isConnected) {
      return;
    }
    if (this.controlsCollapsed) {
      this.root.style.left = 'auto';
      this.root.style.right = '12px';
      this.root.style.top = '12px';
      return;
    }
    const viewportWidth = Math.max(1, window.innerWidth);
    const viewportHeight = Math.max(1, window.innerHeight);
    const railRect = this.rail.getBoundingClientRect();
    const railWidth = railRect.width > 0 ? railRect.width : 360;
    const railHeight = railRect.height > 0 ? railRect.height : 40;
    const gap = 8;
    const presentation = this.chromePresentation;
    const layout = presentation.visible ? presentation.layout : undefined;
    if (!layout) {
      const anchor = this.removeExecutionPicker ? (viewportWidth - railWidth) / 2 : viewportWidth - railWidth - 12;
      this.setRootPosition(Math.max(gap, anchor), 12);
      return;
    }
    const outer: Rectangle = {
      left: layout.outerLeft,
      top: layout.outerTop,
      width: layout.outerWidth,
      height: layout.outerHeight,
    };
    const aperture: Rectangle = {
      left: layout.apertureLeft,
      top: layout.apertureTop,
      width: layout.apertureWidth,
      height: layout.apertureHeight,
    };

    if (outer.left + outer.width + gap + railWidth <= viewportWidth - gap) {
      this.setRootPosition(outer.left + outer.width + gap, clamp(outer.top, gap, viewportHeight - railHeight - gap));
      return;
    }
    if (outer.left - gap - railWidth >= gap) {
      this.setRootPosition(outer.left - gap - railWidth, clamp(outer.top, gap, viewportHeight - railHeight - gap));
      return;
    }
    const belowAperture = outer.top + outer.height - (aperture.top + aperture.height);
    if (belowAperture >= railHeight + gap * 2) {
      this.setRootPosition(
        clamp(aperture.left + (aperture.width - railWidth) / 2, gap, viewportWidth - railWidth - gap),
        aperture.top + aperture.height + (belowAperture - railHeight) / 2,
      );
      return;
    }
    const aboveAperture = aperture.top - outer.top;
    if (aboveAperture >= railHeight + gap * 2) {
      this.setRootPosition(
        clamp(aperture.left + (aperture.width - railWidth) / 2, gap, viewportWidth - railWidth - gap),
        outer.top + (aboveAperture - railHeight) / 2,
      );
      return;
    }
    this.setRootPosition(
      clamp(outer.left + (outer.width - railWidth) / 2, gap, viewportWidth - railWidth - gap),
      gap,
    );
  }

  private setRootPosition(left: number, top: number): void {
    this.root.style.right = '';
    this.root.style.left = `${Math.round(left * 100) / 100}px`;
    this.root.style.top = `${Math.round(top * 100) / 100}px`;
  }
}

export function filterWebDevicePreviewPresets(
  query: string,
  presets: readonly DevicePreset[] = WEB_DEVICE_PRESET_LIST,
): DevicePreset[] {
  const terms = normalizeSearch(query).split(' ').filter(Boolean);
  if (terms.length === 0) {
    return [...presets];
  }
  return presets.filter((preset) => {
    const metadata = getPreviewMetadata(preset);
    const group = getWebDevicePreviewGroup(preset);
    const haystack = normalizeSearch([
      preset.id,
      preset.label,
      preset.formFactor,
      preset.os,
      preset.expression,
      GROUP_LABELS[group],
      metadata.previewSubgroup,
      metadata.previewTier,
      ...(metadata.previewSearchTerms ?? []),
      `${preset.portraitWidth}x${preset.portraitHeight}`,
      `${preset.portraitHeight}x${preset.portraitWidth}`,
      `dpr ${preset.devicePixelRatio}`,
      preset.rotatable ? 'portrait landscape rotatable' : '',
      preset.touch ? 'touch' : 'remote mouse keyboard',
    ].filter(Boolean).join(' '));
    return terms.every((term) => haystack.includes(term));
  });
}

export function getWebDevicePreviewGroup(_preset: DevicePreset): PreviewGroup {
  return 'tv';
}

function getPreviewMetadata(preset: DevicePreset): PreviewMetadata {
  return preset as PreviewPreset;
}

function findCurrentPreset(id: string | null): DevicePreset | undefined {
  return getWebDevicePreset(id);
}

function createButton(id: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  return button;
}

function createDeviceResult(preset: DevicePreset, current: boolean): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hosanna-device-preview-result';
  button.dataset.devicePreset = preset.id;
  if (current) {
    button.setAttribute('aria-current', 'true');
  }
  const name = document.createElement('span');
  name.className = 'hosanna-device-preview-result-name';
  name.textContent = preset.label;
  button.appendChild(name);
  const details = document.createElement('span');
  details.className = 'hosanna-device-preview-result-details';
  const defaultMetrics = getPresetMetrics(preset, getDevicePresetDefaultOrientation(preset));
  details.textContent = preset.rotatable
    ? `${preset.portraitWidth}×${preset.portraitHeight} ↔ ${preset.portraitHeight}×${preset.portraitWidth} · DPR ${preset.devicePixelRatio}`
    : `${defaultMetrics.width}×${defaultMetrics.height} · DPR ${preset.devicePixelRatio}`;
  button.appendChild(details);
  return button;
}

function createStyles(): HTMLStyleElement {
  const style = document.createElement('style');
  style.textContent = `
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} {
      position: fixed;
      z-index: 100001;
      pointer-events: none;
      color: #f8fafc;
      font: 600 13px/1.25 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID}:has(.hosanna-execution) {
      width: max-content;
      max-width: calc(100vw - 16px);
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-rail {
      box-sizing: border-box;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      padding: 4px;
      max-width: calc(100vw - 16px);
      border: 1px solid rgba(255,255,255,.22);
      border-radius: 12px;
      background: rgba(15,23,42,.94);
      box-shadow: 0 8px 28px rgba(0,0,0,.34);
      backdrop-filter: blur(12px);
      pointer-events: auto;
      white-space: nowrap;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-rail[hidden],
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-expand[hidden] {
      display: none;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-expand {
      pointer-events: auto;
      border: 1px solid rgba(255,255,255,.22);
      border-radius: 12px;
      background: rgba(15,23,42,.94);
      box-shadow: 0 4px 16px rgba(0,0,0,.24);
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} button,
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} input {
      font: inherit;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} button {
      min-height: 44px;
      border: 0;
      border-radius: 8px;
      padding: 6px 10px;
      background: transparent;
      color: inherit;
      cursor: pointer;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} button:hover,
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} button:focus-visible {
      outline: 2px solid #60a5fa;
      outline-offset: -2px;
      background: rgba(96,165,250,.18);
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} button:disabled {
      cursor: not-allowed;
      opacity: .42;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution,
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution [role=radiogroup] {
      display: flex;
      gap: 4px;
      align-items: center;
      flex-wrap: wrap;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution {
      padding-right: 8px;
      border-right: 1px solid #ffffff38;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution label {
      position: relative;
      display: grid;
      gap: 2px;
      padding: 6px 12px;
      border-radius: 8px;
      cursor: pointer;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: inherit;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution label:hover,
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution label:has(:checked) {
      background: #33475e;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution label:has(:focus-visible) {
      outline: 2px solid #87caff;
      outline-offset: -2px;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution label span {
      font-size: 11px;
      color: #bdcce2;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution [role=status] {
      color: #91efcf;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution > button {
      background: #204a74;
      min-width: 70px;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-execution-error {
      position: fixed;
      top: calc(100% + 10px);
      left: 0;
      max-width: min(480px, 90vw);
      box-sizing: border-box;
      padding: 16px;
      color: #fee2e2;
      background: #311920;
      border: 1px solid #e88b96;
      border-radius: 10px;
      line-height: 1.5;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-device-button {
      max-width: 240px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-dialog {
      width: min(680px, calc(100vw - 24px));
      max-width: 680px;
      max-height: min(760px, calc(100vh - 24px));
      margin: auto;
      padding: 0;
      border: 1px solid rgba(255,255,255,.2);
      border-radius: 16px;
      background: #0f172a;
      color: #f8fafc;
      box-shadow: 0 24px 80px rgba(0,0,0,.6);
      pointer-events: auto;
      overflow: hidden;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-dialog::backdrop {
      background: rgba(2,6,23,.66);
      backdrop-filter: blur(2px);
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-dialog-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 16px 8px;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} h2,
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} h3,
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} h4 {
      margin: 0;
      color: inherit;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} h2 { font-size: 18px; }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} h3 {
      position: sticky;
      top: 0;
      z-index: 1;
      padding: 9px 4px 7px;
      background: #0f172a;
      color: #93c5fd;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: .06em;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} h4 {
      padding: 6px 4px 4px;
      color: #94a3b8;
      font-size: 12px;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} #hosanna-device-preview-close {
      min-width: 44px;
      padding: 0;
      font-size: 22px;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-search {
      box-sizing: border-box;
      width: calc(100% - 32px);
      margin: 4px 16px 12px;
      padding: 10px 12px;
      border: 1px solid #475569;
      border-radius: 9px;
      outline: none;
      background: #1e293b;
      color: #f8fafc;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-search:focus {
      border-color: #60a5fa;
      box-shadow: 0 0 0 2px rgba(96,165,250,.24);
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-results {
      max-height: min(610px, calc(100vh - 150px));
      padding: 0 12px 14px;
      overflow: auto;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 5px;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-result {
      display: flex;
      min-width: 0;
      min-height: 54px;
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      border: 1px solid #334155;
      background: #1e293b;
      text-align: left;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-result[aria-current="true"] {
      border-color: #60a5fa;
      background: rgba(37,99,235,.24);
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-result-name {
      width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-result-details {
      margin-top: 2px;
      color: #94a3b8;
      font-size: 11px;
      font-weight: 500;
    }
    #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-empty {
      padding: 28px 12px;
      color: #94a3b8;
      text-align: center;
    }
    @media (max-width: 540px) {
      #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-device-button { max-width: 145px; }
      #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} .hosanna-device-preview-list { grid-template-columns: 1fr; }
      #${HOSANNA_DEVICE_PREVIEW_CONTROLS_ID} button { padding-inline: 8px; }
    }
  `;
  return style;
}

interface Rectangle {
  left: number;
  top: number;
  width: number;
  height: number;
}

function isNativeControlEvent(event: Event): boolean {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
  return path.some((candidate) => {
    const target = candidate as {
      tagName?: string;
      isContentEditable?: boolean;
      closest?: (selector: string) => Element | null;
    } | null;
    if (!target || typeof target.tagName !== 'string') {
      return false;
    }
    const tagName = target.tagName.toUpperCase();
    const closestButton = typeof target.closest === 'function' ? target.closest('button') : null;
    if (closestButton) {
      if (closestButton.closest('[data-hosanna-host-control]')) {
        return closestButton.closest('dialog[open]') !== null;
      }
      return true;
    }
    return target.isContentEditable === true ||
      tagName === 'INPUT' ||
      tagName === 'TEXTAREA' ||
      tagName === 'SELECT';
  });
}

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
}

function unique<T>(values: readonly T[]): T[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map(capitalize)
    .join(' ');
}
