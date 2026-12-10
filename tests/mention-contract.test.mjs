import test from 'node:test';
import assert from 'node:assert/strict';
import { mountMentionInput } from '../dist/mention.js';

test('mention options normalize class tokens and preserve independent element ownership', () => {
  const a = {}, b = {}, calls = [];
  const options = Object.freeze({ dropdownClass: '  custom\tmenu\ncustom palm-ui-mention-dropdown  ', emitInputOnProgrammaticChange: false });
  const create = (element, config) => {
    calls.push(['create', element, config]);
    return { destroy: () => calls.push(['destroy', element]) };
  };
  const one = mountMentionInput(a, create, options);
  const two = mountMentionInput(b, create, {});
  assert.deepEqual(calls, [
    ['create', a, { dropdownClass: 'palm-ui-mention-dropdown custom menu', emitInputOnProgrammaticChange: false }],
    ['create', b, { dropdownClass: 'palm-ui-mention-dropdown', emitInputOnProgrammaticChange: true }],
  ]);
  one.destroy();
  assert.throws(() => mountMentionInput(b, create, {}), /already mounted/);
  const replacement = mountMentionInput(a, create, { dropdownClass: '\t  ' });
  assert.deepEqual(calls.at(-1), ['create', a, { dropdownClass: 'palm-ui-mention-dropdown', emitInputOnProgrammaticChange: true }]);
  one.destroy();
  assert.throws(() => mountMentionInput(a, create, {}), /already mounted/);
  replacement.destroy(); two.destroy();
  assert.deepEqual(calls.filter(call => call[0] === 'destroy'), [['destroy', a], ['destroy', a], ['destroy', b]]);
});

test('mention ownership remains exclusive during reentrant factory and cleanup callbacks', () => {
  const element = {};
  const trace = [];
  const unexpected = () => { assert.fail('a second engine must not be constructed while the first is owned'); };
  let binding;
  binding = mountMentionInput(element, () => {
    assert.throws(() => mountMentionInput(element, unexpected, {}), /already mounted/);
    trace.push('created');
    return { destroy() {
      trace.push('destroy');
      assert.throws(() => mountMentionInput(element, unexpected, {}), /already mounted/);
      binding.destroy();
    } };
  }, {});
  binding.destroy(); binding.destroy();
  assert.deepEqual(trace, ['created', 'destroy']);
  const next = mountMentionInput(element, () => ({ destroy: () => trace.push('replacement') }), {});
  next.destroy();
  assert.deepEqual(trace, ['created', 'destroy', 'replacement']);
});
