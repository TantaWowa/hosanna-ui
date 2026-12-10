const diagramPathPattern =
  /^\/img\/diagrams\/([a-z0-9][a-z0-9/-]*)\.svg(?:[?#][^\s]*)?$/i;

/**
 * Find diagram images that Markdown or MDX will actually render.
 *
 * The scanner deliberately handles only static image destinations. Dynamic JSX
 * expressions cannot be reconciled with the manifest and should not be used for
 * generated documentation diagrams.
 */
export function scanDiagramReferences(source) {
  const searchable = maskNonRenderingSource(source);
  const definitions = parseReferenceDefinitions(searchable);
  const references = [
    ...scanMarkdownImages(searchable, definitions),
    ...scanMdxImages(searchable),
  ];

  return references
    .map((reference) => ({
      ...reference,
      line: lineNumberAt(source, reference.offset),
    }))
    .sort((left, right) => left.offset - right.offset);
}

function scanMarkdownImages(source, definitions) {
  const references = [];

  for (let offset = 0; offset < source.length - 1; offset += 1) {
    if (source[offset] !== '!' || source[offset + 1] !== '[' || isEscaped(source, offset)) {
      continue;
    }

    const alt = parseBracketed(source, offset + 1);
    if (!alt) {
      continue;
    }

    let cursor = skipMarkdownWhitespace(source, alt.end + 1);
    let target;
    let end = alt.end + 1;

    if (source[cursor] === '(') {
      const inlineTarget = parseParenthesizedTarget(source, cursor);
      if (inlineTarget) {
        target = parseDestinationAndTitle(inlineTarget.value);
        end = inlineTarget.end + 1;
      }
    } else if (source[cursor] === '[') {
      const label = parseBracketed(source, cursor);
      if (label) {
        const identifier = label.value.length > 0 ? label.value : alt.value;
        target = definitions.get(normaliseReferenceIdentifier(identifier));
        end = label.end + 1;
      }
    } else {
      target = definitions.get(normaliseReferenceIdentifier(alt.value));
    }

    const output = extractDiagramOutput(target?.destination);
    if (output) {
      references.push({
        alt: decodeMarkdownText(alt.value).trim(),
        kind: 'markdown',
        offset,
        output,
        title: target.title,
      });
    }

    offset = Math.max(offset, end - 1);
  }

  return references;
}

function parseReferenceDefinitions(source) {
  const definitions = new Map();
  const lineStarts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') {
      lineStarts.push(index + 1);
    }
  }

  for (let lineIndex = 0; lineIndex < lineStarts.length; lineIndex += 1) {
    const start = lineStarts[lineIndex];
    const lineEnd = source.indexOf('\n', start);
    const end = lineEnd === -1 ? source.length : lineEnd;
    const line = source.slice(start, end).replace(/\r$/, '');
    const indent = line.match(/^[ \t]*/)?.[0] ?? '';
    if (indent.includes('\t') || indent.length > 3 || line[indent.length] !== '[') {
      continue;
    }

    const label = parseBracketed(line, indent.length);
    if (!label || line[label.end + 1] !== ':') {
      continue;
    }

    let candidate = line.slice(label.end + 2);
    let target = parseDestinationAndTitle(candidate);
    for (
      let continuation = 1;
      continuation <= 2 && lineIndex + continuation < lineStarts.length;
      continuation += 1
    ) {
      const nextStart = lineStarts[lineIndex + continuation];
      const nextLineEnd = source.indexOf('\n', nextStart);
      const nextEnd = nextLineEnd === -1 ? source.length : nextLineEnd;
      const nextLine = source.slice(nextStart, nextEnd).replace(/\r$/, '');
      if (nextLine.trim().length === 0) {
        break;
      }
      candidate += `\n${nextLine}`;
      const continuedTarget = parseDestinationAndTitle(candidate);
      if (continuedTarget) {
        target = continuedTarget;
      }
      if (target?.title) {
        break;
      }
    }

    if (!target) {
      continue;
    }
    const identifier = normaliseReferenceIdentifier(label.value);
    if (identifier && !definitions.has(identifier)) {
      definitions.set(identifier, target);
    }
  }

  return definitions;
}

