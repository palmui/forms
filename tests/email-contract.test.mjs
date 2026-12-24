import test from 'node:test';
import assert from 'node:assert/strict';
import { emailDomain, emailDomains, emailParts, validEmail, cleanEmail, emailSuggestions } from '../dist/email.js';

test('domain suggestions normalize international names and enforce label and hostname limits', () => {
  assert.equal(emailDomain('  @EXAMPLE.COM  '), 'example.com');
  assert.equal(emailDomain('bücher.de'), 'xn--bcher-kva.de');
  assert.equal(emailDomain('a.b'), 'a.b');
  assert.equal(emailDomain('a'.repeat(63) + '.com'), 'a'.repeat(63) + '.com');
  assert.equal(emailDomain('a'.repeat(64) + '.com'), '');
  const longest = ['a'.repeat(63), 'b'.repeat(63), 'c'.repeat(63), 'd'.repeat(61)].join('.');
  assert.equal(longest.length, 253);
  assert.equal(emailDomain(longest), longest);
  assert.equal(emailDomain(longest + 'd'), '');
  for (const invalid of ['', '@', 'a..b', 'a.com.', '-a.com', 'a-.com', '[bad]', 'exa\tmple.com', 'example.com:80', 'example.com?x', 'example.com#x', 'a@example.com', 'a/b', 'a\\b', '%65xample.com']) {
    assert.equal(emailDomain(invalid), '', JSON.stringify(invalid));
  }
  const input = Object.freeze(['Z.example', 'a.example', '@z.example', 'bücher.de', 'xn--bcher-kva.de', 'invalid/path']);
  assert.deepEqual(emailDomains(input), ['z.example', 'a.example', 'xn--bcher-kva.de']);
});

test('email splitting and cleaning preserve editable local spelling and internal characters', () => {
  assert.deepEqual(emailParts('Case+tag'), { localPart: 'Case+tag', domain: '' });
  assert.deepEqual(emailParts('Case+tag@EXAMPLE'), { localPart: 'Case+tag', domain: 'EXAMPLE' });
  assert.deepEqual(emailParts('a@b@c'), { localPart: 'a', domain: 'b@c' });
  assert.deepEqual(emailParts('@'), { localPart: '', domain: '' });
  assert.equal(cleanEmail('\t  Case+tag@Ex\r\nample.com\f '), 'Case+tag@Example.com');
  assert.equal(cleanEmail(' a b@example.com '), 'a b@example.com');
  assert.equal(cleanEmail('\u00a0a@example.com\u00a0'), '\u00a0a@example.com\u00a0');
});

test('email syntax accepts HTML-compatible single-label domains and rejects malformed addresses', () => {
  for (const address of ['A+tag@EXAMPLE.COM', 'a@b', 'a@localhost', 'a@a-b.example', 'a@' + 'x'.repeat(63), 'a@xn--bcher-kva.de']) {
    assert.equal(validEmail(address), true, address);
  }
  for (const address of ['', '@example.com', 'a@', 'a b@example.com', 'a@@example.com', 'a@-example.com', 'a@example-.com', 'a@a..b', 'a@a.', 'a@' + 'x'.repeat(64), 'a@bücher.de']) {
    assert.equal(validEmail(address), false, address);
  }
});

test('suggestions require a valid local part, use prefix matching and preserve preset order', () => {
  const presets = Object.freeze(['z.example', '@EXAMPLE.com', 'example.net', 'example.com', 'mail.example.com', 'not/a/domain']);
  assert.deepEqual(emailSuggestions('Case+tag@', presets), [
    { domain: 'z.example', address: 'Case+tag@z.example' },
    { domain: 'example.com', address: 'Case+tag@example.com' },
    { domain: 'example.net', address: 'Case+tag@example.net' },
    { domain: 'mail.example.com', address: 'Case+tag@mail.example.com' },
  ]);
  assert.deepEqual(emailSuggestions('Case+tag@EX', presets), [
    { domain: 'example.com', address: 'Case+tag@example.com' },
    { domain: 'example.net', address: 'Case+tag@example.net' },
  ]);
  assert.deepEqual(emailSuggestions('Case+tag@EXAMPLE.COM', presets), []);
  for (const input of ['Case+tag', '@ex', 'bad local@ex', 'a@@ex', 'a\n@ex', 'a@missing']) assert.deepEqual(emailSuggestions(input, presets), [], input);
});

test('numeric domain labels remain literal in normalized email suggestions', () => {
  for (const domain of ['010', '127.1', '123.example', 'mail.123', '0x10']) {
    assert.equal(validEmail('User@' + domain), true, domain);
    assert.equal(emailDomain(domain), domain, domain);
    assert.deepEqual(emailSuggestions('User@', [domain]), [{domain, address:'User@' + domain}]);
  }
  assert.deepEqual(emailDomains(['010', '010', 'EXAMPLE.COM', 'bücher.de']),
    ['010', 'example.com', 'xn--bcher-kva.de']);
});
