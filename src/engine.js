// Pure text engine for Faircopy. No Obsidian imports here so it can be
// unit-tested with plain Node.

const CJK = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]/;
const FULLWIDTH_CHAR =
  /[\u3000-\u303F\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF\uFF01-\uFF60\uFFE0-\uFFE6]/;
const ASCII_WORD = /[A-Za-z0-9]/;
const FENCE = /^\s*(```|~~~)/;

function nextFenceState(current, line) {
  const m = String(line ?? '').match(/^\s*(`{3,}|~{3,})(.*)$/);
  if (!m) return current;
  const char = m[1][0];
  const len = m[1].length;
  const rest = m[2];
  if (!current) {
    if (char === '`' && rest.includes('`')) return null;
    return { char, len };
  }
  if (char === current.char && len >= current.len && /^\s*$/.test(rest)) {
    return null;
  }
  return current;
}

// Fullwidth / CJK punctuation that should not be surrounded by spaces.
const CJK_PUNCT = '，。！？；：、（）【】《》「」『』“”‘’…—～·〈〉〔〕［］｛｝';
const CJK_PUNCT_CLASS = `[${CJK_PUNCT}]`;
const CJK_SPACE_CLASS =
  '\\u3000-\\u303F\\u3040-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uAC00-\\uD7AF\\uF900-\\uFAFF';
const CJK_SPACE_PAIR = new RegExp(
  `([${CJK_SPACE_CLASS}])[ \\t\\u3000]+(?=[${CJK_SPACE_CLASS}])`,
  'g',
);
const AFTER_CJK_PUNCT = new RegExp(`(${CJK_PUNCT_CLASS})[ \\t\\u3000]+(?=[^\\s])`, 'g');
const BEFORE_CJK_PUNCT = new RegExp(`([^\\s])[ \\t\\u3000]+(${CJK_PUNCT_CLASS})`, 'g');

function isCjk(ch) {
  return !!ch && CJK.test(ch);
}

function isAsciiWord(ch) {
  return !!ch && ASCII_WORD.test(ch);
}

function isFenceLine(line) {
  return /^(```|~~~)/.test(String(line ?? ''));
}

function isBlockquoteLine(line) {
  return /^ {0,3}>/.test(String(line ?? ''));
}

function isTableStartLine(line) {
  return /^\|/.test(String(line ?? '')) && String(line).includes('|');
}

function isThematicBreak(line) {
  return /^\s{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(String(line ?? ''));
}

function splitFrontmatter(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { yaml: '', body: normalized, hasYaml: false };
  }
  const end = normalized.indexOf('\n---\n', 4);
  if (end === -1) {
    return { yaml: '', body: normalized, hasYaml: false };
  }
  return {
    yaml: normalized.slice(4, end),
    body: normalized.slice(end + 5),
    hasYaml: true,
    leadingBlankAfterYaml: normalized.slice(end + 5).startsWith('\n'),
  };
}

function joinFrontmatter(yaml, body, leadingBlankAfterYaml = false) {
  if (!yaml) return body;
  const sep = leadingBlankAfterYaml && !body.startsWith('\n') ? '\n' : '';
  return `---\n${yaml}\n---\n${sep}${body}`;
}

function removeCjkSpaces(text, opts = {}) {
  let out = String(text ?? '');
  if (opts.cjkPunctuationSpace !== false) {
    out = out.replace(AFTER_CJK_PUNCT, '$1').replace(BEFORE_CJK_PUNCT, '$1$2');
  }
  // Opt-in: a space between two CJK characters is often deliberate (a caesura,
  // a signature, Korean word spacing), so it stays unless asked otherwise.
  if (opts.cjkInnerSpace === true) {
    out = out.replace(CJK_SPACE_PAIR, '$1');
  }
  return out;
}

function normalizeCjk(text, preserveLead = true, opts = {}) {
  const source = String(text ?? '');
  const lead = preserveLead ? source.match(/^[ \t]*/)[0] : '';
  let body = source.slice(lead.length);
  body = removeCjkSpaces(body, opts);
  let out = '';
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    const prev = out[out.length - 1];
    if (
      opts.cjkSpacing !== false &&
      prev &&
      prev !== ' ' &&
      ch !== ' ' &&
      ((isCjk(prev) && isAsciiWord(ch)) || (isAsciiWord(prev) && isCjk(ch)))
    ) {
      out += ' ';
    }
    out += ch;
  }
  return lead + out.replace(/[ \t]{2,}/g, ' ');
}

function splitOutsideCodeAndLinks(line) {
  const parts = [];
  const token =
    /(`+[^`]*`+|\[\[[^\]]+\]\]|\[[^\]]*\]\([^)]*\)|\$\$[^$\n]+\$\$|\$(?!\s)[^\s$\\](?:[^$\n]*?[^\s$\\])?\$|https?:\/\/[^\s<>\[\]"'`，。！？；：、（）【】《》「」『』“”‘’]+)/g;
  let last = 0;
  let match;
  while ((match = token.exec(line)) !== null) {
    if (
      match[0].startsWith('$') &&
      !match[0].startsWith('$$') &&
      match.index > 0 &&
      line[match.index - 1] === '\\'
    ) {
      token.lastIndex = match.index + 1;
      continue;
    }
    if (match.index > last) parts.push({ text: line.slice(last, match.index), protected: false });
    parts.push({ text: match[0], protected: true });
    last = token.lastIndex;
  }
  if (last < line.length) parts.push({ text: line.slice(last), protected: false });
  return parts;
}

