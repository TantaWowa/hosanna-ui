import {CANVAS_WIDTH, roleColors} from './theme.mjs';
import {
  arrowPath,
  asLines,
  callout,
  card,
  escapeXml,
  safeId,
  svgDocument,
  textLines,
} from './primitives.mjs';

const PAGE_X = 48;
const CONTENT_TOP = 112;
const CONTENT_WIDTH = CANVAS_WIDTH - PAGE_X * 2;

function renderNotes(spec, theme, startY) {
  if (!spec.notes?.length) {
    return {height: 0, markup: ''};
  }

  let y = startY;
  const markup = [];
  for (const note of spec.notes) {
    const rendered = callout({
      theme,
      x: PAGE_X,
      y,
      width: CONTENT_WIDTH,
      text: note.text ?? note,
      role: note.role ?? 'info',
    });
    markup.push(rendered.markup);
    y += rendered.height + 12;
  }

  return {height: y - startY, markup: markup.join('\n')};
}

function renderFlow(spec, theme) {
  const stages = spec.stages ?? [];
  const columnCount = Math.max(1, Math.min(spec.columns ?? 4, stages.length || 1));
  const gapX = 24;
  const gapY = 72;
  const cardWidth = (CONTENT_WIDTH - gapX * (columnCount - 1)) / columnCount;
  const maxLineCount = Math.max(1, ...stages.map((stage) => asLines(stage.lines).length));
  const cardHeight = Math.max(spec.cardHeight ?? 190, 106 + maxLineCount * 23);
  const rowCount = Math.max(1, Math.ceil(stages.length / columnCount));
  const positions = stages.map((stage, index) => {
    const row = Math.floor(index / columnCount);
    const column = index % columnCount;
    return {
      stage,
      index,
      x: PAGE_X + column * (cardWidth + gapX),
      y: CONTENT_TOP + row * (cardHeight + gapY),
      width: cardWidth,
      height: cardHeight,
      row,
      column,
    };
  });

  const connectors = [];
  for (let index = 1; index < positions.length; index += 1) {
    const previous = positions[index - 1];
    const current = positions[index];
    if (previous.row === current.row) {
      const startX = previous.x + previous.width;
      const endX = current.x;
      const centerY = previous.y + previous.height / 2;
      connectors.push(
        arrowPath({
          theme,
          id: spec.id,
          d: `M${startX + 5} ${centerY} H${endX - 8}`,
          label: current.stage.edgeLabel,
          labelX: (startX + endX) / 2,
          labelY: centerY - 12,
          role: current.stage.edgeRole ?? 'neutral',
          dashed: current.stage.edgeStyle === 'dashed',
        }),
      );
    } else {
      const startX = previous.x + previous.width / 2;
      const startY = previous.y + previous.height;
      const endX = current.x + current.width / 2;
      const endY = current.y;
      const bendY = startY + gapY / 2;
      connectors.push(
        arrowPath({
          theme,
          id: spec.id,
          d: `M${startX} ${startY + 5} V${bendY} H${endX} V${endY - 8}`,
          label: current.stage.edgeLabel,
          labelX: (startX + endX) / 2,
          labelY: bendY - 10,
          role: current.stage.edgeRole ?? 'neutral',
          dashed: current.stage.edgeStyle === 'dashed',
        }),
      );
    }
  }

  const cards = positions
    .map(({stage, index, x, y, width, height}) =>
      card({
        theme,
        x,
        y,
        width,
        height,
        title: stage.title,
        lines: stage.lines,
        role: stage.role,
        badge: stage.badge,
      }),
    )
    .join('\n');

  const contentBottom = CONTENT_TOP + rowCount * cardHeight + (rowCount - 1) * gapY;
  const notes = renderNotes(spec, theme, contentBottom + 28);
  const height = contentBottom + notes.height + 40;
  return svgDocument({
    spec,
    theme,
    height,
    content: `${connectors.join('\n')}\n${cards}\n${notes.markup}`,
  });
}

