import test from 'node:test';
import assert from 'node:assert/strict';
import { getRecentMenuPosition } from './recent-menu-position.js';

test('places the first-row menu beside the button and below it', () => {
  const position = getRecentMenuPosition(
    {left:220, right:252, top:80, bottom:112},
    {width:180, height:120},
    {width:1024, height:768},
  );
  assert.deepEqual(position, {left:260, top:80});
});

test('flips a last-row menu upward in a short viewport', () => {
  const position = getRecentMenuPosition(
    {left:220, right:252, top:108, bottom:140},
    {width:180, height:120},
    {width:360, height:140},
  );
  assert.deepEqual(position, {left:32, top:12});
  assert.ok(position.top < 108);
  assert.ok(position.top + 120 <= 132);
});

test('clamps the menu to viewport padding when its natural height is too large', () => {
  const position = getRecentMenuPosition(
    {left:220, right:252, top:105, bottom:137},
    {width:180, height:400},
    {width:280, height:180},
  );
  assert.deepEqual(position, {left:32, top:8});
  assert.ok(position.left >= 8);
  assert.ok(position.left + 180 <= 272);
  assert.ok(position.top + 164 <= 172);
});
