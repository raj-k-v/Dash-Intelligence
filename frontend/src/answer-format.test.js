import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAnswer, formatAnswerBlocks, visibleAnswer } from './answer-format.js';

test('renders bold labels from a saved assistant reply without the delimiters', () => {
  const runs = formatAnswer('**Interpretation**\n\n1. **Validate data** — compare results');
  assert.equal(runs.map(run => run.text).join(''), 'Interpretation\n\n1. Validate data — compare results');
  assert.deepEqual(runs.filter(run => run.bold).map(run => run.text), ['Interpretation', 'Validate data']);
});

test('reveals partial bold text without showing temporary markdown delimiters', () => {
  const runs = formatAnswer('Start **next steps** here.');
  const visible = [...visibleAnswer(runs, 10)];
  assert.equal(visible.map(run => run.text).join(''), 'Start next');
  assert.equal(visible.at(-1).bold, true);
});

test('keeps literal asterisks in arithmetic, escapes and code while formatting nested emphasis', () => {
  const runs = formatAnswer(String.raw`* **Read *carefully***: 2*3*4, \*, ` + '`**value**`');
  assert.equal(runs.map(run => run.text).join(''), '• Read carefully: 2*3*4, *, **value**');
  assert.ok(runs.some(run => run.text === 'carefully' && run.italic && run.bold));
  assert.ok(runs.some(run => run.text === '**value**' && run.code));
});

test('parses a valuation table between prose blocks and aligns both numeric columns', () => {
  const text = [
    'Here are the illustrative scenarios.', '',
    '| Multiple | Enterprise value |', '| --- | --- |',
    '| 3× | $9,095,184.00 |', '| 5× | $15,158,640.00 |', '| 7× | $21,222,096.00 |',
    '', 'These figures are illustrative.',
  ].join('\n');
  const blocks = formatAnswerBlocks(text);
  assert.deepEqual(blocks.map(block => block.type), ['prose', 'table', 'prose']);
  const table = blocks[1];
  assert.deepEqual(table.header.map(cell => cell[0].text), ['Multiple', 'Enterprise value']);
  assert.deepEqual(table.rows.map(row => row.map(cell => cell[0].text)), [
    ['3×', '$9,095,184.00'], ['5×', '$15,158,640.00'], ['7×', '$21,222,096.00'],
  ]);
  assert.deepEqual(table.alignments, ['end', 'end']);
  assert.equal(table.length, 1);
  assert.equal(blocks[2].readable.trim(), 'These figures are illustrative.');
});

test('handles explicit alignment, escaped pipes, inline formatting and uneven rows', () => {
  const table = formatAnswerBlocks([
    'Name | Example | Value', ':--- | :---: | ---:',
    '**Ops** | `west\\|east` | 7',
    '| Support |', '| Cost | $20 | $30 | extra |',
  ].join('\r\n'))[0];
  assert.deepEqual(table.alignments, ['start', 'center', 'end']);
  assert.equal(table.rows[0][0][0].bold, true);
  assert.deepEqual(table.rows[0][1], [{ text: 'west|east', code: true }]);
  assert.deepEqual(table.rows[1].slice(1), [[], []]);
  assert.equal(table.rows[2].length, 3);
});

test('keeps code fences and unmarked pipe-delimited prose out of table rendering', () => {
  const markdown = '| A | B |\n| --- | --- |\n| 1 | 2 |';
  const text = '```text\n' + markdown + '\n```\n\nAlpha | Beta\nGamma | Delta';
  const [block, ...rest] = formatAnswerBlocks(text);
  assert.deepEqual(rest, []);
  assert.equal(block.type, 'prose');
  assert.deepEqual(block.runs[0], { text: markdown, code: true });
  assert.match(block.readable, /Alpha \| Beta/);
  assert.equal(formatAnswerBlocks(`~~~text\n${markdown}\n~~~\n\n${markdown}`).at(-1).type, 'table');
});
