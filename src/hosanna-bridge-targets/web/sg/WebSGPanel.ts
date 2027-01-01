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
  onMove?: (position: number[]) => void;
  private sizeName = 'narrow';
  @sgField isOffscreenLeft = false;
  @sgField selectButtonMovesPanelForward = true;
  @sgField suppressLeftArrow = false;

  constructor(private readonly kind: 'panel' | 'gridpanel' | 'listpanel') {
    super();
    this.width = slots.narrow[0];
    this.height = -1;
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
    if (this.kind !== 'panel' && control.translation[1] === 0) {
      control.translation = [control.translation[0], this.kind === 'gridpanel' ? 44 : 46];
    }
  }

  itemFocused(index: number) {
    if (this.createNextPanelOnItemFocus && index >= 0 && index !== this.createNextPanelIndex)
      this.createNextPanelIndex = index;
  }

  move(x: number, destination = x) {
    x = Math.fround(x); // Match vector2d precision and boundingRect().
    if (this.translation[0] !== x) {
      this.translation = [x, this.translation[1]];
      this.onMove?.(this.translation);
    }
    if (this.isOffscreenLeft && destination + this.width > 0 && x + this.width >= 0) this.isOffscreenLeft = false;
  }
}

type Slide = { from: number; to: number; start: number };

