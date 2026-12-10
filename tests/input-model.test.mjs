import test from 'node:test';
import assert from 'node:assert/strict';
import { textMaskValue, fieldCounter } from '../dist/index.js';

test('unmasked text preserves the exact value and distinguishes an empty field', () => {
  for (const [value, empty] of [['', true], [' ', false], ['A😀B', false], ['  a-b  ', false]]) {
    assert.deepEqual(textMaskValue(value), { value, display: value, complete: true, empty });
    assert.deepEqual(textMaskValue(value, { mask: '', unmask: true }), { value, display: value, complete: true, empty });
  }
});

test('mask adapter returns the declared model representation separately from display and validity', () => {
  const mask = '0000 0000';
  const cases = [
    ['', '', '', false, true],
    ['12', '12', '12', false, false],
    ['12345678', '1234 5678', '12345678', true, false],
  ];
  for (const [raw, display, canonical, complete, empty] of cases) {
    assert.deepEqual(textMaskValue(raw, { mask, unmask: true }), { value: canonical, display, complete, empty });
    assert.deepEqual(textMaskValue(display, { mask, unmask: false }), { value: display, display, complete, empty });
    assert.deepEqual(textMaskValue(display, { mask }), { value: display, display, complete, empty });
  }
});

test('field counter reports the exact near-limit threshold and clamps the displayed ratio', () => {
  for (const [count, limit, ratio, state] of [
    [0, 100, 0, undefined], [84, 100, 0.84, undefined], [85, 100, 0.85, 'near'],
    [99, 100, 0.99, 'near'], [100, 100, 1, 'limit'], [101, 100, 1, 'limit'],
    [1, 4, 0.25, undefined], [3, 4, 0.75, undefined], [4, 4, 1, 'limit'],
    [0, 0, 1, 'limit'], [2, 0, 1, 'limit'],
  ]) assert.deepEqual(fieldCounter(count, limit), { ratio, state }, `${count}/${limit}`);
});
