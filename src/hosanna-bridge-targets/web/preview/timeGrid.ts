import { WebSGGroup } from '../sg/WebSGGroup';
import { getWebDesignWidthFromGlobalAa } from '../lib/web-design-resolution';

interface Channel {
  title: string;
  getchildcount(): number;
  getchild(index: number): { playstart: number; playduration: number; title: string };
}

interface ProgramFocus {
  focuschannelindex: number;
  focusindex: number;
  focusstarttime: number;
  focusduration: number;
  previndex: number;
  nextindex: number;
}

interface Slot {
  start: number;
  end: number;
  index: number;
  title: string;
}

const tick = 1800;

// The guide measures time across itemSize minus the channel column, even
// when XML supplies a separate width and height on the group.
export function guideDefaults() {
  const width = getWebDesignWidthFromGlobalAa();
  const scale = width / 1280;
  return {
    content: undefined as { getchildcount(): number; getchild(i: number): Channel } | undefined,
    contentstarttime: 0,
    leftedgetargettime: 0,
    duration: 9000,
    itemsize: [width, 52 * scale],
    numrows: 6,
    channelinfowidth: 189 * scale,
    channelinfocolumnlabel: '',
    channelnodatatext: 'No Data Available',
    fillprogramgaps: false,
    showpasttimescreen: false,
    programhorizmargin: 14 * scale,
    timelabeloffset: 14 * scale,
    timebarheight: 0,
    nowbarwidth: scale === 1 ? 3 : 6,
    vertfocusanimationstyle: 'fixedfocuswrap',
    skipfocusanimations: false,
    drawfocusfeedback: true,
    channelfocused: -1,
    channelunfocused: -1,
    channelselected: -1,
    programfocused: 0,
    programunfocused: 0,
    programselected: 0,
    programfocuseddetails: undefined as ProgramFocus | undefined,
    currfocusrow: -1,
    currfocuscolumn: -1,
    jumptochannel: -1,
    jumptotime: 0,
  };
}

type Guide = ReturnType<typeof guideDefaults>;

function schedule(channel: Channel, grid: Guide): Slot[] {
  const slots: Slot[] = [];
  let start = grid.contentstarttime;
  const gap = (end: number) => {
    if (grid.fillprogramgaps && end > start) slots.push({ start, end, index: -1, title: grid.channelnodatatext });
  };
  for (let i = 0; i < channel.getchildcount(); i++) {
    const item = channel.getchild(i);
    if (!(item.playduration > 0) || !Number.isFinite(item.playstart)) continue;
    gap(item.playstart);
    start = item.playstart + item.playduration;
    slots.push({ start: item.playstart, end: start, title: item.title, index: i });
  }
  gap(Infinity);
  return slots;
}

// Keep the cursor in seconds. Going down through a long program and back
// must return to the same time, even when the two channel schedules differ.
export class WebSGTimeGrid extends WebSGGroup {
  private grid!: Guide;
  private readonly viewport = document.createElement('div');
  private channels: { title: string; slots: Slot[] }[] = [];
  private row = 0;
  private cursor = 0;
  private left = 0;
  private clock?: number;
  // A removed SceneGraph node can be reattached later. Track visibility
  // of the whole subtree without keeping a clock active while detached.
  private readonly visibility = new IntersectionObserver(entries => {
    window.clearInterval(this.clock);
    if (entries[entries.length - 1].isIntersecting && this.line) {
      this.updateTime();
      this.clock = window.setInterval(() => this.updateTime(), 1000);
    }
  });
  private overlay?: HTMLElement;
  private line?: HTMLElement;

  bind(grid: Guide) {
    this.grid = grid;
    this.viewport.hidden = true;
    this.div?.append(this.viewport);
    this.visibility.observe(this.viewport);
  }

  override localBoundingRect() {
    const [width, height] = this.grid.itemsize;
    return { x: 0, y: 0, width, height: height * this.grid.numrows };
  }

  // SG geometry describes the entire channel slot. A program's visible
  // width is a separate calculation, clipped to the current time interval.
  override subBoundingRect(part: string) {
    const item = /^item(\d+)(?:_\d+)?$/i.exec(part);
    const row = part.toLowerCase() === 'focusitem' ? this.row : Number(item?.[1]);
    const count = this.channels.length;
    if (!(row >= 0 && row < count)) return { x: 0, y: 0, width: 0, height: 0 };
    const [width, height] = this.grid.itemsize;
    return { x: 0, y: ((row - this.row + count) % count) * height, width, height };
  }

  override localSubBoundingRect(part: string) {
    const { width, height } = this.subBoundingRect(part);
    return { x: 0, y: 0, width, height };
  }

  override unmount() {
    this.visibility.disconnect();
    window.clearInterval(this.clock);
    super.unmount();
  }