// Markers that open a line (quote, list item, task box, heading) are structure,
// not prose. The spacing rules must not reach them: "## 「标题」" would lose the
// space after its hashes and stop being a heading.
const BLOCK_PREFIX =
  /^[ \t]*(?:>[ \t]*)*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[^\]\n]\][ \t]+)?)?(?:#{1,6}[ \t]+)?/;

function normalizeInlineLine(line, opts = {}) {
  // Keep inline code, wikilinks, and markdown links untouched.
  const source = String(line ?? '');
  if (isThematicBreak(source)) return source;
  const prefix = source.match(BLOCK_PREFIX)[0];
  const indent = prefix.match(/^[ \t]*/)[0];
  // Indentation stays as written; runs of spaces inside the markers collapse,
  // as they always did ("##   x" -> "## x").
  const marker = prefix.slice(indent.length).replace(/[ \t]{2,}/g, ' ');
  const parts = splitOutsideCodeAndLinks(source.slice(prefix.length));
  const out = parts
    .map((part) => {
      if (part.protected) return part.text;
      let segment = part.text;
      const leadingSpace = segment.match(/^[ \t]*/)[0];
      const body = segment.slice(leadingSpace.length);
      segment = leadingSpace + normalizeCjk(body, false, opts);
      if (opts.ellipsis !== false) {
        segment = segment.replace(/\.{3,}/g, '…');
        segment = segment.replace(/。{2,}/g, '。');
        segment = segment.replace(/，{2,}/g, '，');
      }
      if (opts.strongStyle !== false) {
        segment = segment.replace(/(^|[^\w*])__([^_\n]+?)__(?![\w*])/g, '$1**$2**');
      }
      if (opts.emphasisStyle !== false) {
        segment = segment.replace(/(^|[^\w*])_([^_\n]+?)_(?![\w*])/g, '$1*$2*');
      }
      return segment;
    })
    .join('');
  return indent + marker + out;
}

function collapseBlankLines(lines, maxBlank = 1) {
  const out = [];
  let blanks = 0;
  for (const line of lines) {
    if (line.trim() === '') {
      blanks += 1;
      if (blanks <= maxBlank) out.push('');
    } else {
      blanks = 0;
      out.push(line);
    }
  }
  while (out.length && out[0].trim() === '') out.shift();
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out;
}

function ensureHeadingBlankLines(lines) {
  const out = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (FENCE.test(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }
    if (!/^#{1,6}\s/.test(line)) {
      out.push(line);
      continue;
    }
    if (out.length && out[out.length - 1].trim() !== '') out.push('');
    out.push(line);
    while (i + 1 < lines.length && lines[i + 1].trim() === '') i += 1;
    if (i + 1 < lines.length) out.push('');
  }
  return out;
}

function capitalizeHeadingLines(lines, opts = {}) {
  if (opts.capitalizeHeadings === false) return lines;
  const smallWords = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'for', 'nor', 'so', 'yet',
    'at', 'by', 'in', 'of', 'on', 'to', 'up', 'as', 'is', 'if', 'it',
    'with', 'without', 'into', 'onto', 'per', 'fold', 'via',
  ]);
  const keepWords = new Map([
    ['macos', 'macOS'], ['ios', 'iOS'], ['iphone', 'iPhone'], ['ipad', 'iPad'],
    ['javascript', 'JavaScript'], ['typescript', 'TypeScript'], ['applescript', 'AppleScript'],
  ]);
  const out = [];
  let inFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }
    const match = /^(#{1,6}\s+)(.*)$/.exec(line);
    if (!match || /\[\[|`|\]\(/.test(match[2])) {
      out.push(line);
      continue;
    }
    const words = match[2].split(/(\s+)/);
    const wordTotal = words.filter((word) => /[A-Za-z]/.test(word)).length;
    let index = 0;
    const converted = words.map((word) => {
      if (!/[A-Za-z]/.test(word)) return word;
      index += 1;
      const first = index === 1;
      const last = index === wordTotal;
      return word.replace(/[A-Za-z][A-Za-z'’\-]*/g, (part) => {
        const lower = part.toLowerCase();
        if (keepWords.has(lower)) return keepWords.get(lower);
        if (!first && !last && smallWords.has(lower)) return lower;
        if (part.length > 1 && part === part.toUpperCase()) return part;
        return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
      });
    });
    out.push(match[1] + converted.join(''));
  }
  return out;
}

function stripHeadingIndent(lines) {
  const out = [];
  let inFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }
    out.push(line.replace(/^[ \t]+(?=#{1,6}[ \t])/, ''));
  }
  return out;
}

function removeBlankLinesBetweenListItems(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() !== '') {
      out.push(line);
      continue;
    }
    const prev = out[out.length - 1] ?? '';
    let nextIndex = i + 1;
    while (nextIndex < lines.length && lines[nextIndex].trim() === '') nextIndex += 1;
    const next = lines[nextIndex] ?? '';
    const previousItem = !isThematicBreak(prev) && /^(\s*)([-*+]|\d+\.)\s+/.exec(prev);
    const nextItem = !isThematicBreak(next) && /^(\s*)([-*+]|\d+\.)\s+/.exec(next);
    if (previousItem && nextItem && previousItem[1].length === nextItem[1].length) {
      continue;
    }
    out.push(line);
  }
  return out;
}

// A star that could close emphasis: it follows a non-space character and is
// not escaped or inside code, a wikilink or a link destination.
function hasClosingStar(text) {
  const masked = String(text ?? '')
    .replace(/\\[\s\S]/g, (pair) => (pair === '\\*' ? '\\#' : pair))
    .replace(/(`+)[\s\S]*?\1|\[\[[^\]]*\]\]|\]\([^)]*\)/g, (span) => span.replace(/\*/g, '#'));
  return /[^\s*]\*/.test(masked);
}

