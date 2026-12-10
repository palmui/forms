import test from 'node:test';
import assert from 'node:assert/strict';
import { textLimit, limitText } from '../dist/length.js';

test('text length normalizes finite nonnegative limits and leaves unlimited text intact', () => {
  for (const [value, expected] of [[undefined, undefined], [NaN, undefined], [Infinity, undefined], [-Infinity, undefined], [-1, undefined], [0, 0], [0.9, 0], [1, 1], [3.9, 3]]) {
    assert.equal(textLimit(value), expected);
  }
  const value = 'A😀B';
  for (const limit of [undefined, NaN, Infinity, -Infinity, -1]) assert.equal(limitText(value, limit), value);
  assert.equal(limitText(value, 0), '');
  assert.equal(limitText(value, 2.9), 'A');
  assert.equal(limitText(value, 3), 'A😀');
  assert.equal(limitText(value, 4), value);
  assert.equal(limitText('😀😀', 1), '');
  assert.equal(limitText('😀😀', 2), '😀');
  assert.equal(limitText('😀😀', 3), '😀');
});

test('overlength recovery permits deletion but rejects same-length replacements and growth', () => {
  const previous = 'abcdef';
  assert.equal(limitText('abXdef', 3, previous), previous);
  assert.equal(limitText('abcdefg', 3, previous), previous);
  assert.equal(limitText('abcde', 3, previous), 'abcde');
  assert.equal(limitText('ab', 3, previous), 'ab');
  assert.equal(limitText('', 0, previous), '');
  assert.equal(limitText('xyz', 3, 'abc'), 'xyz');
  assert.equal(limitText('abcd', 3, 'abc'), 'abc');
  assert.equal(limitText('xyz', undefined, previous), 'xyz');
});