  refresh(key: string) {
    const grid = this.grid;
    if (!grid) return;
    if (['content', 'contentstarttime', 'fillprogramgaps', 'channelnodatatext'].includes(key)) {
      const content = grid.content;
      this.channels = [];
      if (content) {
        for (let i = 0; i < content.getchildcount(); i++) {
          const channel = content.getchild(i);
          this.channels.push({ title: channel.title, slots: schedule(channel, grid) });
        }
      }
      this.row = 0;
      grid.leftedgetargettime = grid.contentstarttime;
      this.cursor = this.left = Math.max(grid.contentstarttime, Math.floor(Date.now() / 1000 / tick) * tick);
      if (this.channels.length) {
        grid.channelfocused = 0;
        if (this.isFocused) this.enter();
      } else if (grid.channelfocused >= 0) {
        grid.channelfocused = grid.currfocusrow = -1;
        grid.programfocuseddetails = undefined;
      }
    } else if (key === 'jumptochannel' && this.channels[grid.jumptochannel]) {
      this.row = grid.jumptochannel;
      this.publish(true);
    } else if (key === 'jumptotime') {
      this.cursor = Math.max(grid.contentstarttime, grid.jumptotime);
      this.left = Math.floor(this.cursor / tick) * tick;
      grid.leftedgetargettime = this.left;
      this.publish(false);
    } else if (
      ![
        'numrows',
        'itemsize',
        'channelinfowidth',
        'channelinfocolumnlabel',
        'duration',
        'showpasttimescreen',
        'programhorizmargin',
        'timelabeloffset',
        'timebarheight',
        'nowbarwidth',
        'drawfocusfeedback',
      ].includes(key)
    )
      return;
    this.paint();
  }

  override setFocus(on: boolean) {
    const before = this.isFocused;
    const result = super.setFocus(on);
    if (on && !before && this.channels.length) this.enter();
    this.paint();
    return result;
  }

  private enter() {
    // Roku restates channelFocused on gain, before the first program.
    this.grid.channelfocused = this.row;
    this.publish(false);
  }

  private current() {
    const slots = this.channels[this.row]?.slots;
    return slots?.find(slot => this.cursor >= slot.start && this.cursor < slot.end);
  }

  private publish(changed: boolean) {
    const grid = this.grid;
    const slot = this.current();
    if (!slot) grid.programfocuseddetails = undefined;
    else {
      grid.programunfocused = grid.programfocused;
      const slots = this.channels[this.row].slots;
      const index = slots.indexOf(slot);
      grid.programfocuseddetails = {
        focuschannelindex: this.row,
        focusindex: slot.index,
        focusstarttime: slot.start,
        focusduration: (Number.isFinite(slot.end) ? slot.end : this.left + grid.duration) - slot.start,
        previndex: slots[index - 1]?.index ?? -1,
        nextindex: slots[index + 1]?.index ?? -1,
      };
      grid.programfocused = slot.index;
    }
    grid.currfocusrow = this.row;
    if (changed) {
      grid.channelunfocused = grid.channelfocused;
      grid.channelfocused = this.row;
    }
  }

  handleKey(key: string) {
    const grid = this.grid;
    const count = this.channels.length;
    if (!count) return false;
    const slot = this.current();
    const previous = this.left;
    let delta = 0;
    if (key === 'up' || key === 'down') {
      delta = key === 'up' ? -1 : 1;
      const next = this.row + delta;
      if ((next < 0 || next >= count) && !grid.vertfocusanimationstyle.toLowerCase().endsWith('wrap')) return false;
      this.row = (next + count) % count;
    } else if (key === 'OK' && slot) {
      grid.channelselected = this.row;
      grid.programselected = slot.index;
      return true;
    } else if ((key === 'left' || key === 'right') && slot) {
      const right = key === 'right';
      const slots = this.channels[this.row].slots;
      const adjacent = slots[slots.indexOf(slot) + (right ? 1 : -1)];
      const end = this.left + grid.duration;
      // Reveal another half-hour of an off-edge program before advancing
      // to its neighbor. This re-emits programFocused at the same index.
      if (right && slot.end > end) this.cursor = end;
      else if (!right && slot.start < this.left) this.cursor = this.left - 1;
      else if (adjacent) this.cursor = right ? adjacent.start : adjacent.end - 1;
      else return false;
      if (this.cursor >= end) this.left += (1 + Math.floor((this.cursor - end) / tick)) * tick;
      if (this.cursor < this.left) this.left -= Math.ceil((this.left - this.cursor) / tick) * tick;
      this.left = Math.max(this.left, grid.contentstarttime);
      this.cursor = Math.max(this.left, this.cursor);
      if (previous !== this.left) grid.leftedgetargettime = this.left;
    } else return false;
    this.publish(delta !== 0);
    this.paint(delta, this.left - previous);
    return true;
  }

  private updateTime() {
    const grid = this.grid;
    const width = grid.itemsize[0] - grid.channelinfowidth;
    const x = ((Date.now() / 1000 - this.left) * width) / grid.duration;
    if (this.overlay) this.overlay.style.width = Math.min(width, Math.max(0, x)) + 'px';
    if (this.line) {
      this.line.hidden = x < 0 || x >= width;
      this.line.style.left = grid.channelinfowidth + x - grid.nowbarwidth / 2 + 'px';
    }
  }

