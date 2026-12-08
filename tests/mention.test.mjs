import assert from 'node:assert/strict';
import test from 'node:test';
import { mountMentionInput } from '../dist/mention.js';

test('decorates engine options, preserves caller options and owns cleanup', () => {
  const element = {};
  const options = Object.freeze({ dropdownClass: 'custom palm-ui-mention-dropdown', trigger: '#' });
  let calls = 0;
  const engine = { destroy() { calls++; } };
  const create = (target, configured) => {
    assert.equal(target, element);
    assert.deepEqual(configured, { dropdownClass: 'palm-ui-mention-dropdown custom', trigger: '#', emitInputOnProgrammaticChange: true });
    return engine;
  };
  const binding = mountMentionInput(element, create, options);
  assert.equal(binding.instance, engine);
  assert.throws(() => mountMentionInput(element, create, options), /already mounted/);
  binding.destroy(); binding.destroy();
  assert.equal(calls, 1);
  mountMentionInput(element, create, options).destroy();
  assert.equal(calls, 2);
});
test('failed mount releases ownership and false input emission is preserved', () => {
  const element = {};
  assert.throws(() => mountMentionInput(element, () => { throw Error('engine'); }, {}), /engine/);
  const binding = mountMentionInput(element, (_, options) => {
    assert.equal(options.emitInputOnProgrammaticChange, false);
    return { destroy() { throw Error('cleanup'); } };
  }, { emitInputOnProgrammaticChange: false });
  assert.throws(() => binding.destroy(), /cleanup/);
  mountMentionInput(element, () => ({ destroy() {} }), {}).destroy();
});