// The lines after `index` that still belong to its paragraph.
function paragraphAfter(lines, index) {
  const out = [];
  for (let i = index + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (
      line.trim() === '' ||
      FENCE.test(line) ||
      isThematicBreak(line) ||
      /^\s{0,3}(#{1,6}(\s|$)|>|\[\^[^\]]+\]:)/.test(line) ||
      /^\s*([-*+]|\d+\.)\s/.test(line)
    ) {
      break;
    }
    out.push(line);
  }
  return out;
}

function repairMissingListSpace(lines, index) {
  const line = lines[index];
  const match = /^(\s*)([-*+]|\d+\.)([^\s\d].*)$/.exec(line);
  if (!match) return line;
  const [, indent, marker, rest] = match;
  // Preserve double markers (--flag, **bold**, ++var, 1..5) and *italic*, including
  // italics that close on a later line, such as a stanza set in italics.
  if (marker === '-' && rest.startsWith('-')) return line;
  if (marker === '+' && rest.startsWith('+')) return line;
  if (
    marker === '*' &&
    (rest.startsWith('*') || hasClosingStar([rest, ...paragraphAfter(lines, index)].join('\n')))
  ) {
    return line;
  }
  if (marker.endsWith('.') && rest.startsWith('.')) return line;
  return `${indent}${marker} ${rest}`;
}

function normalizeListMarkers(lines, opts = {}) {
  const out = [];
  let inFence = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (FENCE.test(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence || isThematicBreak(line)) {
      out.push(line);
      continue;
    }
    // Drop an empty bullet marker.
    if (/^\s*([-*+]|\d+\.)[ \t]*$/.test(line)) continue;
    let next = repairMissingListSpace(lines, index);
    // One space after a list marker, while leaving -1, 1.5, --, **, and *italic* intact.
    next = next.replace(/^(\s*)([-*+]|\d+\.)[ \t]+/, '$1$2 ');
    if (opts.listStyleDash !== false) {
      next = next.replace(/^(\s*)[*+][ \t]+/, '$1- ');
    }
    out.push(next);
  }
  return opts.removeBlankBetweenListItems === false
    ? out
    : removeBlankLinesBetweenListItems(out);
}

function collectRanges(lines, isStart, isPart) {
  const ranges = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (isFenceLine(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !isStart(lines[i])) continue;
    let end = i;
    while (end + 1 < lines.length && !isFenceLine(lines[end + 1]) && isPart(lines[end + 1])) {
      end += 1;
    }
    ranges.push([i, end]);
    i = end;
  }
  return ranges;
}

function collectFenceRanges(lines) {
  const ranges = [];
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (!isFenceLine(lines[i])) continue;
    if (start === -1) start = i;
    else {
      ranges.push([start, i]);
      start = -1;
    }
  }
  return ranges;
}

