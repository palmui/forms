import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTag, createTagInputRules, tagKey, tagLimit, tagSeparator } from '../dist/tag-input.js';

test('tag normalization supports compatibility forms and all configured literal separators', () => {
  assert.equal(cleanTag('\t A\u00a0  B\n'), 'A B');
  assert.equal(tagKey('ＦＯＯ ﬃ CAFÉ'), 'foo ffi cafe');
  for (const invalid of ['3', null, true]) assert.equal(tagLimit(invalid), 0);
  assert.equal(tagLimit(0.9), 0);
  const delimiters = Object.freeze(['*', '+', '[', ']', '(', ')', '?', '\\', '^', '$', '{', '}', '.', '|', '||', '']);
  assert.deepEqual('a||b*c+d[e]f(g)h?i\\j^k$l{m}n.o|p'.split(tagSeparator(delimiters)), 'abcdefghijklmnop'.split(''));
  assert.equal(tagSeparator([]), undefined);
});

test('suggestion snapshots preserve first identities and distinguish actual values from labels', () => {
  const keywords = ['Coffee house'];
  const option = { value: 'coffee', label: 'Café', keywords };
  const rules = createTagInputRules({ restrictToSuggestions: true, suggestions: [
    option, { value: 'COFFEE', label: 'Duplicate' }, { value: 'tea', label: 'Café' },
    { value: 'match', label: 'coffee' }, { value: 'blocked', label: 'Unavailable', disabled: true }, ' ', 'plain',
  ] });
  option.label = 'Changed'; keywords[0] = 'Changed keyword';
  assert.deepEqual(rules.suggestions.map(item => item.value), ['coffee', 'tea', 'match', 'blocked', 'plain']);
  assert.equal(rules.display(' COFFEE '), 'Café');
  assert.equal(rules.display('  Unknown Tag '), '  Unknown Tag ');
  assert.deepEqual(rules.filter('AFÉ', []).map(item => item.value), ['coffee', 'tea']);
  assert.deepEqual(rules.filter('HOUSE', []).map(item => item.value), ['coffee']);
  assert.deepEqual(rules.filter('Changed', []), []);
  assert.deepEqual(rules.candidate('Café', []), { accepted: true, value: 'coffee' });
  assert.deepEqual(rules.candidate('coffee', []), { accepted: true, value: 'coffee' });
  assert.deepEqual(rules.candidate('Café', ['COFFEE']), { accepted: false, rejection: { raw: 'Café', value: 'coffee', reason: 'duplicate' } });
  assert.deepEqual(rules.candidate('Unavailable', []), { accepted: false, rejection: { raw: 'Unavailable', value: 'Unavailable', reason: 'notInList' } });
  const duplicates = createTagInputRules({ allowDuplicates: true, suggestions: ['Tea', 'Coffee'] });
  assert.deepEqual(duplicates.filter('ea', ['TEA']).map(item => item.value), ['Tea']);
});

test('candidate validation receives normalized text and an isolated snapshot only after preliminary checks', () => {
  const transformations = [], validation = [];
  const rules = createTagInputRules({
    max: 2, restrictToSuggestions: true, suggestions: ['one', 'two', 'three', { value: 'blocked', disabled: true }],
    transform: value => { transformations.push(value); return '  ' + value.toLowerCase() + '  '; },
    validate: (value, current) => { validation.push([value, [...current]]); current.push('ignored'); return value === 'two' ? '' : true; },
  });
  assert.deepEqual(rules.candidate('  ONE  ', []), { accepted: true, value: 'one' });
  assert.deepEqual(rules.candidate(' TWO ', ['one']), { accepted: false, rejection: { raw: ' TWO ', value: 'two', reason: 'invalid' } });
  for (const [raw, current, expected] of [['one', ['one', 'three'], 'duplicate'], ['three', ['one', 'two'], 'limit'], ['blocked', [], 'notInList'], ['unknown', [], 'notInList'], ['   ', [], 'invalid']]) {
    assert.deepEqual(rules.candidate(raw, current), { accepted: false, rejection: { raw, value: raw, reason: expected } });
  }
  assert.deepEqual(transformations, ['ONE', 'TWO', 'one', 'three', 'blocked', 'unknown', '']);
  assert.deepEqual(validation, [['one', []], ['two', ['one']]]);
  const free = createTagInputRules({ transform: text => '  ' + text.toUpperCase() + '   tag  ' });
  assert.deepEqual(free.candidate('new', []), { accepted: true, value: 'NEW tag' });
  assert.deepEqual(createTagInputRules().candidate('   ', []), { accepted: false, rejection: { raw: '   ', value: '   ', reason: 'invalid' } });
});

