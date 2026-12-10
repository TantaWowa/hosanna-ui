import {CANVAS_WIDTH, roleColors} from './theme.mjs';

export function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function safeId(value) {
  return String(value).replace(/[^A-Za-z0-9_-]/g, '-');
}

export function asLines(value) {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  if (value === undefined || value === null || value === '') {
    return [];
  }
  return [String(value)];
}

export function wrapLines(value, maxCharacters) {
  const wrapped = [];
  for (const sourceLine of asLines(value)) {
    const words = sourceLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      wrapped.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (current && candidate.length > maxCharacters) {
        wrapped.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) {
      wrapped.push(current);
    }
  }
  return wrapped;
}

export function textLines({
  lines,
  x,
  y,
  lineHeight = 22,
  className = 'body',
  anchor = 'start',
}) {
  return asLines(lines)
    .map(
      (line, index) =>
        `<text class="${className}" x="${x}" y="${y + index * lineHeight}" text-anchor="${anchor}">${escapeXml(line)}</text>`,
    )
    .join('\n');
}

export function card({
  theme,
  x,
  y,
  width,
  height,
  title,
  lines = [],
  role = 'neutral',
  badge,
  compact = false,
}) {
  const colors = roleColors(theme, role);
  const titleY = y + (compact ? 29 : 36);
  const titleLines = wrapLines(title, Math.max(12, Math.floor((width - 54) / (compact ? 9 : 10.5))));
  const bodyLines = wrapLines(
    lines,
    Math.max(14, Math.floor((width - 44) / (compact ? 7.8 : 8.8))),
  );
  const titleLineHeight = compact ? 20 : 23;
  const bodyY = titleY + titleLines.length * titleLineHeight + (compact ? 8 : 10);
  const badgeMarkup = badge
    ? `<text class="eyebrow" x="${x + width - 18}" y="${titleY}" text-anchor="end">${escapeXml(badge)}</text>`
    : '';

  return `
    <g>
      <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="16" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="2"/>
      <rect x="${x}" y="${y}" width="7" height="${height}" rx="3.5" fill="${colors.accent}"/>
      ${textLines({
        lines: titleLines,
        x: x + 22,
        y: titleY,
        lineHeight: titleLineHeight,
        className: compact ? 'card-title-small' : 'card-title',
      })}
      ${badgeMarkup}
      ${textLines({
        lines: bodyLines,
        x: x + 22,
        y: bodyY,
        lineHeight: compact ? 20 : 23,
        className: compact ? 'body-small' : 'body',
      })}
    </g>`;
}

export function callout({theme, x, y, width, text, role = 'info'}) {
  const colors = roleColors(theme, role);
  const lines = wrapLines(text, Math.max(24, Math.floor((width - 56) / 7.8)));
  const height = 32 + lines.length * 21;
  return {
    height,
    markup: `
      <g>
        <rect x="${x}" y="${y}" width="${width}" height="${height}" rx="14" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="1.5"/>
        <circle cx="${x + 20}" cy="${y + 23}" r="5" fill="${colors.accent}"/>
        ${textLines({lines, x: x + 36, y: y + 28, lineHeight: 21, className: 'body-small'})}
      </g>`,
  };
}

export function arrowPath({
  theme,
  id,
  d,
  label,
  labelX,
  labelY,
  dashed = false,
  role = 'neutral',
}) {
  const colors = roleColors(theme, role);
  return `
    <path d="${d}" fill="none" stroke="${colors.accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" ${dashed ? 'stroke-dasharray="8 7"' : ''} marker-end="url(#${safeId(id)}-arrow-${role})"/>
    ${
      label
        ? `<text class="edge-label" x="${labelX}" y="${labelY}" text-anchor="middle">${escapeXml(label)}</text>`
        : ''
    }`;
}

export function svgDocument({spec, theme, height, content}) {
  const diagramId = safeId(spec.id);
  const metadata = {
    id: spec.id,
    output: spec.output,
    renderer: spec.renderer ?? spec.kind,
    docs: spec.docs,
    sources: spec.sources,
    reviewedBy: spec.reviewedBy,
    lastVerified: spec.lastVerified,
    sourceVersion: spec.sourceVersion,
  };
  const markerRoles = ['neutral', 'primary', 'secondary', 'info', 'success', 'warning', 'danger'];
  const markers = markerRoles
    .map((role) => {
      const colors = roleColors(theme, role);
      return `<marker id="${diagramId}-arrow-${role}" viewBox="0 0 10 10" refX="8.6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${colors.accent}"/></marker>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${height}" role="img" aria-labelledby="${diagramId}-title ${diagramId}-desc">
  <title id="${diagramId}-title">${escapeXml(spec.title)}</title>
  <desc id="${diagramId}-desc">${escapeXml(spec.description)}</desc>
  <metadata>${escapeXml(JSON.stringify(metadata))}</metadata>
  <defs>
    ${markers}
    <filter id="${diagramId}-shadow" x="-20%" y="-20%" width="140%" height="160%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="${theme.shadow}"/>
    </filter>
    <style>
      text{font-family:Sora,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;fill:${theme.text}}
      .diagram-title{font-size:30px;font-weight:700}
      .diagram-title-compact{font-size:24px;font-weight:700}
      .diagram-kicker{font-size:13px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;fill:${theme.primary}}
      .card-title{font-size:20px;font-weight:700}
      .card-title-small{font-size:17px;font-weight:700}
      .body{font-size:16px;font-weight:400;fill:${theme.muted}}
      .body-small{font-size:14px;font-weight:400;fill:${theme.muted}}
      .eyebrow{font-size:12px;font-weight:700;letter-spacing:1px;fill:${theme.quiet}}
      .edge-label{font-size:13px;font-weight:600;fill:${theme.muted}}
      .lane-title{font-size:17px;font-weight:700}
      .mono{font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,Consolas,monospace;font-size:15px;font-weight:500;fill:${theme.text}}
    </style>
  </defs>
  <rect width="${CANVAS_WIDTH}" height="${height}" rx="22" fill="${theme.background}"/>
  <rect x="1" y="1" width="${CANVAS_WIDTH - 2}" height="${height - 2}" rx="21" fill="none" stroke="${theme.line}" stroke-width="2"/>
  <text class="diagram-kicker" x="48" y="42">HOSANNA UI · ${escapeXml(spec.category ?? 'ARCHITECTURE')}</text>
  <text class="${spec.title.length > 58 ? 'diagram-title-compact' : 'diagram-title'}" x="48" y="79">${escapeXml(spec.title)}</text>
  ${content}
</svg>
`;
}