function addBlankAroundRanges(lines, ranges) {
  if (ranges.length === 0) return lines;
  const marks = new Set();
  for (const [start, end] of ranges) {
    if (start > 0 && lines[start - 1].trim() !== '') marks.add(start);
    if (end + 1 < lines.length && lines[end + 1].trim() !== '') marks.add(end + 1);
  }
  if (marks.size === 0) return lines;
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (marks.has(i)) out.push('');
    out.push(lines[i]);
  }
  return out;
}

function ensureBlankAroundBlocks(lines, opts = {}) {
  let out = lines;
  if (opts.blankAroundBlockquotes !== false) {
    out = addBlankAroundRanges(out, collectRanges(out, isBlockquoteLine, isBlockquoteLine));
  }
  if (opts.blankAroundTables !== false) {
    out = addBlankAroundRanges(out, collectRanges(out, isTableStartLine, isTableStartLine));
  }
  if (opts.blankAroundCodeFences !== false) {
    out = addBlankAroundRanges(out, collectFenceRanges(out));
  }
  return out;
}

function formatBody(body, opts = {}) {
  let text = String(body ?? '').replace(/\r\n?/g, '\n');
  let lines = text.split('\n');

  if (opts.trailingSpaces !== false) {
    lines = lines.map((line) => line.replace(/[ \t]+$/g, ''));
  }

  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    lines[i] = normalizeInlineLine(line, opts);
  }

  if (opts.headingsStartLine !== false) {
    lines = stripHeadingIndent(lines);
  }
  if (opts.capitalizeHeadings === true) {
    lines = capitalizeHeadingLines(lines, opts);
  }
  if (opts.listMarkers !== false) {
    lines = normalizeListMarkers(lines, opts);
  }
  if (opts.headingBlankLines !== false) {
    lines = ensureHeadingBlankLines(lines);
  }
  lines = ensureBlankAroundBlocks(lines, opts);
  if (opts.collapseBlankLines !== false) {
    lines = collapseBlankLines(lines, opts.maxBlankLines ?? 1);
  }

  let out = lines.join('\n');
  out = out.replace(/\n+$/g, '\n');
  if (!out.endsWith('\n')) out += '\n';
  return out;
}

function visualWidth(text) {
  let width = 0;
  for (const ch of String(text ?? '')) {
    width += FULLWIDTH_CHAR.test(ch) ? 2 : 1;
  }
  return width;
}

