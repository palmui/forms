import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordStrengthPresentation } from '../dist/password-presentation.js';

test('password presentation maps every valid score and preserves it while the same assessment is pending', () => {
  const expected = [
    { text: 'Очень слабый', level: 1, ratio: 0.25 },
    { text: 'Слабый', level: 1, ratio: 0.25 },
    { text: 'Средний', level: 2, ratio: 0.5 },
    { text: 'Хороший', level: 3, ratio: 0.75 },
    { text: 'Сильный', level: 4, ratio: 1 },
  ];
  for (const [score, presentation] of expected.entries()) {
    for (const status of ['ready', 'pending']) assert.deepEqual(passwordStrengthPresentation({ score, status }), presentation);
  }
});

test('password presentation distinguishes scoreless states and respects explicit label overrides', () => {
  for (const [status, text] of [['idle', 'Введите пароль'], ['pending', 'Оцениваем…'], ['error', 'Оценка недоступна'], ['ready', 'Введите пароль']]) {
    assert.deepEqual(passwordStrengthPresentation({ score: null, status }), { text, level: 0, ratio: 0 });
  }
  const labels = Object.freeze({ 0: '', 4: 'Excellent', idle: 'Start', pending: 'Checking', error: 'Unavailable' });
  assert.deepEqual(passwordStrengthPresentation({ score: 0, status: 'ready' }, labels), { text: '', level: 1, ratio: 0.25 });
  assert.deepEqual(passwordStrengthPresentation({ score: 4, status: 'pending' }, labels), { text: 'Excellent', level: 4, ratio: 1 });
  for (const [status, text] of [['idle', 'Start'], ['pending', 'Checking'], ['error', 'Unavailable'], ['ready', 'Start']]) {
    assert.deepEqual(passwordStrengthPresentation({ score: null, status }, labels), { text, level: 0, ratio: 0 });
  }
  assert.deepEqual(passwordStrengthPresentation({ score: 2, status: 'ready' }, labels), { text: 'Средний', level: 2, ratio: 0.5 });
});
