// Format inline Markdown in both prose and table cells.
const inlineMarkdown = new RegExp([
  '\\\\(?<escaped>[\\\\*`])',
  '(?<!`)(?<ticks>`+)(?!`)(?<code>[\\s\\S]*?)(?<!`)\\k<ticks>(?!`)',
  String.raw`^(?<indent>[ \t]*)\*(?=[ \t]+\S)`,
  String.raw`(?<!\*)\*{3}(?![\s*])(?<both>[^\r\n]+?)(?<![\s*\\])\*{3}(?!\*)`,
  String.raw`(?<!\*)\*{2}(?![\s*])(?<bold>[^\r\n]+?)(?<![\s*\\])(?<boldInnerClose>\*?)\*{2}(?!\*)`,
  String.raw`(?<![\p{L}\p{N}*])\*(?![\s*])(?<italic>[^\r\n]+?)(?<![\s*\\])(?<italicInnerClose>\*{2})?\*(?![\p{L}\p{N}*])`,
].join('|'), 'gmu');

export function formatAnswer(text, styling = {}) {
  const runs = [];
  let offset = 0;
  for (const match of text.matchAll(inlineMarkdown)) {
    if (match.index > offset) runs.push({ text: text.slice(offset, match.index), ...styling });

    const { escaped, ticks, code, indent, both, bold, italic, boldInnerClose, italicInnerClose } = match.groups;
    if (code !== undefined) {
      const value = ticks.length >= 3 ? code.replace(/^[^\r\n]*\r?\n/, '').replace(/\r?\n$/, '') : code;
      runs.push({ text: value, code: true });
    } else if (escaped !== undefined || indent !== undefined) {
      runs.push({ text: escaped ?? `${indent}•`, ...styling });
    } else {
      const innerText = (both ?? bold ?? italic) + (boldInnerClose || italicInnerClose || '');
      runs.push(...formatAnswer(innerText, {
        bold: styling.bold || both !== undefined || bold !== undefined,
        italic: styling.italic || both !== undefined || italic !== undefined,
      }));
    }
    offset = match.index + match[0].length;
  }
  if (offset < text.length) runs.push({ text: text.slice(offset), ...styling });
  return runs;
}

export function* visibleAnswer(runs, characters = Infinity) {
  for (const run of runs) {
    if (characters <= 0) return;
    yield characters < run.text.length ? { ...run, text: run.text.slice(0, characters) } : run;
    characters -= run.text.length;
  }
}

function tableCells(line) {
  const row = line.trim();
  const cells = [];
  let cell = '';
  let escaped = false;
  for (const character of row) {
    if (character === '|' && !escaped) {
      cells.push(cell.trim());
      cell = '';
    } else if (character === '|') {
      cell = cell.slice(0, -1) + '|';
    } else {
      cell += character;
    }
    escaped = character === '\\' && !escaped;
  }
  if (!cells.length) return null;
  if (row.startsWith('|')) cells.shift();
  if (cell || !row.endsWith('|')) cells.push(cell.trim());
  return cells.length ? cells : null;
}

const tableSeparator = /^:?-+:?$/;
const numericCell = /^[+−-]?\s*[$€£₹¥]?\s*(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)\s*[%×]?$/u;

function columnAlignment(marker, values) {
  if (marker.startsWith(':')) return marker.endsWith(':') ? 'center' : 'start';
  if (marker.endsWith(':')) return 'end';
  const populated = values.filter(Boolean);
  return populated.length && populated.every(value => numericCell.test(value)) ? 'end' : 'start';
}

export function formatAnswerBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let proseStart = 0;
  let fence;

  function appendProse(end) {
    const prose = lines.slice(proseStart, end).join('\n');
    if (!prose) return;
    const runs = formatAnswer(prose);
    const readable = runs.map(run => run.text).join('');
    blocks.push({ type: 'prose', runs, readable, length: readable.length });
  }

  for (let index = 0; index + 1 < lines.length; index += 1) {
    const marker = lines[index].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (marker) {
      const [, ticks, suffix] = marker;
      if (!fence) fence = ticks;
      else if (ticks[0] === fence[0] && ticks.length >= fence.length && !suffix.trim()) fence = undefined;
      continue;
    }
    if (fence || /^ {4}|^\t/.test(lines[index])) continue;

    const header = tableCells(lines[index]);
    const separators = header && tableCells(lines[index + 1]);
    if (!separators || separators.length !== header.length || !separators.every(value => tableSeparator.test(value))) continue;

    appendProse(index);
    const rows = [];
    index += 2;
    for (; index < lines.length; index += 1) {
      if (/^ {0,3}(?:`{3,}|~{3,})/.test(lines[index])) break;
      const row = tableCells(lines[index]);
      if (!row) break;
      rows.push(header.map((_, column) => formatAnswer(row[column] ?? '')));
    }

    const alignments = separators.map((separator, column) => columnAlignment(separator,
      rows.map(row => row[column].map(run => run.text).join(''))));
    // A table is revealed as a single unit so its columns do not shift while it is drawn.
    blocks.push({ type: 'table', header: header.map(cell => formatAnswer(cell)), rows, alignments, length: 1 });
    proseStart = index;
    index -= 1;
  }
  appendProse(lines.length);
  return blocks;
}