function parseTableRow(line) {
  let source = String(line ?? '').trim();
  if (source.startsWith('|')) source = source.slice(1);
  if (source.endsWith('|')) source = source.slice(0, -1);
  const cells = [];
  let current = '';
  let escaped = false;
  let inBackticks = false;
  let bracketDepth = 0;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (escaped) {
      current += ch;
      escaped = false;
    } else if (ch === '\\') {
      current += ch;
      escaped = true;
    } else if (ch === '`') {
      inBackticks = !inBackticks;
      current += ch;
    } else if (!inBackticks && ch === '[' && source[i + 1] === '[') {
      bracketDepth += 1;
      current += '[[';
      i += 1;
    } else if (!inBackticks && ch === ']' && source[i + 1] === ']' && bracketDepth > 0) {
      bracketDepth -= 1;
      current += ']]';
      i += 1;
    } else if (ch === '|' && !inBackticks && bracketDepth === 0) {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function alignmentOf(separatorCell) {
  const cell = String(separatorCell ?? '').trim();
  const left = cell.startsWith(':');
  const right = cell.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  return 'left';
}

function isTableLine(line) {
  return /^\s*\|/.test(line) && line.includes('|');
}

function formatTableBlock(block, opts = {}) {
  if (block.length < 2) return block;
  const rows = block.map(parseTableRow);
  const separator = rows[1] || [];
  const isSeparator = separator.length > 0 && separator.every((cell) => /^:?-{1,}:?$/.test(cell));
  if (!isSeparator) return block;

  const columnCount = Math.max(...rows.map((cells) => cells.length));
  const separatorCells = rows[1] || [];
  const maxWidth = Number(opts.maxTableWidth) > 0 ? Number(opts.maxTableWidth) : 40;
  const shapes = Array.from({ length: columnCount }, (_, i) => {
    const cell = String(separatorCells[i] ?? '').trim();
    return {
      left: cell.startsWith(':'),
      right: cell.length > 1 && cell.endsWith(':'),
    };
  });
  const widths = Array.from({ length: columnCount }, (_, i) => 3 + (shapes[i].left ? 1 : 0) + (shapes[i].right ? 1 : 0));
  for (const cells of rows) {
    for (let i = 0; i < columnCount; i += 1) {
      widths[i] = Math.max(widths[i], visualWidth(cells[i] ?? ''));
    }
  }
  for (let i = 0; i < columnCount; i += 1) {
    const minimum = 3 + (shapes[i].left ? 1 : 0) + (shapes[i].right ? 1 : 0);
    widths[i] = widths[i] > maxWidth ? minimum : widths[i];
  }

  return rows.map((cells, rowIndex) => {
    const rendered = Array.from({ length: columnCount }, (_, i) => {
      const raw = String(cells[i] ?? '').trim();
      const width = widths[i];
      if (rowIndex === 1) {
        const { left, right } = shapes[i];
        const dashCount = Math.max(3, width - (left ? 1 : 0) - (right ? 1 : 0));
        return `${left ? ':' : ''}${'-'.repeat(dashCount)}${right ? ':' : ''}`;
      }
      const pad = Math.max(0, width - visualWidth(raw));
      const align = alignmentOf(rows[1]?.[i] ?? '');
      if (align === 'right') return `${' '.repeat(pad)}${raw}`;
      if (align === 'center') {
        const leftPad = Math.floor(pad / 2);
        return `${' '.repeat(leftPad)}${raw}${' '.repeat(pad - leftPad)}`;
      }
      return `${raw}${' '.repeat(pad)}`;
    });
    return `| ${rendered.join(' | ')} |`;
  });
}

function formatTables(body, opts = {}) {
  const lines = String(body ?? '').split('\n');
  const out = [];
  let inFence = false;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (FENCE.test(line)) {
      inFence = !inFence;
      out.push(line);
      i += 1;
      continue;
    }
    if (!inFence && isTableLine(line)) {
      const block = [];
      while (i < lines.length && !FENCE.test(lines[i]) && isTableLine(lines[i])) {
        block.push(lines[i]);
        i += 1;
      }
      out.push(...formatTableBlock(block, opts));
      continue;
    }
    out.push(line);
    i += 1;
  }
  return out.join('\n');
}

function extractFootnoteDefinitions(body) {
  const lines = String(body ?? '').split('\n');
  const definitions = [];
  const kept = [];
  let fence = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nextFence = nextFenceState(fence, line);
    const isFenceBoundary = nextFence !== fence;
    fence = nextFence;
    if (!fence && !isFenceBoundary) {
      const match = line.match(/^\[\^([^\]\s]+)\]:\s*(.*)$/);
      if (match) {
        let text = match[2];
        let j = i + 1;
        while (j < lines.length) {
          if (/^(?: {2,}|\t)/.test(lines[j])) {
            text += `\n${lines[j]}`;
            j += 1;
          } else if (lines[j].trim() === '') {
            let k = j + 1;
            while (k < lines.length && lines[k].trim() === '') k += 1;
            if (k < lines.length && /^(?: {2,}|\t)/.test(lines[k])) {
              while (j < k) {
                text += `\n${lines[j]}`;
                j += 1;
              }
            } else {
              break;
            }
          } else {
            break;
          }
        }
        definitions.push({ id: match[1], text });
        i = j - 1;
        continue;
      }
    }
    kept.push(line);
  }
  return { body: kept.join('\n'), definitions };
}

