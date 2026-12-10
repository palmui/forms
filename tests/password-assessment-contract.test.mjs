import test from 'node:test';
import assert from 'node:assert/strict';
import { createPasswordAssessment } from '../dist/password-assessment.js';

const turn = () => new Promise(resolve => setImmediate(resolve));
const pending = score => ({ status: 'pending', score });
const ready = score => ({ status: 'ready', score });
const idle = { status: 'idle', score: null };

test('disabled and empty evaluations cancel work without invoking another estimator', async () => {
  const assessment = createPasswordAssessment();
  const jobs = [];
  const estimator = (value, context) => new Promise((resolve, reject) => jobs.push({ value, context, resolve, reject }));
  try {
    assessment.evaluate('initial', { estimator });
    assessment.evaluate('disabled', { estimator, enabled: false });
    assert.deepEqual(assessment.getSnapshot(), idle);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].context.signal.aborted, true);
    jobs[0].resolve(4); await turn();
    assert.deepEqual(assessment.getSnapshot(), idle);
    assessment.evaluate('next', { estimator });
    assessment.evaluate('', { estimator });
    assert.equal(jobs.length, 2);
    assert.equal(jobs[1].context.signal.aborted, true);
    jobs[1].reject(new Error('retired')); await turn();
    assert.deepEqual(assessment.getSnapshot(), idle);
    assessment.evaluate('last', { estimator });
    const latest = assessment.getSnapshot();
    assessment.destroy(); assessment.destroy();
    assert.equal(jobs[2].context.signal.aborted, true);
    jobs[2].resolve(3); await turn();
    assert.equal(assessment.getSnapshot(), latest);
    assert.throws(() => assessment.subscribe(() => {}), /destroyed/);
  } finally { assessment.destroy(); }
});

test('debounce caps the delay, captures inputs at evaluation, and normalizes negative delay to immediate execution', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const assessment = createPasswordAssessment(), jobs = [];
  const estimator = (value, context) => { jobs.push({ value, inputs: [...context.userInputs] }); return 0; };
  try {
    const inputs = ['fixture'];
    assessment.evaluate('scheduled', { estimator, debounce: 10000, userInputs: inputs });
    inputs.push('later');
    assert.deepEqual(assessment.getSnapshot(), pending(null));
    t.mock.timers.tick(4999);
    assert.deepEqual(jobs, []);
    t.mock.timers.tick(1);
    await turn();
    assert.deepEqual(jobs, [{ value: 'scheduled', inputs: ['fixture'] }]);
    assert.deepEqual(assessment.getSnapshot(), ready(0));
    assessment.evaluate('immediate', { estimator, debounce: -10 });
    assert.deepEqual(jobs.at(-1), { value: 'immediate', inputs: [] });
    await turn();
    assert.deepEqual(assessment.getSnapshot(), ready(0));
  } finally { assessment.destroy(); t.mock.timers.reset(); }
});

test('pending score is retained only for an identical estimator, effective delay and input sequence', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const estimator = () => 3, replacement = () => 4;
  for (const change of [{ estimator: replacement }, { debounce: 10 }, { userInputs: ['a', 'b'] }]) {
    const assessment = createPasswordAssessment();
    try {
      assessment.evaluate('first', { estimator, userInputs: ['a'] });
      await turn();
      assert.deepEqual(assessment.getSnapshot(), ready(3));
      assessment.evaluate('second', { estimator, userInputs: ['a'], ...change });
      assert.deepEqual(assessment.getSnapshot(), pending(null));
      t.mock.timers.tick(10); await turn();
      assert.deepEqual(assessment.getSnapshot(), ready(change.estimator ? 4 : 3));
    } finally { assessment.destroy(); }
  }
  t.mock.timers.reset();
});

test('reentrant clear and already settled retired promises never publish a stale state', async () => {
  const assessment = createPasswordAssessment(), states = [], jobs = [];
  const stop = assessment.subscribe(() => states.push(assessment.getSnapshot()));
  const estimator = (_, context) => new Promise((resolve, reject) => jobs.push({ context, resolve, reject }));
  try {
    assessment.evaluate('first', { estimator });
    jobs[0].context.signal.addEventListener('abort', () => assessment.evaluate('replacement', { estimator }));
    states.length = 0;
    assessment.clear();
    assert.deepEqual(states, [pending(null)]);
    assert.equal(jobs.length, 2);
    jobs[1].resolve(1);
    assessment.evaluate('third', { estimator });
    await turn();
    assert.deepEqual(states, [pending(null), pending(null)]);
    jobs[2].reject(new Error('obsolete error'));
    assessment.evaluate('fourth', { estimator });
    await turn();
    assert.deepEqual(states, [pending(null), pending(null), pending(null)]);
    jobs[3].resolve(4); await turn();
    assert.deepEqual(states, [pending(null), pending(null), pending(null), ready(4)]);
  } finally { stop(); assessment.destroy(); }
});

test('throwing observers and observer error callbacks cannot prevent a valid score or recovery', async () => {
  const errors = [];
  const assessment = createPasswordAssessment(error => { errors.push(error); throw new Error('error callback failed'); });
  const stop = assessment.subscribe(() => { throw new Error('observer failed'); });
  try {
    assessment.evaluate('first', { estimator: () => { throw new Error('estimate failed'); } });
    await turn();
    assert.deepEqual(assessment.getSnapshot(), { status: 'error', score: null });
    assessment.evaluate('second', { estimator: () => 0 });
    await turn();
    assert.deepEqual(assessment.getSnapshot(), ready(0));
    assert.equal(errors.length, 4);
  } finally { stop(); assessment.destroy(); }
});
