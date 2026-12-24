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

test('currency format resolves defaults, invalid configuration and explicit precision boundaries', () => {
  const defaults = createCurrencyFormat();
  assert.deepEqual([defaults.currency, defaults.locale, defaults.precision, defaults.position], ['RUB', 'ru-RU', 2, 'end']);
  assert.deepEqual([defaults.decimal, defaults.group, defaults.primary, defaults.secondary], [',', ' ', 3, 3]);
  const fallback = createCurrencyFormat({ currency: 'bad-code', locale: 'invalid_locale', precision: -1 });
  assert.deepEqual([fallback.currency, fallback.locale, fallback.precision], ['RUB', 'ru-RU', 2]);
  for (const precision of [-1, 1.5, 9, NaN, Infinity]) {
    assert.equal(createCurrencyFormat({ currency: 'JPY', locale: 'en-US', precision }).precision, 0);
  }
  const maximum = createCurrencyFormat({ currency: 'usd', locale: 'en-US', precision: 8 });
  assert.equal(maximum.currency, 'USD');
  assert.equal(maximum.precision, 8);
  assert.deepEqual(parseCurrency('1.12345678', maximum), { text: '1.12345678', value: 1.12345678 });
  assert.equal(parseCurrency('1.123456789', maximum), undefined);
});

test('currency display choices affect the symbol but retain all supported input affixes', () => {
  for (const [currencyDisplay, expected] of [['symbol', 'US$'], ['narrowSymbol', '$'], ['code', 'USD'], [undefined, '$'], ['invalid', '$']]) {
    const format = createCurrencyFormat({ currency: 'USD', locale: 'en-CA', currencyDisplay });
    assert.equal(format.symbol, expected);
    assert.equal(format.position, 'start');
    for (const token of ['US$', '$', 'USD', 'usd']) {
      for (const source of [token + ' 12.50', '12.50 ' + token]) {
        assert.deepEqual(parseCurrency(source, format), { text: '12.50', value: 12.5 }, source);
      }
    }
  }
  const euro = createCurrencyFormat({ currency: 'EUR', locale: 'de-DE' });
  assert.deepEqual([euro.symbol, euro.position, euro.decimal, euro.group], ['€', 'end', ',', '.']);
  assert.deepEqual(parseCurrency('1.234,50 €', euro), { text: '1234,50', value: 1234.5 });
  assert.deepEqual(parseCurrency('12.50', euro), { text: '12,50', value: 12.5 });
  assert.equal(euro.canonical.format(1234.5), '1234.5');
});

test('localized and compatibility digits normalize without retaining bidi controls or grouping', () => {
  const format = usd();
  assert.deepEqual(parseCurrency('＄１２３．５０', format), { text: '123.50', value: 123.5 });
  assert.deepEqual(parseCurrency('\u200e1\u2066234.5\u2069', format), { text: '1234.5', value: 1234.5 });
  assert.deepEqual(parseCurrency('1\u00a0234.50', format), { text: '1234.50', value: 1234.5 });
  const ar = createCurrencyFormat({ currency: 'USD', locale: 'ar-EG', precision: 2 });
  assert.deepEqual([ar.decimal, ar.group], ['٫', '٬']);
  assert.deepEqual(parseCurrency('\u061c-١٬٢٣٤٫٥٠', ar), { text: '-١٢٣٤٫٥٠', value: -1234.5 });
  assert.deepEqual(parseCurrency('1234.5', ar), { text: '١٢٣٤٫٥', value: 1234.5 });
  assert.equal(formatCurrencyNumber(-1234.5, ar, true), '-١٢٣٤٫٥');
  assert.equal(formatCurrencyNumber(-1234.5, ar), '-١٬٢٣٤٫٥٠');
  assert.equal(ar.canonical.format(-1234.5), '-1234.5');
});

test('currency input enforces precise length and significant digit boundaries', () => {
  const format = usd();
  const boundary = ' '.repeat(127) + '1';
  assert.deepEqual(parseCurrency(boundary, format), { text: '1', value: 1 });
  assert.equal(parseCurrency(' ' + boundary, format), undefined);
  assert.deepEqual(parseCurrency('1234567890123.45', format), { text: '1234567890123.45', value: 1234567890123.45 });
  assert.equal(parseCurrency('12345678901234.5', format), undefined);
  const leading = '00000000000000012.34';
  assert.deepEqual(parseCurrency(leading, format), { text: leading, value: 12.34 });
  assert.equal(normalizeCurrencyNumber(1e16, format), 1e16);
  const high = createCurrencyFormat({ currency: 'USD', locale: 'en-US', precision: 8 });
  assert.deepEqual(parseCurrency('1234567.12345678', high), { text: '1234567.12345678', value: 1234567.12345678 });
  assert.equal(parseCurrency('12345678.1', high), undefined);
  for (const invalid of ['1.2e1', '1.2E-1', '1.+2', '1. 2', '1.2,3']) assert.equal(parseCurrency(invalid, high), undefined, invalid);
});

test('sign parsing allows positive edits under a nonnegative policy without accepting malformed accounting notation', () => {
  const format = usd();
  for (const source of ['+12.50', 'USD +12.50', '+ USD 12.50']) assert.deepEqual(parseCurrency(source, format, false), { text: '12.50', value: 12.5 });
  assert.deepEqual(parseCurrency('+', format, false), { text: '+', value: undefined });
  assert.equal(parseCurrency('-', format, false), undefined);
  for (const source of ['(12', '12)', '((12))', '($+12)', '($12', '$12)', '12USD34']) assert.equal(parseCurrency(source, format), undefined, source);
});

test('caret positions follow signed and localized meaningful characters through normalization', () => {
  const format = usd();
  const source = '$-1,234.50', target = '-1234.50';
  assert.deepEqual(Array.from({ length: source.length + 1 }, (_, index) => currencyCaret(source, target, index, format)), [0, 0, 1, 2, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(currencyCaret('$1234.50', '1', 5, format), 1);
  assert.equal(currencyCaret(source, target, source.length + 5, format), target.length);
  const ar = createCurrencyFormat({ currency: 'USD', locale: 'ar-EG' });
  const localized = '١٬٢٣٤٫٥٠', plain = '١٢٣٤٫٥٠';
  assert.deepEqual(Array.from({ length: localized.length + 1 }, (_, index) => currencyCaret(localized, plain, index, ar)), [0, 1, 1, 2, 3, 4, 5, 6, 7]);
});

test('caret maps supplementary-plane currency digits to UTF-16 selection offsets', () => {
  const format = createCurrencyFormat({ currency: 'USD', locale: 'en-US-u-nu-mathbold', precision: 0 });
  assert.equal(format.digits[1], '𝟏');
  const grouped = '𝟏,𝟐𝟑𝟒', plain = '𝟏𝟐𝟑𝟒';
  assert.deepEqual([0, 2, 3, 5, 7, 9].map(offset => currencyCaret(grouped, plain, offset, format)),
    [0, 2, 2, 4, 6, 8]);
  assert.deepEqual([0, 2, 4, 6, 8].map(offset => currencyCaret(plain, grouped, offset, format)),
    [0, 2, 5, 7, 9]);
  assert.equal(currencyCaret(plain, plain, 4, format), 4);
  assert.equal(currencyCaret(grouped, plain, grouped.length + 2, format), plain.length);
});