function parseDestinationAndTitle(value) {
  let cursor = skipMarkdownWhitespace(value, 0);
  if (cursor >= value.length) {
    return undefined;
  }

  let destination;
  if (value[cursor] === '<') {
    const close = findUnescaped(value, '>', cursor + 1);
    if (close === -1) {
      return undefined;
    }
    destination = value.slice(cursor + 1, close);
    cursor = close + 1;
  } else {
    const start = cursor;
    let parentheses = 0;
    while (cursor < value.length) {
      const character = value[cursor];
      if (character === '\\') {
        cursor += 2;
        continue;
      }
      if (/\s/.test(character) && parentheses === 0) {
        break;
      }
      if (character === '(') {
        parentheses += 1;
      } else if (character === ')' && parentheses > 0) {
        parentheses -= 1;
      }
      cursor += 1;
    }
    destination = value.slice(start, cursor);
  }

  if (!destination) {
    return undefined;
  }

  cursor = skipMarkdownWhitespace(value, cursor);
  let title;
  if (cursor < value.length) {
    const parsedTitle = parseTitle(value, cursor);
    if (!parsedTitle || value.slice(parsedTitle.end).trim().length > 0) {
      return undefined;
    }
    title = parsedTitle.value;
  }

  return {
    destination: decodeMarkdownText(destination),
    title: title === undefined ? undefined : decodeMarkdownText(title),
  };
}

function parseTitle(source, start) {
  const opener = source[start];
  const closer = opener === '(' ? ')' : opener;
  if (!['"', "'", '('].includes(opener)) {
    return undefined;
  }

  const end = findUnescaped(source, closer, start + 1);
  if (end === -1) {
    return undefined;
  }
  return {end: end + 1, value: source.slice(start + 1, end)};
}

function parseParenthesizedTarget(source, start) {
  let depth = 0;
  let quote;
  let angleDestination = false;

  for (let cursor = start; cursor < source.length; cursor += 1) {
    const character = source[cursor];
    if (character === '\\') {
      cursor += 1;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = undefined;
      }
      continue;
    }
    if (angleDestination) {
      if (character === '>') {
        angleDestination = false;
      }
      continue;
    }
    if (character === '<' && depth === 1) {
      angleDestination = true;
      continue;
    }
    if (['"', "'"].includes(character)) {
      quote = character;
      continue;
    }
    if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth -= 1;
      if (depth === 0) {
        return {end: cursor, value: source.slice(start + 1, cursor)};
      }
    }
  }

  return undefined;
}

function scanMdxImages(source) {
  const references = [];
  const tagPattern = /<img(?=[\s/>])/gi;

  for (const match of source.matchAll(tagPattern)) {
    const tagEnd = findTagEnd(source, match.index + match[0].length);
    if (tagEnd === -1) {
      continue;
    }
    const attributes = parseMdxAttributes(
      source.slice(match.index + match[0].length, tagEnd),
    );
    const output = extractDiagramOutput(attributes.get('src'));
    if (!output) {
      continue;
    }
    references.push({
      alt: decodeHtmlEntitiesOnce(attributes.get('alt') ?? '').trim(),
      kind: 'mdx',
      offset: match.index,
      output,
      title: decodeHtmlEntitiesOnce(attributes.get('title') ?? ''),
    });
  }

  return references;
}

function findTagEnd(source, start) {
  let quote;
  let braceDepth = 0;

  for (let cursor = start; cursor < source.length; cursor += 1) {
    const character = source[cursor];
    if (character === '\\' && (quote || braceDepth > 0)) {
      cursor += 1;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = undefined;
      }
      continue;
    }
    if (['"', "'", '`'].includes(character)) {
      quote = character;
      continue;
    }
    if (character === '{') {
      braceDepth += 1;
      continue;
    }
    if (character === '}' && braceDepth > 0) {
      braceDepth -= 1;
      continue;
    }
    if (character === '>' && braceDepth === 0) {
      return cursor;
    }
  }

  return -1;
}

function parseMdxAttributes(source) {
  const attributes = new Map();
  let cursor = 0;

  while (cursor < source.length) {
    cursor = skipSpacesAndSlashes(source, cursor);
    const nameMatch = /^[A-Za-z_:][A-Za-z0-9_.:-]*/.exec(source.slice(cursor));
    if (!nameMatch) {
      cursor += 1;
      continue;
    }

    const name = nameMatch[0].toLowerCase();
    cursor += nameMatch[0].length;
    cursor = skipSpaces(source, cursor);
    if (source[cursor] !== '=') {
      attributes.set(name, '');
      continue;
    }

    cursor = skipSpaces(source, cursor + 1);
    const parsed = parseMdxAttributeValue(source, cursor);
    if (!parsed) {
      continue;
    }
    cursor = parsed.end;
    if (parsed.value !== undefined) {
      attributes.set(name, parsed.value);
    }
  }

  return attributes;
}