test('batch insertion rejects duplicates of newly added values and retains original invalid draft spelling', () => {
  const current = Object.freeze(['existing']);
  const entries = Object.freeze(['  New  ', 'ＮＥＷ', '   ', '  bad   value  ', 'last', 'overflow']);
  const calls = [];
  const rules = createTagInputRules({ max: 3, validate(value, values) { calls.push([value, [...values]]); return value === 'bad value' ? 'Rejected' : true; } });
  assert.deepEqual(rules.append(entries, current), {
    values: ['existing', 'New', 'last'], added: ['New', 'last'], rejected: ['bad   value', 'overflow'],
    rejections: [
      { raw: 'ＮＥＷ', value: 'ＮＥＷ', reason: 'duplicate' },
      { raw: '  bad   value  ', value: 'bad value', reason: 'invalid', detail: 'Rejected' },
      { raw: 'overflow', value: 'overflow', reason: 'limit' },
    ],
  });
  assert.deepEqual(calls, [['New', ['existing']], ['bad value', ['existing', 'New']], ['last', ['existing', 'New']]]);
  assert.deepEqual(rules.append(['  EXISTING  '], current), {
    values: ['existing'], added: [], rejected: ['EXISTING'], rejections: [{ raw: '  EXISTING  ', value: 'EXISTING', reason: 'duplicate' }],
  });
  assert.deepEqual(rules.append(['   '], current), { values: ['existing'], added: [], rejected: [], rejections: [] });
  assert.deepEqual(current, ['existing']);
});

test('returned suggestion records cannot desynchronize the acceptance index and filtering', () => {
  const rules = createTagInputRules({ restrictToSuggestions: true, suggestions: [
    { value: 'alpha', label: 'Alpha', keywords: ['first'] },
    { value: 'blocked', label: 'Blocked', disabled: true },
  ] });
  // Mutate both public result surfaces, including nested keywords. The
  // public item type permits mutation but the rule index owns its records.
  const filtered = rules.filter('', []);
  filtered[0].value = 'beta';
  filtered[0].label = 'Changed';
  filtered[0].keywords[0] = 'changed keyword';
  filtered[1].disabled = false;
  const listed = rules.suggestions;
  listed[0].value = 'gamma';
  listed[0].keywords[0] = 'other keyword';
  listed[1].disabled = false;
  listed.pop();
  assert.deepEqual(rules.suggestions, [
    { value: 'alpha', label: 'Alpha', keywords: ['first'] },
    { value: 'blocked', label: 'Blocked', disabled: true },
  ]);
  assert.deepEqual(rules.filter('first', []).map(option => option.value), ['alpha']);
  assert.deepEqual(rules.filter('changed', []), []);
  assert.equal(rules.display('alpha'), 'Alpha');
  assert.deepEqual(rules.candidate('Alpha', []), { accepted: true, value: 'alpha' });
  assert.deepEqual(rules.candidate('alpha', []), { accepted: true, value: 'alpha' });
  for (const value of ['beta', 'gamma', 'blocked']) {
    assert.equal(rules.candidate(value, []).rejection.reason, 'notInList');
  }
  assert.deepEqual(rules.filter('', ['alpha']).map(option => option.value), ['blocked']);
  const result = rules.append(['beta', 'gamma', 'alpha', 'Alpha', 'blocked'], []);
  assert.deepEqual(result.values, ['alpha']);
  assert.deepEqual(result.added, ['alpha']);
  assert.deepEqual(result.rejections.map(item => item.reason), ['notInList', 'notInList', 'duplicate', 'notInList']);
});
