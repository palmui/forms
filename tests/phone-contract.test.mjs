import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneCountry, phoneCountries, readPhone, maskPhone, phonePlaceholder } from '../dist/index.js';

test('phone country options filter unsupported countries, deduplicate and honor caller labels', () => {
  assert.equal(phoneCountry('US'), 'US');
  assert.equal(phoneCountry('ZZ'), 'ES');
  const options = phoneCountries('invalid_locale', ['US', 'ES', 'US', 'ZZ', 'GB'], {
    US: 'A North America', GB: 'B Britain', ES: 'C Spain',
  });
  assert.deepEqual(options, [
    { code: 'US', name: 'A North America', callingCode: '+1' },
    { code: 'GB', name: 'B Britain', callingCode: '+44' },
    { code: 'ES', name: 'C Spain', callingCode: '+34' },
  ]);
  assert.deepEqual(phoneCountries('en', ['ZZ']), []);
  const all = phoneCountries('en');
  assert.deepEqual(phoneCountries('en', []), all);
  assert.equal(new Set(all.map(option => option.code)).size, all.length);
  assert.ok(all.some(option => option.code === 'ES' && option.callingCode === '+34'));
});

test('phone reading separates canonical international value from national presentation', () => {
  const local = readPhone('415 555 2671', 'US', false);
  assert.equal(local.country, 'US');
  assert.equal(local.callingCode, '+1');
  assert.equal(local.nationalNumber, '4155552671');
  assert.equal(local.value, '+14155552671');
  assert.equal(local.isPossible, true);
  assert.equal(local.formatted.replace(/\D/g, ''), '4155552671');
  const imported = readPhone('+1 (415) 555-2671', 'ES', true);
  assert.equal(imported.country, 'US');
  assert.equal(imported.callingCode, '+1');
  assert.equal(imported.nationalNumber, '4155552671');
  assert.equal(imported.value, '+14155552671');
  assert.equal(imported.isPossible, true);
  assert.ok(imported.formatted.startsWith('+1'));
  assert.equal(imported.formatted.replace(/\D/g, ''), '14155552671');
});

test('empty and incomplete phone drafts are not possible complete numbers', () => {
  assert.deepEqual(readPhone('', 'US', false), {
    country: 'US', callingCode: '+1', nationalNumber: '', value: '', formatted: '', isPossible: false,
  });
  const partial = readPhone('415', 'US', false);
  assert.equal(partial.value, '+1415');
  assert.equal(partial.nationalNumber, '415');
  assert.equal(partial.isPossible, false);
  const fallback = readPhone('', 'ZZ', true);
  assert.equal(fallback.country, 'ES');
  assert.equal(fallback.callingCode, '+34');
  assert.equal(fallback.value, '');
});

test('phone edits constrain length without silently truncating external values', () => {
  const raw = '4155552671123';
  const external = readPhone(raw, 'US', true);
  assert.equal(external.nationalNumber, raw);
  assert.equal(external.value, '+1' + raw);
  assert.equal(external.isPossible, false);
  const masked = maskPhone(raw, 'US', true);
  assert.equal(masked.nationalNumber, '4155552671');
  assert.equal(masked.value, '+14155552671');
  assert.equal(masked.isPossible, true);
  const russian = maskPhone('+791234567891234', 'RU', true);
  assert.equal(russian.callingCode, '+7');
  assert.equal(russian.nationalNumber, '9123456789');
  assert.equal(russian.value, '+79123456789');
});

test('phone placeholders preserve the country calling code only in international presentation', () => {
  for (const [country, code] of [['US', '+1'], ['ES', '+34'], ['GB', '+44']]) {
    const international = phonePlaceholder(country, true);
    const national = phonePlaceholder(country, false);
    assert.ok(international.startsWith(code + ' '), country);
    assert.ok(national.length > 0, country);
    assert.equal(national.startsWith('+'), false, country);
    assert.equal(international.replace(/\D/g, ''), code.slice(1) + national.replace(/\D/g, ''), country);
  }
});