function parseMdxAttributeValue(source, start) {
  const opener = source[start];
  if (['"', "'"].includes(opener)) {
    const end = findUnescaped(source, opener, start + 1);
    return end === -1
      ? undefined
      : {end: end + 1, value: source.slice(start + 1, end)};
  }

  if (opener === '{') {
    const expression = parseBalancedBraces(source, start);
    if (!expression) {
      return undefined;
    }
    const value = parseStaticStringExpression(expression.value);
    return {end: expression.end + 1, value};
  }

  const match = /^[^\s/>]+/.exec(source.slice(start));
  return match ? {end: start + match[0].length, value: match[0]} : undefined;
}

function parseBalancedBraces(source, start) {
  let depth = 0;
  let quote;

  for (let cursor = start; cursor < source.length; cursor += 1) {
    const character = source[cursor];
    if (character === '\\' && quote) {
      cursor += 1;
      continue;
    }
    if (quote) {
      if (character === quote) {
        quote = undefined;
      }
      continue;
    }
    if (['"', "'", '`'].includes(character)) {
      quote = character;
      continue;
    }
    if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        return {end: cursor, value: source.slice(start + 1, cursor)};
      }
    }
  }

  return undefined;
}

function parseStaticStringExpression(expression) {
  const value = expression.trim();
  const quote = value[0];
  if (
    value.length < 2 ||
    !['"', "'", '`'].includes(quote) ||
    value[value.length - 1] !== quote ||
    (quote === '`' && value.includes('${'))
  ) {
    return undefined;
  }
  return value.slice(1, -1).replace(/\\(['"`\\])/g, '$1');
}

function extractDiagramOutput(destination) {
  if (typeof destination !== 'string') {
    return undefined;
  }
  return diagramPathPattern.exec(decodeHtmlEntitiesOnce(destination).trim())?.[1];
}

function maskNonRenderingSource(source) {
  const characters = source.split('');
  maskFencedCode(source, characters);
  maskInlineIgnoredSyntax(characters);
  return characters.join('');
}

function maskFencedCode(source, characters) {
  const lines = source.matchAll(/^([ \t]{0,3})(`{3,}|~{3,})[^\r\n]*(?:\r?\n|$)/gm);
  let activeFence;

  for (const match of lines) {
    if (!activeFence) {
      activeFence = {
        character: match[2][0],
        length: match[2].length,
        start: match.index,
      };
      continue;
    }
    if (
      match[2][0] === activeFence.character &&
      match[2].length >= activeFence.length &&
      new RegExp(
        `^[ \\t]{0,3}${escapeRegExp(activeFence.character)}{${activeFence.length},}[ \\t]*$`,
      ).test(match[0].replace(/\r?\n$/, ''))
    ) {
      maskRange(characters, activeFence.start, match.index + match[0].length);
      activeFence = undefined;
    }
  }

  if (activeFence) {
    maskRange(characters, activeFence.start, source.length);
  }
}

function maskInlineIgnoredSyntax(characters) {
  for (let cursor = 0; cursor < characters.length; cursor += 1) {
    const delimited = [
      ['<!--', '-->'],
      ['{/*', '*/}'],
    ].find(([opener]) => matchesAt(characters, cursor, opener));
    if (delimited) {
      const close = findSequence(characters, delimited[1], cursor + delimited[0].length);
      const end = close === -1 ? characters.length : close + delimited[1].length;
      maskRange(characters, cursor, end);
      cursor = end - 1;
      continue;
    }

    if (characters[cursor] === '<') {
      const opening = characters.slice(cursor, cursor + 32).join('');
      const block = /^<(pre|code)(?=[\s>])/i.exec(opening);
      if (block) {
        const closePattern = new RegExp(`<\\/${block[1]}\\s*>`, 'i');
        const remainder = characters.slice(cursor + block[0].length).join('');
        const close = closePattern.exec(remainder);
        const end =
          close === null
            ? characters.length
            : cursor + block[0].length + close.index + close[0].length;
        maskRange(characters, cursor, end);
        cursor = end - 1;
        continue;
      }
    }

    if (characters[cursor] !== '`' || isEscaped(characters, cursor)) {
      continue;
    }
    let runLength = 1;
    while (characters[cursor + runLength] === '`') {
      runLength += 1;
    }

    let close = cursor + runLength;
    while (close < characters.length) {
      close = characters.indexOf('`', close);
      if (close === -1) {
        break;
      }
      let closeLength = 1;
      while (characters[close + closeLength] === '`') {
        closeLength += 1;
      }
      if (closeLength === runLength) {
        maskRange(characters, cursor, close + closeLength);
        cursor = close + closeLength - 1;
        break;
      }
      close += closeLength;
    }
  }
}

function matchesAt(characters, index, value) {
  for (let offset = 0; offset < value.length; offset += 1) {
    if (characters[index + offset] !== value[offset]) {
      return false;
    }
  }
  return true;
}

function findSequence(characters, value, start) {
  for (let cursor = start; cursor <= characters.length - value.length; cursor += 1) {
    if (matchesAt(characters, cursor, value)) {
      return cursor;
    }
  }
  return -1;
}

function maskRange(characters, start, end) {
  for (let index = start; index < end; index += 1) {
    if (!['\n', '\r'].includes(characters[index])) {
      characters[index] = ' ';
    }
  }
}

function parseBracketed(source, start) {
  if (source[start] !== '[') {
    return undefined;
  }
  let depth = 1;
  for (let cursor = start + 1; cursor < source.length; cursor += 1) {
    if (source[cursor] === '\\') {
      cursor += 1;
      continue;
    }
    if (source[cursor] === '[') {
      depth += 1;
    } else if (source[cursor] === ']') {
      depth -= 1;
      if (depth === 0) {
        return {end: cursor, value: source.slice(start + 1, cursor)};
      }
    }
  }
  return undefined;
}

function normaliseReferenceIdentifier(value) {
  return decodeMarkdownText(value).trim().replace(/\s+/g, ' ').toLowerCase();
}

function decodeMarkdownText(value) {
  return value.replace(/\\([!"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~-])/g, '$1');
}

export function decodeHtmlEntitiesOnce(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (entity, value) =>
      decodeNumericEntity(entity, Number.parseInt(value, 16)),
    )
    .replace(/&#(\d+);/g, (entity, value) =>
      decodeNumericEntity(entity, Number.parseInt(value, 10)),
    )
    .replace(/&(quot|apos|lt|gt|amp);/gi, (entity, name) => {
      const named = {
        quot: '"',
        apos: "'",
        lt: '<',
        gt: '>',
        amp: '&',
      };
      return named[name.toLowerCase()] ?? entity;
    });
}

export function hasResidualHtmlEntityText(value) {
  return /&(?:#(?:x[0-9a-f]+|\d+)|[a-z][a-z0-9]+);/i.test(
    decodeHtmlEntitiesOnce(value),
  );
}

function decodeNumericEntity(entity, codePoint) {
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return entity;
  }
}

function skipMarkdownWhitespace(source, start) {
  let cursor = start;
  let newlines = 0;
  while (cursor < source.length && /[ \t\r\n]/.test(source[cursor])) {
    if (source[cursor] === '\n') {
      newlines += 1;
      if (newlines > 1) {
        return cursor;
      }
    }
    cursor += 1;
  }
  return cursor;
}

function skipSpaces(source, start) {
  let cursor = start;
  while (cursor < source.length && /[ \t]/.test(source[cursor])) {
    cursor += 1;
  }
  return cursor;
}

function skipSpacesAndSlashes(source, start) {
  let cursor = start;
  while (cursor < source.length && /[\s/]/.test(source[cursor])) {
    cursor += 1;
  }
  return cursor;
}

function findUnescaped(source, character, start) {
  for (let cursor = start; cursor < source.length; cursor += 1) {
    if (source[cursor] === '\\') {
      cursor += 1;
    } else if (source[cursor] === character) {
      return cursor;
    }
  }
  return -1;
}

function isEscaped(source, index) {
  let slashes = 0;
  for (let cursor = index - 1; cursor >= 0 && source[cursor] === '\\'; cursor -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

function lineNumberAt(source, offset) {
  let line = 1;
  for (let cursor = 0; cursor < offset; cursor += 1) {
    if (source[cursor] === '\n') {
      line += 1;
    }
  }
  return line;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
