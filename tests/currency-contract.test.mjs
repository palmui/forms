import test from 'node:test';
import assert from 'node:assert/strict';
import { createCurrencyFormat, parseCurrency, finiteAmount, normalizeCurrencyNumber, formatCurrencyNumber, currencyCaret } from '../dist/index.js';

const usd = () => createCurrencyFormat({ currency: 'USD', locale: 'en-US', precision: 2 });

test('currency drafts distinguish empty, incomplete sign, decimal edit and zero', () => {
  const format = usd();
  assert.deepEqual(parseCurrency('  ', format), { text: '', value: null });
  assert.deepEqual(parseCurrency('-', format), { text: '-', value: undefined });
  assert.deepEqual(parseCurrency('+', format), { text: '+', value: undefined });
  assert.deepEqual(parseCurrency('12.', format), { text: '12.', value: 12 });
  assert.deepEqual(parseCurrency('-.5', format), { text: '-0.5', value: -0.5 });
  assert.deepEqual(parseCurrency('-0.00', format), { text: '-0.00', value: 0 });
  assert.equal(parseCurrency('USD', format), undefined);
});

test('currency accepts localized affixes and accounting negatives but rejects contradictory signs', () => {
  const format = usd();
  assert.deepEqual(parseCurrency('($1,234.50)', format), { text: '-1234.50', value: -1234.5 });
  assert.deepEqual(parseCurrency('$-12.5', format), { text: '-12.5', value: -12.5 });
  assert.deepEqual(parseCurrency('123.45 usd', format), { text: '123.45', value: 123.45 });
  assert.deepEqual(parseCurrency('−12.50', format), { text: '-12.50', value: -12.5 });
  for (const invalid of ['-+1', '+USD -1', '(-1)', '1.2.3', '1.2x']) {
    assert.equal(parseCurrency(invalid, format), undefined, invalid);
  }
  assert.equal(parseCurrency('($1.00)', format, false), undefined);
});

test('currency validates Indian grouping independently of Western grouping', () => {
  const format = createCurrencyFormat({ currency: 'INR', locale: 'en-IN', precision: 2 });
  assert.deepEqual(parseCurrency('12,34,567.89', format), { text: '1234567.89', value: 1234567.89 });
  assert.equal(parseCurrency('1,234,567.89', format), undefined);
  assert.deepEqual(parseCurrency('12,345.00', format), { text: '12345.00', value: 12345 });
  assert.deepEqual(parseCurrency('1,23', usd()), { text: '1.23', value: 1.23 });
});

test('currency honors zero and three fractional digits and separates editing from grouped display', () => {
  const yen = createCurrencyFormat({ currency: 'JPY', locale: 'en-US' });
  assert.equal(yen.precision, 0);
  assert.deepEqual(parseCurrency('1,234', yen), { text: '1234', value: 1234 });
  assert.equal(parseCurrency('1.0', yen), undefined);
  assert.equal(parseCurrency('1.', yen), undefined);
  const integerDollars = createCurrencyFormat({ currency: 'USD', locale: 'en-US', precision: 0 });
  assert.equal(integerDollars.precision, 0);
  assert.equal(parseCurrency('1.0', integerDollars), undefined);
  const dinar = createCurrencyFormat({ currency: 'JOD', locale: 'en-US' });
  assert.equal(dinar.precision, 3);
  assert.deepEqual(parseCurrency('12.345', dinar), { text: '12.345', value: 12.345 });
  assert.equal(parseCurrency('12.3456', dinar), undefined);
  const format = usd();
  assert.equal(formatCurrencyNumber(1234.5, format), '1,234.50');
  assert.equal(formatCurrencyNumber(1234.5, format, true), '1234.5');
  const ungrouped = createCurrencyFormat({ currency: 'USD', locale: 'en-US', useGrouping: false });
  assert.equal(formatCurrencyNumber(1234.5, ungrouped), '1234.50');
});

test('currency normalization rounds finite amounts and does not coerce missing or nonnumeric values', () => {
  const format = usd();
  assert.equal(normalizeCurrencyNumber(12.345, format), 12.35);
  assert.equal(normalizeCurrencyNumber(-12.345, format), -12.35);
  for (const invalid of [NaN, Infinity, -Infinity, null, undefined, '12', false]) {
    assert.equal(finiteAmount(invalid), null);
    assert.equal(normalizeCurrencyNumber(invalid, format), null);
    assert.equal(formatCurrencyNumber(invalid, format), '');
  }
  assert.equal(finiteAmount(0), 0);
});

test('currency caret follows digit positions rather than removed grouping and affix characters', () => {
  const format = usd();
  assert.equal(currencyCaret('$1,234.50', '1234.50', 0, format), 0);
  assert.equal(currencyCaret('$1,234.50', '1234.50', 1, format), 0);
  assert.equal(currencyCaret('$1,234.50', '1234.50', 4, format), 2);
  assert.equal(currencyCaret('$1,234.50', '1234.50', 8, format), 6);
  assert.equal(currencyCaret('$1,234.50', '1234.50', 9, format), 7);
});
