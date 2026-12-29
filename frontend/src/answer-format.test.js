import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAnswer, visibleAnswer } from './answer-format.js';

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