function replaceFootnoteRefs(text, mapping) {
  return String(text).replace(/\[\^([^\]\s]+)\]/g, (match, id) => {
    return mapping.has(id) ? `[^${mapping.get(id)}]` : match;
  });
}

function formatFootnotes(body, opts = {}) {
  const extracted = extractFootnoteDefinitions(body);
  if (extracted.definitions.length === 0) return String(body ?? '');

  const order = [];
  const referencePattern = /\[\^([^\]\s]+)\]/g;
  let match;
  while ((match = referencePattern.exec(extracted.body)) !== null) {
    if (!order.includes(match[1])) order.push(match[1]);
  }

  const mapping = new Map();
  if (opts.renumberFootnotes !== false) {
    let next = 1;
    for (const id of order) {
      if (!mapping.has(id)) mapping.set(id, String(next));
      next += 1;
    }
  }

  let text = extracted.body;
  if (mapping.size > 0) text = replaceFootnoteRefs(text, mapping);

  const rendered = extracted.definitions
    .map((definition, index) => {
      const id = mapping.get(definition.id) ?? definition.id;
      const numeric = /^\d+$/.test(id) ? Number(id) : Number.POSITIVE_INFINITY;
      return { text: `[^${id}]: ${definition.text}`.trimEnd(), numeric, index };
    })
    .sort((a, b) => (a.numeric - b.numeric) || (a.index - b.index))
    .map((item) => item.text);

  text = text.replace(/\n+$/g, '');
  return `${text}\n\n${rendered.join('\n')}\n`;
}

function shiftHeadingLine(line, delta) {
  const match = String(line).match(/^(#{1,6})(\s+)(.*)$/);
  if (!match) return line;
  const level = Math.min(6, Math.max(1, match[1].length + delta));
  return `${'#'.repeat(level)}${match[2]}${match[3]}`;
}

function nextListMarker(marker) {
  const match = String(marker).match(/^(\d+)\.$/);
  if (match) return `${Number(match[1]) + 1}.`;
  return marker;
}

function formatDocument(text, opts = {}, yamlFormatter) {
  const { yaml, body, hasYaml, leadingBlankAfterYaml } = splitFrontmatter(text);
  let nextYaml = yaml;
  if (hasYaml && typeof yamlFormatter === 'function') {
    try {
      nextYaml = yamlFormatter(yaml, opts) || yaml;
    } catch (error) {
      nextYaml = yaml;
    }
  }
  let nextBody = formatBody(body, opts);
  if (opts.tables !== false) nextBody = formatTables(nextBody, opts);
  if (opts.footnotes !== false) nextBody = formatFootnotes(nextBody, opts);
  return joinFrontmatter(nextYaml, nextBody, leadingBlankAfterYaml);
}

function isPipeSplitTarget(line, index) {
  let inBackticks = false;
  let bracketDepth = 0;
  for (let i = 0; i < index; i += 1) {
    const ch = line[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '`') inBackticks = !inBackticks;
    if (!inBackticks && ch === '[' && line[i + 1] === '[') {
      bracketDepth += 1;
      i += 1;
    } else if (!inBackticks && ch === ']' && line[i + 1] === ']' && bracketDepth > 0) {
      bracketDepth -= 1;
      i += 1;
    }
  }
  return !inBackticks && bracketDepth === 0;
}

function pipePositions(line) {
  const positions = [];
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '|' && line[i - 1] !== '\\' && isPipeSplitTarget(line, i)) {
      positions.push(i);
    }
  }
  return positions;
}

