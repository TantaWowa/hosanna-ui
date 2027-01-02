import { WebRoScreen } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoScreen';
import { WebRoBitmap } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoBitmap';
import { WebRoRegion } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoRegion';
import { WebRoCompositor } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoCompositor';
import { WebRoSprite } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoSprite';
import { WebRoFont } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoFont';
import { WebRoMessagePort as BridgeMessagePort } from '@hs-src/hosanna-bridge-targets/web/brs/WebRoMessagePort';

export { WebRoBitmap, WebRoRegion, WebRoScreen, WebRoCompositor, WebRoFont };
import { VirtualBrsComponent } from '../brs/VirtualBrsComponent';
import { WebRoAppInfo } from '../brs/WebRoAppInfo';
import { WebRoHdmiStatus } from '../brs/WebRoHdmiStatus';
import { WebRoInputEvent } from '../brs/WebRoInputEvent';
import { WebRoByteArray } from '../brs/WebRoByteArray';
import { WebRoUniversalControlEvent } from '../brs/WebRoUniversalControlEvent';

// A timed wait may resume a frame after its deadline. Remember when the
// empty queue became readable so that an on-time event still wins.
export class WebRoMessagePort extends BridgeMessagePort {
  pushMessage(message) {
    if (this.PeekMessage() === null) this.readyAt = performance.now();
    super.pushMessage(message);
  }
}

// An invalid or non-port argument detaches a previous port.
export function portBinding() {
  let port;
  return {
    setmessageport(value) {
      port = value instanceof WebRoMessagePort ? value : undefined;
    },
    getmessageport: () => port,
  };
}

