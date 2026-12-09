import test from 'node:test';
import assert from 'node:assert/strict';
import { finiteNumber, parseNumber, clampNumber, snapNumberToStep, stepNumber } from '../dist/number.js';

test('finite values and decimal text preserve zero, signs, exponents and invalid input distinctions', () => {
  for (const value of [0, -0, -3.25, Number.MIN_VALUE, Number.MAX_VALUE]) assert.equal(finiteNumber(value), value);
  for (const value of [null, undefined, NaN, Infinity, -Infinity, '2', '', true, {}]) assert.equal(finiteNumber(value), null);
  for (const [text, expected] of [
    ['', null], [' \t\n ', null], ['  +12.50  ', 12.5], ['-0', -0], ['-1,25', -1.25], ['.5', 0.5], [',5', 0.5],
    ['1.', 1], ['2,', 2], ['1e3', 1000], ['-2E-3', -0.002], ['+3e+2', 300], ['5e-324', Number.MIN_VALUE],
  ]) assert.equal(parseNumber(text), expected, JSON.stringify(text));
  for (const text of ['+', '-', '.', ',', '1e', '1e-', '1e+', '1.2.3', '1,2.3', '0x10', '0b10', '0o10', '1_000', '1 000', 'Infinity', '-Infinity', 'NaN', '1e999', '12px']) {
    assert.equal(parseNumber(text), undefined, text);
  }
});

test('clamping uses each supplied bound independently, including zero and degenerate ranges', () => {
  for (const [value, min, max, expected] of [
    [-5, 0, undefined, 0], [5, undefined, 0, 0], [-4, -2, 4, -2], [6, -2, 4, 4],
    [2, -2, 4, 2], [-3, undefined, undefined, -3], [5, 2, 2, 2],
  ]) assert.equal(clampNumber(value, min, max), expected);
});

test('decimal snapping agrees with an independent integer-grid oracle including shifted origins and ties', () => {
  for (const [low, high, increment] of [[-25, 16, 7], [2, 31, 6], [-30, -11, 3], [12, 12, 5], [5, 8, 10], [0, 10, 3]]) {
    const points = [];
    for (let point = low; point <= high; point += increment) points.push(point);
    for (let twice = 2 * low - 20; twice <= 2 * high + 20; twice++) {
      let best = points[0];
      for (const point of points) if (Math.abs(twice - 2 * point) <= Math.abs(twice - 2 * best)) best = point;
      assert.equal(snapNumberToStep(twice / 200, low / 100, high / 100, increment / 100), best / 100, JSON.stringify({ low, high, increment, twice }));
    }
  }
  assert.equal(snapNumberToStep(1.5e-7, 0, 1e-6, 1e-7), 2e-7);
});

test('stepping respects direction, multiplier, exact boundary arrival and optional wrapping', () => {
  for (const [args, expected] of [
    [[0.3, 0.1, -1], 0.2], [[-0.1, 0.1, 1, undefined, undefined, false, 3], 0.2],
    [[-1, 0.25, -1, -1], -1], [[1, 0.25, 1, undefined, 1], 1],
    [[0.75, 0.25, 1, 0, 1, true], 1], [[0.25, 0.25, -1, 0, 1, true], 0],
    [[1, 0.25, 1, 0, 1, false], 1], [[0, 0.25, -1, 0, 1, false], 0],
    [[0, 0.25, -1, 0, 1, true], 1], [[1, 0.25, 1, 0, 1, true], 0],
    [[0.9, 0.25, 1, 0, 1, true, 3], 0], [[0.1, 0.25, -1, 0, 1, true, 3], 1],
    [[2, 1, -1, 2, 2, true], 2], [[1, 1, 1, undefined, 1, true], 1],
    [[1e-7, 2e-7, 1], 3e-7], [[1e21, 1e21, -1], 0],
    [[Number.MAX_VALUE, Number.MAX_VALUE, 1], Number.MAX_VALUE],
    [[-Number.MAX_VALUE, Number.MAX_VALUE, -1], -Number.MAX_VALUE],
  ]) assert.equal(stepNumber(...args), expected, JSON.stringify(args));
});

test('invalid numeric arguments reject instead of returning or coercing a value', () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    for (let position = 0; position < 4; position++) {
      const args = [0.5, 0, 1, 0.1]; args[position] = invalid;
      assert.throws(() => snapNumberToStep(...args), RangeError);
    }
    for (const args of [[invalid, 1, 1], [1, invalid, 1], [1, 1, 1, invalid], [1, 1, 1, undefined, invalid]]) {
      assert.throws(() => stepNumber(...args), RangeError);
    }
  }
  for (const step of [0, -1]) {
    assert.throws(() => snapNumberToStep(0.5, 0, 1, step), RangeError);
    assert.throws(() => stepNumber(1, step, 1), RangeError);
  }
  assert.throws(() => snapNumberToStep(0, 2, 1, 1), RangeError);
  assert.throws(() => stepNumber(1, 1, 1, 2, 1), RangeError);
  for (const direction of [0, 2, -2, 0.5]) assert.throws(() => stepNumber(1, 1, direction), RangeError);
  for (const multiplier of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN]) {
    assert.throws(() => stepNumber(1, 1, 1, undefined, undefined, false, multiplier), RangeError);
  }
});
