import test from 'node:test';
import assert from 'node:assert/strict';
import { createTagInputRules, tagKey, tagLimit, tagSeparator } from '../dist/index.js';

test('literal longest-first separators, whitespace and Unicode matching', () => {
  assert.equal(tagKey('  CAFÉ   Noël '), 'cafe noel');
  assert.deepEqual('a||b|c.d'.split(tagSeparator(['|', '||', '.', ''])), ['a','b','c','d']);
  assert.equal(tagSeparator(['']), undefined);
  for (const value of [undefined, NaN, Infinity, -2, 0]) assert.equal(tagLimit(value), 0);
  assert.equal(tagLimit(3.9), 3);
});

test('canonical options, search keywords, duplicate suggestion identity and disabled entries', () => {
  const rules = createTagInputRules({ suggestions: [
    { value:'cafe', label:'Café', keywords:['Coffee'] },
    { value:'CAFÉ', label:'Other' },
    { value:'blocked', disabled:true },
    'Tea',
  ], restrictToSuggestions:true });
  assert.equal(rules.display('CAFÉ'), 'Café');
  assert.deepEqual(rules.filter('coff', []).map(x=>x.value), ['cafe']);
  assert.deepEqual(rules.filter('', ['CAFÉ']).map(x=>x.value), ['blocked','Tea']);
  assert.deepEqual(rules.candidate('Café', []), {accepted:true,value:'cafe'});
  assert.equal(rules.candidate('blocked', []).rejection.reason, 'notInList');
  assert.equal(rules.candidate('unknown', []).rejection.reason, 'notInList');
  assert.equal(createTagInputRules({suggestions:[{value:'blocked',disabled:true}]}).candidate('blocked',[]).accepted,false);
});

test('batch append retains invalid drafts, skips duplicate bulk items, and respects max', () => {
  const current = Object.freeze(['Café']);
  const rules = createTagInputRules({ max:2, validate:tag=>tag==='bad'?'Invalid custom message':true });
  const result = rules.append(['  cafe ', 'bad', '  New   tag ', 'overflow', ''], current);
  assert.deepEqual(result.values, ['Café','New tag']);
  assert.deepEqual(result.added, ['New tag']);
  assert.deepEqual(result.rejected, ['bad','overflow']);
  assert.deepEqual(result.rejections.map(x=>x.reason), ['duplicate','invalid','limit']);
  assert.equal(result.rejections[1].detail,'Invalid custom message');
  assert.deepEqual(current,['Café']);
  assert.deepEqual(rules.append(['cafe'],current).rejected,['cafe']);
});

test('transforms precede validation, validators see a snapshot, and edit excludes original', () => {
  const rules = createTagInputRules({
    max:2, transform:tag=>tag.toLowerCase(), validate:(tag,values)=>{ values.push('mutated'); return tag!=='forbidden'; }
  });
  assert.deepEqual(rules.append([' A ','B'],[]).values,['a','b']);
  assert.deepEqual(rules.candidate(' B ', ['a']),{accepted:true,value:'b'});
  assert.equal(rules.candidate('A',['a']).rejection.reason,'duplicate');
  assert.equal(rules.candidate('forbidden',[]).rejection.reason,'invalid');
  assert.deepEqual(createTagInputRules({allowDuplicates:true}).append(['x','X'],['x']).values,['x','x','X']);
});