// Keep the emulator's native prototypes intact. Only BRS calls use these aliases.
const methods = new Map();
for (const cls of [
  WebRoAppInfo,
  WebRoHdmiStatus,
  WebRoInputEvent,
  WebRoScreen,
  WebRoBitmap,
  WebRoRegion,
  WebRoCompositor,
  WebRoSprite,
  WebRoFont,
  WebRoMessagePort,
  WebRoUniversalControlEvent,
]) {
  const table = Object.create(null);
  for (let proto = cls.prototype; proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      const fn = Object.getOwnPropertyDescriptor(proto, key).value;
      if (/^[A-Z]/.test(key) && typeof fn === 'function') table[key.toLowerCase()] ??= fn;
    }
  }
  methods.set(cls, table);
}
// GetPng returns a bridge byte array. Its normal hex encoder requires
// Node's Buffer, which is absent from a browser preview.
methods.set(WebRoByteArray, {
  count: WebRoByteArray.prototype.Count,
  tohexstring() {
    return Array.from({ length: this.Count() }, (_, i) => this.GetEntry(i).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  },
});
export function hasComponentMethod(object, name) {
  return Object.hasOwn(methods.get(object.constructor) ?? {}, name);
}
export function invokeComponent(object, name, args) {
  const fn = methods.get(object.constructor)?.[name];
  if (!fn) throw Error('Unsupported ' + object.type + '.' + name);
  return fn.apply(object, args) ?? undefined;
}
export function componentType(x) {
  return x instanceof VirtualBrsComponent ? (x instanceof WebRoByteArray ? 'roByteArray' : x.type) : undefined;
}
const reg = methods.get(WebRoRegion);
Object.assign(reg, {
  getbitmap: WebRoRegion.prototype.getBitmap,
  getx() {
    return this.getSourceRect().x;
  },
  gety() {
    return this.getSourceRect().y;
  },
  getpretranslationx() {
    return this.GetPretranslation().x;
  },
  getpretranslationy() {
    return this.GetPretranslation().y;
  },
  setscalemode(n) {
    this.smooth = n;
  },
  getscalemode() {
    return this.smooth ?? 0;
  },
  setalphaenable(v) {
    this.alpha = v;
  },
  getalphaenable() {
    return this.alpha ?? false;
  },
  finish() {},
});
function surface(dest) {
  return dest instanceof WebRoRegion ? dest.getBitmap() : dest;
}
function context(dest) {
  const target = surface(dest);
  return target instanceof WebRoScreen ? target.getDrawContext() : target.getCanvas().getContext('2d');
}
function clip(dest, ctx) {
  if (dest instanceof WebRoRegion) {
    const { sx, sy, sw, sh } = dest.getDrawSource();
    ctx.translate(sx, sy);
    ctx.beginPath();
    ctx.rect(0, 0, sw, sh);
    ctx.clip();
  }
}
const css = c =>
  'rgba(' + (c >>> 24) + ',' + ((c >>> 16) & 255) + ',' + ((c >>> 8) & 255) + ',' + (c & 255) / 255 + ')';
// Keep limited variants for immutable textures. A dynamic bitmap may be
// reused as scratch space, so any write to it invalidates all its regions.
const versions = new WeakMap();
function touch(target) {
  const bmp = surface(target);
  if (bmp instanceof WebRoBitmap) versions.set(bmp, (versions.get(bmp) ?? 0) + 1);
}
const tintCache = new WeakMap();
const raw = new WeakMap();
function pixels(image) {
  let rgba = raw.get(image);
  if (!rgba) {
    const c = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
    c.drawImage(image, 0, 0);
    rgba = c.getImageData(0, 0, image.width, image.height).data;
    raw.set(image, rgba);
  }
  return rgba;
}
function multiplyRegion(buf, s, rgb) {
  const source = pixels(s.image);
  const context = buf.getContext('2d', { willReadFrequently: true });
  const result = context.createImageData(s.sw, s.sh);
  const out = result.data;
  const r = (rgb >>> 24) / 255,
    g = ((rgb >>> 16) & 255) / 255,
    b = ((rgb >>> 8) & 255) / 255;
  for (let y = 0, j = 0; y < s.sh; y++) {
    let i = ((s.sy + y) * s.image.width + s.sx) * 4;
    for (let x = 0; x < s.sw; x++, i += 4, j += 4) {
      out[j] = source[i] * r;
      out[j + 1] = source[i + 1] * g;
      out[j + 2] = source[i + 2] * b;
      out[j + 3] = source[i + 3];
    }
  }
  context.putImageData(result, 0, 0);
  return buf;
}
function tinted(source, s, rgb) {
  const bmp = surface(source),
    version = versions.get(bmp) ?? 0;
  let data = tintCache.get(s.image);
  if (!data) {
    data = new Map();
    tintCache.set(s.image, data);
  }
  const key = [s.sx, s.sy, s.sw, s.sh, rgb].join(':');
  let item = data.get(key);
  if (item?.version === version) return item.buf;
  if (!item) {
    const buf = new OffscreenCanvas(s.sw, s.sh);
    if (data.size >= Math.min(512, Math.max(3, Math.floor(2000000 / (s.sw * s.sh)))))
      data.delete(data.keys().next().value);
    item = { buf };
    data.set(key, item);
  }
  item.version = version;
  const buf = item.buf;

  if (s.image instanceof ImageBitmap) return multiplyRegion(buf, s, rgb);
  const c = buf.getContext('2d');
  c.globalCompositeOperation = 'copy';
  c.drawImage(s.image, s.sx, s.sy, s.sw, s.sh, 0, 0, s.sw, s.sh);
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = css(rgb);
  c.fillRect(0, 0, s.sw, s.sh);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(s.image, s.sx, s.sy, s.sw, s.sh, 0, 0, s.sw, s.sh);
  return buf;
}
function transform(x, y, theta, xs, ys, source, color = -1) {
  if (!source || !xs || !ys) return false;
  const s = source.getDrawSource();
  if (!s.sw || !s.sh) return false;
  touch(this);
  const ctx = context(this);
  const dx = Math.trunc(x),
    dy = Math.trunc(y),
    alpha = (color & 255) / 255;
  const white = color >>> 8 === 0xffffff;
  if (!theta && white && alpha === 1 && !(this instanceof WebRoRegion)) {
    ctx.imageSmoothingEnabled = !!source.smooth;
    return this.DrawScaledObject(dx, dy, xs, ys, source);
  }
  ctx.save();
  clip(this, ctx);
  ctx.translate(dx, dy);
  if (theta) ctx.rotate((-theta * Math.PI) / 180);
  ctx.scale(xs, ys);
  const bx = s.dx || 0,
    by = s.dy || 0;
  ctx.imageSmoothingEnabled = !!source.smooth;
  if (!(this instanceof WebRoRegion ? this.alpha : this.GetAlphaEnable())) ctx.clearRect(bx, by, s.sw, s.sh);
  ctx.globalAlpha = alpha;
  if (white) ctx.drawImage(s.image, s.sx, s.sy, s.sw, s.sh, bx, by, s.sw, s.sh);
  else {
    ctx.drawImage(tinted(source, s, color | 255), bx, by);
  }
  ctx.restore();
  return true;
}
for (const p of [methods.get(WebRoBitmap), reg, methods.get(WebRoScreen)])
  Object.assign(p, {
    drawtransformedobject: transform,
    drawrotatedobject(x, y, t, s, c) {
      return transform.call(this, x, y, t, 1, 1, s, c);
    },
    drawobject(x, y, s, c) {
      return transform.call(this, x, y, 0, 1, 1, s, c);
    },
    drawscaledobject(x, y, xs, ys, s, c) {
      return transform.call(this, x, y, 0, xs, ys, s, c);
    },
    drawpoint(x, y, size, color) {
      // On Roku Ultra, a half-pixel tie takes the even width and odd height.
      const side = Math.max(1, Math.min(100, size));
      const rounded = Math.round(side);
      const tie = side % 1 === 0.5;
      const w = tie && rounded % 2 === 1 ? rounded - 1 : rounded;
      const h = tie && rounded % 2 === 0 ? rounded - 1 : rounded;
      return p.drawrect.call(this, Math.trunc(x) - Math.floor(w / 2), Math.trunc(y) - Math.floor(h / 2), w, h, color);
    },
    drawline(x, y, u, v, color) {
      touch(this);
      const ctx = context(this);
      ctx.save();
      clip(this, ctx);
      ctx.strokeStyle = css(color);
      ctx.beginPath();
      ctx.moveTo(Math.trunc(x) + 0.5, Math.trunc(y) + 0.5);
      ctx.lineTo(Math.trunc(u) + 0.5, Math.trunc(v) + 0.5);
      ctx.stroke();
      ctx.restore();
      return true;
    },
    drawrect(x, y, w, h, c) {
      touch(this);
      if (!(this instanceof WebRoRegion))
        return this.DrawRect(Math.trunc(x), Math.trunc(y), Math.trunc(w), Math.trunc(h), c);
      const ctx = context(this);
      ctx.save();
      clip(this, ctx);
      if (!this.alpha) ctx.clearRect(x, y, w, h);
      ctx.fillStyle = css(c);
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      return true;
    },
  });
reg.clear = function (c = 0) {
  touch(this);
  const ctx = context(this),
    s = this.getDrawSource();
  ctx.clearRect(s.sx, s.sy, s.sw, s.sh);
  if (c & 255) {
    ctx.fillStyle = css(c);
    ctx.fillRect(s.sx, s.sy, s.sw, s.sh);
  }
};
reg.drawtext = function (...args) {
  touch(this);
  const ctx = context(this);
  ctx.save();
  clip(this, ctx);
  this.getBitmap().DrawText(...args);
  ctx.restore();
  return true;
};
Object.assign(methods.get(WebRoUniversalControlEvent), {
  getchar: () => 0,
  getremoteid: () => 'IR:0',
});
// An app can busy-poll GetMessage() for seconds between frame swaps. Give
// input and rendering a turn after repeated empty reads in the same slice.
// A normal poll is still synchronous, including calls from SG callbacks.
let emptyPollsLeft = Infinity;
let taskDeadline = Infinity;
export function resumeScript(program, mode) {
  const previous = emptyPollsLeft;
  const deadline = taskDeadline;
  emptyPollsLeft = mode === 'callback' ? Infinity : 16;
  taskDeadline = mode === 'task' ? performance.now() + 4 : Infinity;
  try {
    return program.next();
  } finally {
    emptyPollsLeft = previous;
    taskDeadline = deadline;
  }
}
// A deep burst can otherwise monopolize the UI even though it calls wait().
export function taskSliceExpired() {
  return taskDeadline !== Infinity && performance.now() >= taskDeadline;
}
function* pollNextFrame(port, read) {
  yield;
  return read.call(port) ?? undefined;
}
for (const method of ['GetMessage', 'PeekMessage']) {
  const read = WebRoMessagePort.prototype[method];
  methods.get(WebRoMessagePort)[method.toLowerCase()] = function () {
    if (taskSliceExpired() || (this.PeekMessage() === null && --emptyPollsLeft === 0)) return pollNextFrame(this, read);
    return read.call(this) ?? undefined;
  };
}
methods.get(WebRoScreen).swapbuffers = function* () {
  yield this;
};
methods.get(WebRoBitmap).clear = function (...args) {
  touch(this);
  return this.Clear(...args);
};
methods.get(WebRoBitmap).drawtext = function (...args) {
  touch(this);
  return this.DrawText(...args);
};
