import test from 'node:test';
import assert from 'node:assert/strict';
import { otpLength, otpCharacters, normalizeOtp, editOtp, createOtpComposition } from '../dist/otp.js';

test('OTP length has exact integer limits and invalid lengths use the default', () => {
  for (const [input, expected] of [[undefined, 6], [NaN, 6], [Infinity, 6], [-Infinity, 6], [-5, 1], [0, 1], [1, 1], [3.9, 3], [31.9, 31], [32, 32], [33, 32]]) {
    assert.equal(otpLength(input), expected);
  }
  assert.deepEqual(normalizeOtp('1234567'), ['1', '2', '3', '4', '5', '6']);
  assert.deepEqual(normalizeOtp('', 3), ['', '', '']);
});

test('OTP character modes handle compatibility letters and the complete localized digit ranges', () => {
  const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (const source of ['0123456789', '０１２３４５６７８９', '٠١٢٣٤٥٦٧٨٩', '۰۱۲۳۴۵۶۷۸۹']) assert.deepEqual(otpCharacters(source), digits);
  assert.deepEqual(otpCharacters('aＢＺz١9-😀é', 'letters'), ['a', 'B', 'Z', 'z']);
  assert.deepEqual(otpCharacters('aＢＺz١9-😀é', 'both'), ['a', 'B', 'Z', 'z', '1', '9']);
  assert.deepEqual(otpCharacters('aＢＺz١9-😀é', 'numbers'), ['1', '9']);
  assert.deepEqual(normalizeOtp('Ｂa９c', 3, 'letters'), ['B', 'a', 'c']);
});

test('OTP edits preserve unrelated slots, truncate partial pastes and replace full codes', () => {
  const slots = Object.freeze(['1', '2', '3', '4']);
  assert.deepEqual(editOtp(slots, '', 2), { slots: ['1', '2', '', '4'], focusIndex: 2, atEnd: false });
  assert.deepEqual(editOtp(slots, '9', 1), { slots: ['1', '9', '3', '4'], focusIndex: 2, atEnd: false });
  assert.deepEqual(editOtp(slots, '789', 3), { slots: ['1', '2', '3', '7'], focusIndex: 3, atEnd: true });
  assert.deepEqual(editOtp(slots, '5678', 2), { slots: ['5', '6', '7', '8'], focusIndex: 3, atEnd: true });
  assert.deepEqual(editOtp(['', '2', '3', ''], '9', 3), { slots: ['', '2', '3', '9'], focusIndex: 3, atEnd: false });
  assert.deepEqual(editOtp(['a', '', 'c'], 'Ｂ9', 1, 'letters'), { slots: ['a', 'B', 'c'], focusIndex: 2, atEnd: false });
  assert.deepEqual(editOtp(['a', '', ''], 'Ｂ９', 1, 'both'), { slots: ['a', 'B', '9'], focusIndex: 2, atEnd: true });
  assert.deepEqual(slots, ['1', '2', '3', '4']);
  for (const index of [-1, 0.5, 4, Infinity, NaN]) assert.equal(editOtp(slots, '5', index), null);
  assert.equal(editOtp([], '5', 0), null);
  assert.equal(editOtp(slots, 'abc', 1), null);
});

test('OTP composition tracks independent slots and restores exactly one trailing event after cancellation', () => {
  const c = createOtpComposition();
  const input = (index, inputType, isComposing = false) => c.input(index, { inputType, isComposing });
  assert.equal(c.has(0), false);
  assert.equal(input(0, 'insertCompositionText', true), 'ignore');
  c.begin(0); c.begin(1);
  assert.equal(c.has(0), true);
  assert.equal(c.has(1), true);
  assert.equal(input(2, 'insertText'), 'edit');
  c.cancel();
  assert.equal(c.has(0), false);
  assert.equal(c.has(1), false);
  assert.equal(input(0, 'insertFromComposition'), 'restore');
  assert.equal(input(0, 'insertFromComposition'), 'edit');
  assert.equal(input(1, 'insertCompositionText'), 'restore');
  assert.equal(input(1, 'insertText'), 'edit');
  c.begin(1);
  assert.equal(c.end(1), true);
  assert.equal(c.has(1), false);
  assert.equal(input(1, 'insertText'), 'edit');
  assert.equal(input(1, 'insertFromComposition'), 'edit');
});