function serializeTableRow(cells) {
  return `| ${(cells ?? []).map((cell) => String(cell ?? '').trim()).join(' | ')} |`;
}

function appendFootnoteDefinitions(body, definitions) {
  let out = String(body ?? '').replace(/\n+$/g, '\n');
  if (!out.endsWith('\n')) out += '\n';
  if (definitions.length === 0) return out;
  const rendered = definitions
    .map((definition) => `[^${definition.id}]: ${String(definition.text ?? '').trim()}`.trimEnd())
    .join('\n');
  return `${out}\n${rendered}\n`;
}

function mergeDuplicateFootnoteDefinitions(body) {
  const extracted = extractFootnoteDefinitions(body);
  const byId = new Map();
  const order = [];
  for (const definition of extracted.definitions) {
    if (!byId.has(definition.id)) {
      byId.set(definition.id, []);
      order.push(definition.id);
    }
    const texts = byId.get(definition.id);
    if (definition.text && !texts.includes(definition.text)) texts.push(definition.text);
  }
  return appendFootnoteDefinitions(
    extracted.body,
    order.map((id) => ({ id, text: byId.get(id).join(' / ') })),
  );
}

function fixLazyFootnoteDefinitions(body) {
  const lines = String(body ?? '').split('\n');
  let inFence = false;
  const out = lines.map((line) => {
    if (FENCE.test(line)) inFence = !inFence;
    if (inFence) return line;
    return line.replace(/^(\[\^[^\]\s]+\]):(\S)/, '$1: $2');
  });
  return out.join('\n');
}

function removeOrphanedFootnoteDefinitions(body) {
  const extracted = extractFootnoteDefinitions(body);
  const referenced = new Set();
  const pattern = /\[\^([^\]\s]+)\]/g;
  let match;
  while ((match = pattern.exec(extracted.body)) !== null) referenced.add(match[1]);
  return appendFootnoteDefinitions(
    extracted.body,
    extracted.definitions.filter((definition) => referenced.has(definition.id)),
  );
}

function applyFootnotePrefix(body, prefix) {
  const clean = String(prefix ?? '').trim().replace(/[^\w\u4e00-\u9fff-]/g, '');
  if (!clean) return String(body ?? '');
  const extracted = extractFootnoteDefinitions(body);
  const mapping = new Map();
  for (const definition of extracted.definitions) {
    mapping.set(definition.id, definition.id.startsWith(`${clean}-`) ? definition.id : `${clean}-${definition.id}`);
  }
  const refs = replaceFootnoteRefs(extracted.body, mapping);
  return appendFootnoteDefinitions(
    refs,
    extracted.definitions.map((definition) => ({
      id: mapping.get(definition.id),
      text: definition.text,
    })),
  );
}

function footnoteAfterPunctuation(body) {
  return String(body ?? '').replace(
    /([^\s。！？；，、）】」》])\s*(\[\^[^\]\s]+\])([。！？；，、）】」》])/g,
    '$1$3$2',
  );
}

export {
  nextFenceState,
  splitFrontmatter,
  joinFrontmatter,
  normalizeCjk,
  isCjk,
  removeCjkSpaces,
  normalizeInlineLine,
  formatBody,
  ensureBlankAroundBlocks,
  formatTables,
  formatTableBlock,
  formatFootnotes,
  extractFootnoteDefinitions,
  formatDocument,
  shiftHeadingLine,
  nextListMarker,
  visualWidth,
  parseTableRow,
  alignmentOf,
  pipePositions,
  serializeTableRow,
  mergeDuplicateFootnoteDefinitions,
  fixLazyFootnoteDefinitions,
  removeOrphanedFootnoteDefinitions,
  applyFootnotePrefix,
  footnoteAfterPunctuation,
};
