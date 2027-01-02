import type { WebSGLabel } from './WebSGLabel';
import { updateOpacity } from './WebSGGroup';
import type { FontMetrics } from './fontMetrics';
import type { labelLayout } from './textLayout';

function align(value: string) {
  return value === 'center' ? 'center' : value === 'bottom' || value === 'right' ? 'flex-end' : 'flex-start';
}

export function paintLine(text: string, font: FontMetrics, y = 0, scale = 1) {
  const line = document.createElement('span');
  line.style.cssText = 'position:relative;display:block;white-space:pre;flex:none';
  line.style.top = (y + font.offset) * scale + 'px';
  line.style.lineHeight = font.height * scale + 'px';
  if (text) {
    const run = font.listRun(text);
    if (run) {
      // Anchor one text run to the same inline baseline as ordinary text.
      // The 1px viewport keeps the line box intact, including descenders.
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.style.cssText = 'vertical-align:baseline;overflow:visible;pointer-events:none';
      svg.setAttribute('role', 'presentation');
      svg.setAttribute('width', String(run.width));
      svg.setAttribute('height', '1');
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('fill', 'currentColor');
      label.setAttribute('x', run.origins.join(' '));
      label.setAttribute('y', '1');
      label.textContent = text;
      svg.appendChild(label);
      line.appendChild(svg);
      return line;
    }
    const spacing = (font.width(text) - font.measure(text)) / Array.from(text).length;
    line.style.letterSpacing = spacing * scale + 'px';
    line.textContent = text;
  }
  return line;
}

export function paintBox(node: WebSGLabel, width: number, height: number, font?: FontMetrics) {
  const style = node.div!.style;
  style.display = 'flex';
  style.flexDirection = 'column';
  style.alignItems = align(node.horizAlign);
  style.justifyContent = align(node.vertAlign);
  style.width = width + 'px';
  style.height = height + 'px';
  style.color = node.color;
  if (font) style.font = font.css;
  style.overflow = node.displayPartialLines ? 'hidden' : 'visible';
  node[updateOpacity]();
  style.visibility = node.visible ? 'visible' : 'hidden';
}

// A child can mount while a Label is waiting for its face. Only the
// text and line spans belong to this painter. Keep SG child divs attached.
export function replaceLabelText(node: WebSGLabel, ...content: (HTMLElement | string)[]) {
  const div = node.div!;
  if (!node.children.length) {
    div.replaceChildren(...content);
    return;
  }
  for (const child of Array.from(div.childNodes)) {
    if (child.nodeName === 'SPAN' || child.nodeName === '#text') child.remove();
  }
  div.prepend(...content);
}

// Both hosts paint the exact rows and line pitch chosen in design units.
// Only the JS bridge may require a second scale for the backing DOM.
export function paintRows(node: WebSGLabel, layout: ReturnType<typeof labelLayout>, font: FontMetrics, scale = 1) {
  paintBox(node, layout.width * scale, layout.height * scale, font);
  const div = node.div!;
  if (scale !== 1) div.style.fontSize = font.size * scale + 'px';
  const gap = (layout.pitch - font.height) * scale;
  div.style.rowGap = Math.max(0, gap) + 'px';
  replaceLabelText(
    node,
    ...layout.lines.map((line, index) => {
      const span = paintLine(line, font, 0, scale);
      // CSS gaps cannot overlap adjacent rows, whereas SceneGraph allows negative spacing.
      if (index && gap < 0) span.style.marginTop = gap + 'px';
      return span;
    })
  );
}