  private paint(delta = 0, seconds = 0) {
    const grid = this.grid;
    const root = this.viewport;
    if (!grid) return;
    root.replaceChildren();
    const [width, height] = grid.itemsize;
    const column = grid.channelinfowidth;
    const rows = Math.min(grid.numrows, this.channels.length);
    this.overlay = this.line = undefined;
    root.hidden = rows <= 0 || height <= 0 || width <= column || grid.duration <= 0 || !Number.isFinite(grid.duration);
    if (root.hidden) return;
    root.style.width = width + 'px';
    root.style.height = rows * height + 'px';
    const scale = getWebDesignWidthFromGlobalAa() / 1280;
    const ratio = (width - column) / grid.duration;
    const bar = grid.timebarheight || 50 * scale;
    root.style.font = 22 * scale + 'px Arial, sans-serif';
    const box = (parent: HTMLElement, x: number, y: number, w: number, h: number, text = '') => {
      const cell = document.createElement('div');
      cell.className = 'hs-guide-cell';
      cell.style.left = x + 'px';
      cell.style.top = y + 'px';
      cell.style.width = w + 'px';
      cell.style.height = cell.style.lineHeight = h + 'px';
      cell.textContent = text;
      parent.append(cell);
      return cell;
    };
    const header = box(root, 0, -bar, width, bar);
    header.classList.add('hs-guide-header');
    box(header, 0, 0, column, bar, grid.channelinfocolumnlabel).style.textAlign = 'center';
    // Omit overlapping labels for very wide time ranges. The program
    // scale and the remote step remain independent of label density.
    const stride = tick * Math.max(1, Math.ceil((100 * scale) / (tick * ratio)));
    for (let i = 0; i < grid.duration; i += stride) {
      const date = new Date((this.left + i) * 1000);
      const hours = date.getHours();
      const prefix = i ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ';
      const text =
        prefix + (hours % 12 || 12) + ':' + String(date.getMinutes()).padStart(2, '0') + (hours >= 12 ? ' pm' : ' am');
      box(header, column + i * ratio, 0, stride * ratio, bar, text).style.paddingLeft = grid.timelabeloffset + 'px';
    }
    const body = box(root, 0, 0, width, rows * height);
    body.style.backgroundColor = '#000';
    // Scroll channel names with the schedules only on vertical movement.
    // Include the outgoing strip during motion so no blank edge slides in.
    const track = box(body, 0, 0, width, rows * height);
    track.style.overflow = 'visible';
    const active = this.current();
    const dy = grid.skipfocusanimations ? 0 : delta;
    const dx = grid.skipfocusanimations ? 0 : Math.max(-grid.duration, Math.min(seconds, grid.duration));
    const begin = this.left - Math.max(0, dx);
    const finish = this.left + grid.duration - Math.min(0, dx);
    const slide = (node: HTMLElement, x: number, y: number) =>
      node.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }], {
        duration: 180,
        easing: 'ease-out',
      });
    for (let r = Math.min(0, -dy); r < rows + Math.max(0, -dy); r++) {
      const channel = this.channels[(this.row + r + this.channels.length) % this.channels.length];
      const line = box(track, 0, r * height, width, height);
      box(line, 0, 0, column, height, channel.title).style.textAlign = 'center';
      const crop = box(line, column, 0, width - column, height);
      const slots = box(crop, (begin - this.left) * ratio, 0, (finish - begin) * ratio, height);
      for (const slot of channel.slots) {
        if (slot.start >= finish) break;
        if (slot.end <= begin) continue;
        const x = Math.max(0, (slot.start - begin) * ratio);
        const end = (Math.min(finish, slot.end) - begin) * ratio;
        const cell = box(slots, x, 0, end - x, height, slot.title);
        cell.classList.add('hs-guide-program');
        cell.style.paddingLeft = grid.programhorizmargin + 'px';
        if (this.isFocused && grid.drawfocusfeedback && !r && slot === active) cell.dataset.focused = 'true';
      }
      if (dx) slide(slots, dx * ratio, 0);
    }
    if (dy) slide(track, 0, dy * height);
    if (dx || dy) {
      // Drop the outgoing row and reclip labels at the new left edge.
      const animation = track.getAnimations({ subtree: true })[0];
      if (animation)
        animation.onfinish = () => {
          if (root.contains(track)) this.paint();
        };
    }
    this.overlay = grid.showpasttimescreen ? box(body, column, 0, 0, rows * height) : undefined;
    if (this.overlay) this.overlay.style.backgroundColor = '#fff2';
    this.line = box(body, 0, 0, grid.nowbarwidth, rows * height);
    this.line.classList.add('hs-guide-now');
    this.updateTime();
    if (rows > 2)
      box(body, 0, (rows - 2) * height, width, 2 * height).style.background = 'linear-gradient(transparent, #000b)';
  }
}