function renderLanes(spec, theme) {
  const lanes = spec.lanes ?? [];
  const laneLabelWidth = 190;
  const gapX = 18;
  const laneGap = 20;
  const laneHeight = spec.laneHeight ?? 154;
  const maxSteps = Math.max(1, ...lanes.map((lane) => lane.steps?.length ?? 0));
  const stepsX = PAGE_X + laneLabelWidth + 24;
  const stepsWidth = CANVAS_WIDTH - PAGE_X - stepsX;
  const stepWidth = (stepsWidth - gapX * (maxSteps - 1)) / maxSteps;
  const markup = [];

  lanes.forEach((lane, laneIndex) => {
    const y = CONTENT_TOP + laneIndex * (laneHeight + laneGap);
    const laneColors = roleColors(theme, lane.role ?? 'neutral');
    markup.push(`
      <rect x="${PAGE_X}" y="${y}" width="${CONTENT_WIDTH}" height="${laneHeight}" rx="18" fill="${theme.surfaceRaised}" stroke="${theme.line}" stroke-width="1.5"/>
      <rect x="${PAGE_X}" y="${y}" width="${laneLabelWidth}" height="${laneHeight}" rx="18" fill="${laneColors.fill}"/>
      <rect x="${PAGE_X + laneLabelWidth - 18}" y="${y}" width="18" height="${laneHeight}" fill="${laneColors.fill}"/>
      <text class="lane-title" x="${PAGE_X + 22}" y="${y + 38}">${escapeXml(lane.title)}</text>
      ${textLines({
        lines: lane.lines,
        x: PAGE_X + 22,
        y: y + 66,
        lineHeight: 20,
        className: 'body-small',
      })}
    `);

    const positions = (lane.steps ?? []).map((step, stepIndex) => ({
      step,
      x: stepsX + stepIndex * (stepWidth + gapX),
      y: y + 16,
      width: stepWidth,
      height: laneHeight - 32,
    }));
    positions.forEach((position, stepIndex) => {
      markup.push(
        card({
          theme,
          ...position,
          title: position.step.title,
          lines: position.step.lines,
          role: position.step.role ?? lane.role,
          badge: position.step.badge,
          compact: true,
        }),
      );
      if (stepIndex > 0) {
        const previous = positions[stepIndex - 1];
        const centerY = y + laneHeight / 2;
        markup.push(
          arrowPath({
            theme,
            id: spec.id,
            d: `M${previous.x + previous.width + 4} ${centerY} H${position.x - 7}`,
            role: position.step.edgeRole ?? lane.role ?? 'neutral',
            dashed: position.step.edgeStyle === 'dashed',
          }),
        );
      }
    });
  });

  for (const bridge of spec.bridges ?? []) {
    const fromLane = lanes.findIndex((lane) => lane.id === bridge.fromLane);
    const toLane = lanes.findIndex((lane) => lane.id === bridge.toLane);
    if (fromLane < 0 || toLane < 0) {
      continue;
    }
    const x = stepsX + (bridge.afterStep ?? maxSteps - 1) * (stepWidth + gapX) + stepWidth / 2;
    const fromY = CONTENT_TOP + fromLane * (laneHeight + laneGap) + laneHeight;
    const toY = CONTENT_TOP + toLane * (laneHeight + laneGap);
    markup.push(
      arrowPath({
        theme,
        id: spec.id,
        d: `M${x} ${fromY + 3} V${toY - 7}`,
        label: bridge.label,
        labelX: x + 58,
        labelY: (fromY + toY) / 2,
        role: bridge.role ?? 'primary',
        dashed: bridge.dashed,
      }),
    );
  }

  const contentBottom =
    CONTENT_TOP + lanes.length * laneHeight + Math.max(0, lanes.length - 1) * laneGap;
  const notes = renderNotes(spec, theme, contentBottom + 28);
  const height = contentBottom + notes.height + 40;
  return svgDocument({
    spec,
    theme,
    height,
    content: `${markup.join('\n')}\n${notes.markup}`,
  });
}

const sequenceMessageStyles = {
  sync: {
    accessibleLabel: 'Synchronous call',
    dashed: false,
    openArrowhead: false,
  },
  async: {
    accessibleLabel: 'Asynchronous message',
    dashed: false,
    openArrowhead: true,
  },
  return: {
    accessibleLabel: 'Return message',
    dashed: true,
    openArrowhead: true,
  },
};

