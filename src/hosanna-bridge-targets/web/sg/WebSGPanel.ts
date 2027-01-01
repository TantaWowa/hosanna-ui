import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { WebSGGroup } from './WebSGGroup';
import { WebSGOverhang } from './WebSGOverhang';
import { panelSlide } from './sceneGraphMotion';

// HD slots and the gap between panels follow the device measurements in
// brs-engine's Panel and PanelSet. See sceneGraphMotion.ts for attribution.
const slots: Record<string, [number, number]> = {
  narrow: [388, 104],
  medium: [520, 105],
  wide: [645, 112],
  full: [940, 170],
};

export class WebSGPanel extends WebSGGroup {
  @sgField leftPosition = 104;
  @sgField overhangTitle = '';
  @sgField hasNextPanel = false;
  @sgField isFullScreen = false;
  @sgField createNextPanelOnItemFocus = true;
  @sgField createNextPanelIndex = -1;
  @sgField optionsAvailable = false;
  private sizeName = 'narrow';
  private slide?: Animation;

  constructor(private readonly kind: 'panel' | 'gridpanel' | 'listpanel') {
    super();
    this.width = slots.narrow[0];
  }

  override get _subType(): string {
    return { panel: 'Panel', gridpanel: 'GridPanel', listpanel: 'ListPanel' }[this.kind];
  }

  get panelSize(): string {
    return this.sizeName;
  }

  set panelSize(name: string) {
    const key = name.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(slots, key)) return;
    this.sizeName = key;
    [this.width, this.leftPosition] = slots[key];
  }

  setControl(control: WebSGGroup) {
    if (this.kind === 'gridpanel') control.translation = [control.translation[0], 46];
  }

  itemFocused(index: number) {
    if (this.hasNextPanel && this.createNextPanelOnItemFocus && index >= 0 && index !== this.createNextPanelIndex)
      this.createNextPanelIndex = index;
  }

  move(x: number, duration: number) {
    const start = this.translation[0];
    if (start === x) return;
    this.slide?.cancel();
    this.translation = [x, this.translation[1]];
    if (!this.div || duration <= 0) return;
    const distance = (start - x) * this.getDpiScale();
    // Keep the observable slot synchronous. Only the presentation slides.
    this.slide = this.div.animate(
      Array.from({ length: 21 }, (_, i) => ({
        translate: distance * (1 - panelSlide(i / 20)) + 'px',
      })),
      { duration: duration * 1000 }
    );
  }

  override unmount(): void {
    this.slide?.cancel();
    super.unmount();
  }
}

export class WebSGPanelSet extends WebSGGroup {
  @sgField slideDuration = 0.5;
  overhang?: WebSGOverhang;
  enter?: (panel: WebSGPanel) => void;
  private active?: WebSGPanel;

  constructor() {
    super();
    this.translation = [0, 115];
    this.width = 1280;
    this.height = 605;
  }

  override get _subType(): string {
    return 'PanelSet';
  }

  get panels(): WebSGPanel[] {
    return this.children.filter((child): child is WebSGPanel => child instanceof WebSGPanel);
  }

  activate(panel: WebSGPanel) {
    const changed = this.active !== undefined && this.active !== panel;
    this.active = panel;
    this.arrange(changed);
  }

  arrange(animate = false) {
    const panels = this.panels;
    if (!panels.length) return;
    const last = panels[panels.length - 1];
    const takeover = last === this.active && last.isFullScreen;
    const first = Math.max(0, panels.length - (takeover ? 1 : 2));
    const left = panels[first];
    const gap = 40;
    let edge = 0;
    for (let i = first - 1; i >= 0; i--) {
      edge -= panels[i].width;
      panels[i].move(edge, animate ? this.slideDuration : 0);
      edge -= gap;
    }
    left.move(left.leftPosition, animate ? this.slideDuration : 0);
    if (left !== last) last.move(left.leftPosition + left.width + gap, animate ? this.slideDuration : 0);
    if (this.overhang) {
      this.overhang.title = left.overhangTitle;
      this.overhang.optionsAvailable = this.active?.optionsAvailable ?? false;
    }
  }

  handleKey(key: string): boolean {
    const forward = key === 'right' || key === 'OK';
    if (!forward && key !== 'left' && key !== 'back') return false;
    const panels = this.panels;
    const index = this.active ? panels.indexOf(this.active) : -1;
    const next = panels[index + (forward ? 1 : -1)];
    if (!next || !this.enter) return false;
    this.enter(next);
    return true;
  }
}