// Timing, slot geometry and navigation are adapted from brs-engine's
// src/extensions/scenegraph/nodes/PanelSet.ts (MIT, see sceneGraphMotion.ts).
// Each move updates the actual SG translation. Observers, boundingRect and
// the rendered panel all see the same position, including during reversals.
export class WebSGPanelSet extends WebSGGroup {
  @sgField slideDuration = 0.5;
  @sgField isGoingBack = false;
  @sgField slidingStatus = false;
  @sgField numPanels = 0;
  @sgField leftPanelIndex = 0;
  overhang?: WebSGOverhang;
  arrows?: [WebSGGroup, WebSGGroup];
  enter?: (panel: WebSGPanel) => void;
  retire?: (panel: WebSGPanel) => void;
  private active?: WebSGPanel;
  private exiting = new Set<WebSGPanel>();
  private slides = new Map<WebSGPanel, Slide>();
  private frame?: number;
  private revealAt = 0;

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
    return this.children.filter(
      (child): child is WebSGPanel => child instanceof WebSGPanel && !this.exiting.has(child)
    );
  }

  activate(panel: WebSGPanel) {
    if (this.active !== panel) {
      this.active = panel;
      this.arrange();
    }
  }

  private indicators() {
    if (!this.arrows) return;
    const [left, right] = this.arrows;
    const panels = this.panels;
    left.visible = !this.slidingStatus && this.leftPanelIndex > 0 && !this.active?.suppressLeftArrow;
    right.visible = !this.slidingStatus && this.numPanels > 1 && !!panels[panels.length - 1]?.hasNextPanel;
  }

  removePanel(panel: WebSGPanel) {
    this.exiting.delete(panel);
    this.slides.delete(panel);
    if (this.active === panel) this.active = undefined;
  }

  arrange(added?: WebSGPanel) {
    if (added) this.exiting.delete(added);
    const panels = this.panels;
    const last = panels[panels.length - 1];
    // The initial pair is placed immediately. On Roku the arrows still
    // wait for a normal arrival pulse before becoming visible.
    if (added && panels.length === 2 && this.numPanels === 1 && this.slideDuration > 0)
      this.revealAt = performance.now() + 115 + this.slideDuration * 850;
    const takeover = last?.isFullScreen && (last === this.active || panels.length > 2);
    // A full-screen arrival occupies a second slot. Notify both additions.
    if (takeover && this.numPanels < panels.length) this.numPanels = panels.length;
    const count = panels.length + Number(!!takeover);
    if (this.numPanels !== count) this.numPanels = count;
    if (!last) {
      this.revealAt = 0;
      this.settle();
      return;
    }
    const first = Math.max(0, panels.length - (takeover ? 1 : 2));
    const left = panels[first];
    const back = first < this.leftPanelIndex;
    const moving = first !== this.leftPanelIndex;
    if (back && this.slideDuration > 0 && !this.slidingStatus) this.slidingStatus = true;
    if (moving) {
      this.revealAt = 0;
      this.leftPanelIndex = first;
    }
    const now = performance.now();
    const gap = 40;
    // A two-panel full-screen toggle needs no stack retirement. Keep
    // slideDuration=0 synchronous for this existing navigation path.
    const animate = moving && (this.slideDuration > 0 || panels.length + this.exiting.size > 2);
    const place = (panel: WebSGPanel, to: number, delay: number) => {
      if (this.slides.get(panel)?.to === to) return;
      this.slides.delete(panel);
      if (panel === added && animate) panel.move(this.width);
      const from = panel.translation[0];
      if (from === to) return;
      if (animate) this.slides.set(panel, { from, to, start: now + delay });
      else panel.move(to);
    };
    // These fixed start offsets do not scale with the duration in seconds.
    let edge = 0;
    for (let i = first - 1; i >= 0; i--) {
      edge -= panels[i].width;
      place(panels[i], edge, 5);
      edge -= gap;
    }
    place(left, left.leftPosition, back ? 115 : 80);
    if (left !== last) place(last, left.leftPosition + left.width + gap, back ? 80 : 115);
    for (const panel of this.exiting) place(panel, this.width, 5);
    if (this.overhang) {
      this.overhang.title = left.overhangTitle;
      this.overhang.optionsAvailable = this.active?.optionsAvailable ?? false;
    }
    if (this.slides.size || this.revealAt) this.schedule();
    else this.settle();
  }

  private schedule() {
    if (this.frame === undefined) this.frame = requestAnimationFrame(now => this.tick(now));
  }

  private tick(now: number) {
    this.frame = undefined;
    if (!this.slidingStatus) this.slidingStatus = true;
    if (this.arrows?.some(arrow => arrow.visible)) this.indicators();
    const duration = this.slideDuration * 1000;
    for (const [panel, slide] of this.slides) {
      if (!duration && now < slide.start) continue;
      // The zero-second setting on OS 16 leaves the leading panel
      // stationary while the slot changes jump at their normal offsets.
      if (!duration && (slide.to === this.width || slide.to < 0)) {
        this.slides.delete(panel);
        continue;
      }
      const t = duration > 0 ? (now - slide.start) / duration : 1;
      const x = slide.from + (slide.to - slide.from) * panelSlide(t);
      if (Math.abs(x - slide.to) < 0.1) {
        this.slides.delete(panel);
        panel.move(slide.to);
      } else panel.move(x, slide.to);
    }
    const revealing = this.revealAt > 0;
    if (now >= this.revealAt) this.revealAt = 0;
    if (this.slides.size || this.revealAt) this.schedule();
    // With a zero duration the device retains the trailing child and
    // slidingStatus. Stop requesting frames even in that state.
    else if (duration || revealing) this.settle();
  }

  private settle() {
    if (this.slidingStatus) this.slidingStatus = false;
    for (const panel of this.panels) {
      const outside = panel.translation[0] + panel.width <= 0;
      if (panel.isOffscreenLeft !== outside) panel.isOffscreenLeft = outside;
    }
    for (const panel of this.exiting) this.retire?.(panel);
    this.exiting.clear();
    this.indicators();
  }

  handleKey(key: string): boolean {
    const forward = key === 'right' || (key === 'OK' && this.active?.selectButtonMovesPanelForward);
    if (!forward && key !== 'left' && key !== 'back') return false;
    const panels = this.panels;
    const index = this.active ? panels.indexOf(this.active) : -1;
    const next = forward ? panels.slice(index + 1).find(panel => panel.focusable) : panels[index - 1];
    if (!next || !this.enter) return false;
    if (forward) this.enter(next);
    else {
      this.isGoingBack = true;
      try {
        // Pop the logical stack immediately, but keep an exiting panel in
        // the render tree until the final slide frame.
        if (panels.length > 2 && (index < panels.length - 1 || this.active?.isFullScreen)) {
          this.exiting.add(panels[panels.length - 1]);
          this.arrange();
        }
        this.enter(next);
      } finally {
        this.isGoingBack = false;
      }
    }
    return true;
  }

  override unmount(): void {
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.revealAt = 0;
    this.slides.clear();
    this.exiting.clear();
    super.unmount();
  }
}