function renderSequenceMessage({
  spec,
  theme,
  message,
  d,
  endpointX,
  endpointY,
  direction,
  labelX,
  labelY,
}) {
  const requestedKind = message.kind ?? 'sync';
  const kind = sequenceMessageStyles[requestedKind] ? requestedKind : 'sync';
  const style = sequenceMessageStyles[kind];
  const role = message.role ?? (kind === 'return' ? 'neutral' : 'primary');
  const colors = roleColors(theme, role);
  const dashed = style.dashed ? 'stroke-dasharray="8 7"' : '';
  const markerEnd = style.openArrowhead
    ? ''
    : `marker-end="url(#${safeId(spec.id)}-arrow-${role})"`;
  const arrowheadLength = 10;
  const arrowheadRise = 5.5;
  const arrowheadBaseX = endpointX - direction * arrowheadLength;
  const arrowhead = style.openArrowhead
    ? `<path class="sequence-arrowhead sequence-arrowhead-open" d="M${arrowheadBaseX} ${endpointY - arrowheadRise} L${endpointX} ${endpointY} L${arrowheadBaseX} ${endpointY + arrowheadRise}" fill="none" stroke="${colors.accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : '';
  return `
    <g class="sequence-message sequence-message-${kind}" data-message-kind="${kind}">
      <path d="${d}" fill="none" stroke="${colors.accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" ${dashed} ${markerEnd}/>
      ${arrowhead}
      ${
        message.label
          ? `<text class="edge-label" x="${labelX}" y="${labelY}" text-anchor="middle">${escapeXml(message.label)}</text>`
          : ''
      }
    </g>`;
}

function renderSequence(spec, theme) {
  const participants = spec.participants ?? [];
  const messages = spec.messages ?? [];
  const participantTitles = new Map(
    participants.map((participant) => [participant.id, participant.title]),
  );
  const headerY = CONTENT_TOP;
  const participantGap = 20;
  const headerWidth = Math.min(
    190,
    (CONTENT_WIDTH - participantGap * Math.max(0, participants.length - 1)) /
      Math.max(1, participants.length),
  );
  const left = PAGE_X + headerWidth / 2;
  const right = CANVAS_WIDTH - PAGE_X - headerWidth / 2;
  const participantXs = new Map();
  const content = [];

  participants.forEach((participant, index) => {
    const fraction = participants.length === 1 ? 0.5 : index / (participants.length - 1);
    const x = left + (right - left) * fraction;
    participantXs.set(participant.id, x);
    const colors = roleColors(theme, participant.role ?? 'neutral');
    content.push(`
      <rect x="${x - headerWidth / 2}" y="${headerY}" width="${headerWidth}" height="64" rx="14" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="2"/>
      <text class="card-title-small" x="${x}" y="${headerY + 29}" text-anchor="middle">${escapeXml(participant.title)}</text>
      ${participant.subtitle ? `<text class="body-small" x="${x}" y="${headerY + 50}" text-anchor="middle">${escapeXml(participant.subtitle)}</text>` : ''}
    `);
  });

  const messageStartY = headerY + 104;
  const rowHeight = 50;
  const sequenceBottom = messageStartY + Math.max(1, messages.length) * rowHeight + 24;
  participants.forEach((participant) => {
    const x = participantXs.get(participant.id);
    content.push(
      `<line x1="${x}" y1="${headerY + 64}" x2="${x}" y2="${sequenceBottom}" stroke="${theme.lineStrong}" stroke-width="2" stroke-dasharray="6 7"/>`,
    );
  });

  messages.forEach((message, index) => {
    const y = messageStartY + index * rowHeight;
    const fromX = participantXs.get(message.from);
    const toX = participantXs.get(message.to);
    if (fromX === undefined || toX === undefined) {
      return;
    }
    if (fromX === toX) {
      content.push(
        renderSequenceMessage({
          spec,
          theme,
          message,
          d: `M${fromX} ${y} h64 v24 h-57`,
          endpointX: fromX + 7,
          endpointY: y + 24,
          direction: -1,
          labelX: fromX + 66,
          labelY: y - 8,
        }),
      );
    } else {
      const direction = toX > fromX ? 1 : -1;
      const endpointX = toX - direction * 8;
      content.push(
        renderSequenceMessage({
          spec,
          theme,
          message,
          d: `M${fromX + direction * 7} ${y} H${endpointX}`,
          endpointX,
          endpointY: y,
          direction,
          labelX: (fromX + toX) / 2,
          labelY: y - 9,
        }),
      );
    }
  });

  const notes = renderNotes(spec, theme, sequenceBottom + 18);
  const height = sequenceBottom + notes.height + 40;
  const transcript = messages
    .map((message) => {
      const requestedKind = message.kind ?? 'sync';
      const kind = sequenceMessageStyles[requestedKind] ? requestedKind : 'sync';
      const from = participantTitles.get(message.from) ?? message.from;
      const to = participantTitles.get(message.to) ?? message.to;
      const label = message.label ? `: ${message.label}` : '';
      return `${sequenceMessageStyles[kind].accessibleLabel} from ${from} to ${to}${label}`;
    })
    .join('. ');
  return svgDocument({
    spec: {
      ...spec,
      description: `${spec.description} Sequence notation uses solid lines with filled arrowheads for synchronous calls, solid lines with open arrowheads for asynchronous messages, and dashed lines with open arrowheads for returns. Message transcript: ${transcript}.`,
    },
    theme,
    height,
    content: `${content.join('\n')}\n${notes.markup}`,
  });
}

function renderHierarchy(spec, theme) {
  const levels = spec.levels ?? [];
  const levelGap = 74;
  const cardHeight = spec.cardHeight ?? 114;
  const positionById = new Map();
  const content = [];

  levels.forEach((level, levelIndex) => {
    const items = level.items ?? [];
    const gap = 22;
    const width = Math.min(
      spec.cardWidth ?? 255,
      (CONTENT_WIDTH - gap * Math.max(0, items.length - 1)) / Math.max(1, items.length),
    );
    const totalWidth = items.length * width + Math.max(0, items.length - 1) * gap;
    const startX = (CANVAS_WIDTH - totalWidth) / 2;
    const y = CONTENT_TOP + levelIndex * (cardHeight + levelGap);
    items.forEach((item, itemIndex) => {
      const x = startX + itemIndex * (width + gap);
      positionById.set(item.id, {x, y, width, height: cardHeight});
      content.push(
        card({
          theme,
          x,
          y,
          width,
          height: cardHeight,
          title: item.title,
          lines: item.lines,
          role: item.role ?? level.role,
          badge: item.badge,
          compact: true,
        }),
      );
    });
  });

  levels.forEach((level) => {
    for (const item of level.items ?? []) {
      const child = positionById.get(item.id);
      for (const parentId of asLines(item.parent)) {
        const parent = positionById.get(parentId);
        if (!parent || !child) {
          continue;
        }
        const startX = parent.x + parent.width / 2;
        const startY = parent.y + parent.height;
        const endX = child.x + child.width / 2;
        const endY = child.y;
        const bendY = (startY + endY) / 2;
        content.unshift(
          arrowPath({
            theme,
            id: spec.id,
            d: `M${startX} ${startY + 4} V${bendY} H${endX} V${endY - 8}`,
            label: item.edgeLabel,
            labelX: (startX + endX) / 2,
            labelY: bendY - 8,
            role: item.edgeRole ?? 'neutral',
            dashed: item.edgeStyle === 'dashed',
          }),
        );
      }
    }
  });

  const contentBottom =
    CONTENT_TOP + levels.length * cardHeight + Math.max(0, levels.length - 1) * levelGap;
  const notes = renderNotes(spec, theme, contentBottom + 28);
  const height = contentBottom + notes.height + 40;
  return svgDocument({
    spec,
    theme,
    height,
    content: `${content.join('\n')}\n${notes.markup}`,
  });
}

function renderMatrix(spec, theme) {
  const columns = spec.columns ?? [];
  const rows = spec.rows ?? [];
  const labelWidth = spec.labelWidth ?? 220;
  const tableX = PAGE_X;
  const tableY = CONTENT_TOP;
  const headerHeight = 66;
  const rowHeight = spec.rowHeight ?? 82;
  const cellWidth = (CONTENT_WIDTH - labelWidth) / Math.max(1, columns.length);
  const content = [];

  content.push(
    `<rect x="${tableX}" y="${tableY}" width="${CONTENT_WIDTH}" height="${headerHeight + rows.length * rowHeight}" rx="18" fill="${theme.surface}" stroke="${theme.line}" stroke-width="2"/>`,
  );
  content.push(
    `<rect x="${tableX}" y="${tableY}" width="${CONTENT_WIDTH}" height="${headerHeight}" rx="18" fill="${theme.surfaceRaised}"/>`,
  );
  content.push(
    `<rect x="${tableX}" y="${tableY + headerHeight - 18}" width="${CONTENT_WIDTH}" height="18" fill="${theme.surfaceRaised}"/>`,
  );

  columns.forEach((column, index) => {
    const x = tableX + labelWidth + index * cellWidth;
    content.push(
      `<text class="card-title-small" x="${x + cellWidth / 2}" y="${tableY + 40}" text-anchor="middle">${escapeXml(column.title ?? column)}</text>`,
    );
  });

  rows.forEach((row, rowIndex) => {
    const y = tableY + headerHeight + rowIndex * rowHeight;
    if (rowIndex > 0) {
      content.push(
        `<line x1="${tableX}" y1="${y}" x2="${tableX + CONTENT_WIDTH}" y2="${y}" stroke="${theme.line}" stroke-width="1.5"/>`,
      );
    }
    content.push(
      `<text class="card-title-small" x="${tableX + 20}" y="${y + 33}">${escapeXml(row.title)}</text>`,
    );
    content.push(
      textLines({
        lines: row.lines,
        x: tableX + 20,
        y: y + 56,
        lineHeight: 18,
        className: 'body-small',
      }),
    );
    (row.cells ?? []).forEach((cell, cellIndex) => {
      const x = tableX + labelWidth + cellIndex * cellWidth;
      const colors = roleColors(theme, cell.role ?? 'neutral');
      content.push(
        `<rect x="${x + 9}" y="${y + 10}" width="${cellWidth - 18}" height="${rowHeight - 20}" rx="11" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="1.2"/>`,
      );
      content.push(
        textLines({
          lines: cell.lines ?? cell,
          x: x + cellWidth / 2,
          y: y + 34,
          lineHeight: 20,
          className: 'body-small',
          anchor: 'middle',
        }),
      );
    });
  });

  const contentBottom = tableY + headerHeight + rows.length * rowHeight;
  const notes = renderNotes(spec, theme, contentBottom + 28);
  const height = contentBottom + notes.height + 40;
  return svgDocument({
    spec,
    theme,
    height,
    content: `${content.join('\n')}\n${notes.markup}`,
  });
}

export function constraintGeometry(operation, panel, {expanded = false} = {}) {
  const expansionScale = expanded ? 1.08 : 1;
  const baseTargetWidth = panel.width - 140;
  const baseTargetHeight = panel.height - 130;
  const target = {
    x: panel.x + 70,
    y: panel.y + 80,
    width: baseTargetWidth * expansionScale,
    height: baseTargetHeight * expansionScale,
  };
  const source = {
    x: target.x + baseTargetWidth * 0.56,
    y: target.y + baseTargetHeight * 0.18,
    width: baseTargetWidth * 0.26,
    height: baseTargetHeight * 0.34,
  };
  let result = {
    x: target.x + 22,
    y: target.y + 24,
    width: baseTargetWidth * 0.32,
    height: baseTargetHeight * 0.28,
  };

  if (operation === 'fill-x') {
    result = {
      x: target.x + 24,
      y: target.y + baseTargetHeight * 0.58,
      width: target.width - 48,
      height: 54,
    };
  } else if (operation === 'fill-y') {
    result = {
      x: target.x + baseTargetWidth * 0.18,
      y: target.y + 22,
      width: 74,
      height: target.height - 44,
    };
  } else if (operation === 'inset') {
    result = {
      x: target.x + 36,
      y: target.y + 30,
      width: target.width - 72,
      height: target.height - 60,
    };
  } else if (operation === 'match-size') {
    result = {
      x: target.x + 22,
      y: target.y + baseTargetHeight * 0.62,
      width: source.width,
      height: source.height,
    };
  } else if (operation === 'match-frame') {
    result = {...source};
  } else if (operation === 'aspect-ratio') {
    result = {
      x: target.x + 28,
      y: target.y + baseTargetHeight * 0.46,
      width: target.width * 0.48,
      height: target.width * 0.27,
    };
  }

  return {target, source, result};
}

function renderConstraint(spec, theme) {
  const panels = [
    {x: PAGE_X, y: CONTENT_TOP, width: 536, height: 340, title: 'Compact cell'},
    {x: 616, y: CONTENT_TOP, width: 536, height: 340, title: 'Expanded cell'},
  ];
  const content = [];
  const targetColors = roleColors(theme, 'info');
  const sourceColors = roleColors(theme, 'warning');
  const resultColors = roleColors(theme, 'primary');
  const usesSourceFrame = ['match-size', 'match-frame'].includes(spec.operation);

  panels.forEach((panel, index) => {
    const geometry = constraintGeometry(spec.operation, panel, {expanded: index === 1});
    let sourceAndResult;
    if (spec.operation === 'match-frame') {
      sourceAndResult = `
        <rect x="${geometry.source.x}" y="${geometry.source.y}" width="${geometry.source.width}" height="${geometry.source.height}" rx="8" fill="${sourceColors.fill}" stroke="${sourceColors.stroke}" stroke-width="6" stroke-dasharray="8 6"/>
        <rect x="${geometry.result.x}" y="${geometry.result.y}" width="${geometry.result.width}" height="${geometry.result.height}" rx="8" fill="${resultColors.fill}" fill-opacity="0.72" stroke="${resultColors.stroke}" stroke-width="2"/>
        <text class="eyebrow" x="${geometry.result.x + geometry.result.width / 2}" y="${geometry.result.y + geometry.result.height / 2 + 5}" text-anchor="middle">SOURCE = RESULT</text>
      `;
    } else {
      sourceAndResult = `
        ${
          usesSourceFrame
            ? `<rect x="${geometry.source.x}" y="${geometry.source.y}" width="${geometry.source.width}" height="${geometry.source.height}" rx="8" fill="${sourceColors.fill}" stroke="${sourceColors.stroke}" stroke-width="2" stroke-dasharray="7 5"/>
        <text class="eyebrow" x="${geometry.source.x + geometry.source.width / 2}" y="${geometry.source.y + geometry.source.height / 2 + 5}" text-anchor="middle">SOURCE</text>`
            : ''
        }
        <rect x="${geometry.result.x}" y="${geometry.result.y}" width="${geometry.result.width}" height="${geometry.result.height}" rx="8" fill="${resultColors.fill}" stroke="${resultColors.stroke}" stroke-width="3"/>
        <text class="eyebrow" x="${geometry.result.x + geometry.result.width / 2}" y="${geometry.result.y + geometry.result.height / 2 + 5}" text-anchor="middle">RESULT</text>
      `;
    }
    content.push(`
      <rect x="${panel.x}" y="${panel.y}" width="${panel.width}" height="${panel.height}" rx="18" fill="${theme.surface}" stroke="${theme.line}" stroke-width="2"/>
      <text class="card-title-small" x="${panel.x + 22}" y="${panel.y + 34}">${escapeXml(panel.title)}</text>
      <rect x="${geometry.target.x}" y="${geometry.target.y}" width="${geometry.target.width}" height="${geometry.target.height}" rx="10" fill="${targetColors.fill}" stroke="${targetColors.stroke}" stroke-width="2"/>
      <text class="eyebrow" x="${geometry.target.x + 12}" y="${geometry.target.y + 22}">TARGET</text>
      ${sourceAndResult}
    `);
  });

  const legendY = 474;
  const legendItems = [
    ...(usesSourceFrame ? [{label: 'Source/reference frame', role: 'warning'}] : []),
    {label: 'Target/container frame', role: 'info'},
    {label: spec.resultLabel ?? 'Constrained result', role: 'primary'},
  ];
  const legendStep = legendItems.length === 2 ? 540 : 360;
  legendItems.forEach((item, index) => {
    const colors = roleColors(theme, item.role);
    const x = PAGE_X + index * legendStep;
    content.push(
      `<rect x="${x}" y="${legendY}" width="22" height="22" rx="5" fill="${colors.fill}" stroke="${colors.stroke}" stroke-width="2"/><text class="body-small" x="${x + 34}" y="${legendY + 17}">${escapeXml(item.label)}</text>`,
    );
  });
  if (spec.formula) {
    content.push(
      `<text class="mono" x="${PAGE_X}" y="${legendY + 60}">${escapeXml(spec.formula)}</text>`,
    );
  }

  const contentBottom = legendY + (spec.formula ? 82 : 44);
  const notes = renderNotes(spec, theme, contentBottom + 20);
  const height = contentBottom + notes.height + 36;
  return svgDocument({
    spec,
    theme,
    height,
    content: `${content.join('\n')}\n${notes.markup}`,
  });
}

export function renderDiagram(spec, theme) {
  const renderer = spec.renderer ?? spec.kind;
  if (renderer === 'flow') {
    return renderFlow(spec, theme);
  }
  if (renderer === 'lanes') {
    return renderLanes(spec, theme);
  }
  if (renderer === 'sequence') {
    return renderSequence(spec, theme);
  }
  if (renderer === 'hierarchy') {
    return renderHierarchy(spec, theme);
  }
  if (renderer === 'matrix') {
    return renderMatrix(spec, theme);
  }
  if (renderer === 'constraint') {
    return renderConstraint(spec, theme);
  }
  throw new Error(`Unknown renderer "${renderer}" for diagram "${spec.id}"`);
}
