import test from 'node:test';
import assert from 'node:assert/strict';
import { createNumberController } from '../dist/index.js';

const snapshot = (value, draft, error = null) => ({ value, draft, valid: error === null, error });

test('required number distinguishes empty, incomplete and below-minimum drafts', () => {
  const values = [];
  const c = createNumberController({ required: true, min: 2, max: 8, onChange: v => values.push(v) });
  try {
    assert.deepEqual(c.getSnapshot(), snapshot(null, '', 'required'));
    c.edit('-');
    assert.deepEqual(c.getSnapshot(), snapshot(null, '-', 'number'));
    c.commit();
    assert.deepEqual(c.getSnapshot(), snapshot(null, '', 'required'));
    c.edit('1');
    assert.deepEqual(c.getSnapshot(), snapshot(1, '1', 'min'));
    c.commit();
    assert.deepEqual(c.getSnapshot(), snapshot(2, '2'));
    c.edit('');
    assert.deepEqual(c.getSnapshot(), snapshot(null, '', 'required'));
    c.commit();
    assert.deepEqual(c.getSnapshot(), snapshot(null, '', 'required'));
    assert.deepEqual(values, [1, 2, null]);
  } finally { c.destroy(); }
});

test('configure revalidates the draft and blocks user commands under an invalid range', () => {
  const changes = [];
  const onChange = v => changes.push(v);
  const c = createNumberController({ value: 4, min: 0, max: 10, onChange });
  try {
    c.edit('4.0');
    c.configure({ min: 5, max: 3, onChange });
    assert.deepEqual(c.getSnapshot(), snapshot(4, '4.0', 'range'));
    const blocked = c.getSnapshot();
    c.edit('6'); c.commit(); c.step(1);
    assert.equal(c.getSnapshot(), blocked);
    c.configure({ min: 5, max: 10, onChange });
    assert.deepEqual(c.getSnapshot(), snapshot(4, '4.0', 'min'));
    c.commit();
    assert.deepEqual(c.getSnapshot(), snapshot(5, '5'));
    assert.deepEqual(changes, [5]);
  } finally { c.destroy(); }
});

test('disabled and readonly modes discard incomplete edits but accept authoritative replacements', () => {
  for (const mode of ['disabled', 'readonly']) {
    const changes = [];
    const onChange = v => changes.push(v);
    const c = createNumberController({ value: 3, min: 0, max: 5, onChange });
    try {
      c.edit('-');
      assert.deepEqual(c.getSnapshot(), snapshot(3, '-', 'number'));
      c.configure({ [mode]: true, min: 0, max: 5, onChange });
      assert.deepEqual(c.getSnapshot(), snapshot(3, '3'));
      c.edit('4'); c.commit(); c.step(1);
      assert.deepEqual(c.getSnapshot(), snapshot(3, '3'));
      c.setValue(7);
      assert.deepEqual(c.getSnapshot(), snapshot(7, '7'));
      c.configure({ min: 0, max: 5, onChange });
      assert.deepEqual(c.getSnapshot(), snapshot(7, '7', 'max'));
      c.commit();
      assert.deepEqual(c.getSnapshot(), snapshot(5, '5'));
      assert.deepEqual(changes, [5], mode);
    } finally { c.destroy(); }
  }
});

test('number stepping handles a missing value, decimal multiplier, limits and default increment', () => {
  const changes = [];
  const c = createNumberController({ min: -2, max: 2, step: 0.25, onChange: v => changes.push(v) });
  try {
    c.step(1, 3);
    assert.deepEqual(c.getSnapshot(), snapshot(0.75, '0.75'));
    c.step(-1, 20);
    assert.deepEqual(c.getSnapshot(), snapshot(-2, '-2'));
    c.step(-1);
    assert.deepEqual(changes, [0.75, -2]);
    for (const step of [0, -1, NaN, Infinity, undefined]) {
      c.configure({ min: -2, max: 2, step });
      c.setValue(0);
      c.step(1);
      assert.deepEqual(c.getSnapshot(), snapshot(1, '1'));
    }
    const before = c.getSnapshot();
    assert.throws(() => c.step(1, 0), RangeError);
    assert.equal(c.getSnapshot(), before);
  } finally { c.destroy(); }
});

test('number subscriptions observe draft changes independently of committed value events', () => {
  const values = [], states = [];
  const c = createNumberController({ value: 2, onChange: v => values.push(v) });
  const stop = c.subscribe(() => states.push(c.getSnapshot()));
  try {
    assert.deepEqual(states, []);
    const initial = c.getSnapshot();
    assert.ok(Object.isFrozen(initial));
    c.setValue(2);
    assert.equal(c.getSnapshot(), initial);
    c.edit('2.0');
    c.edit('2.0');
    c.edit('2.5');
    c.setValue(4);
    c.reset();
    assert.deepEqual(states, [
      snapshot(2, '2.0'), snapshot(2.5, '2.5'),
      snapshot(4, '4'), snapshot(2, '2'),
    ]);
    assert.deepEqual(values, [2.5, 2]);
    stop(); stop();
    c.setValue(NaN);
    assert.deepEqual(c.getSnapshot(), snapshot(null, ''));
    assert.equal(states.length, 4);
  } finally { stop(); c.destroy(); }
});

test('reentrant authoritative replacement and disposal suppress stale number change events', () => {
  for (const destroy of [false, true]) {
    const changes = [];
    const c = createNumberController({ value: 1, onChange: v => changes.push(v) });
    const stop = c.subscribe(() => {
      if (c.getSnapshot().value !== 2) return;
      if (destroy) c.destroy();
      else c.setValue(3);
    });
    try {
      c.edit('2');
      assert.deepEqual(c.getSnapshot(), destroy ? snapshot(2, '2') : snapshot(3, '3'));
      assert.deepEqual(changes, []);
      c.destroy();
      const last = c.getSnapshot();
      c.configure({ min: 100 }); c.setValue(100); c.edit('9'); c.commit(); c.step(1); c.reset();
      assert.equal(c.getSnapshot(), last);
      assert.throws(() => c.subscribe(() => {}), /destroyed/);
    } finally { stop(); c.destroy(); }
  }
});
