// Render the inline Markdown that Dash commonly returns. Everything else stays text.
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
