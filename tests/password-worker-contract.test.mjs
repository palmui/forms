import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { createPasswordWorkerEstimator } from '../dist/password-worker.js';

const turn = () => new Promise(resolve => setImmediate(resolve));
const context = (generation, userInputs = []) => {
  const controller = new AbortController();
  return { controller, signal: controller.signal, generation, userInputs };
};
function observed(promise) {
  const state = { status: 'pending' };
  promise.then(value => Object.assign(state, { status: 'resolved', value }), error => Object.assign(state, { status: 'rejected', name: error.name, message: error.message }));
  return state;
}
function fixture(progress) {
  const workers = [];
  const estimator = createPasswordWorkerEstimator(() => {
    const worker = { sent: [], terminated: 0, postMessage(request) { this.sent.push(structuredClone(request)); }, terminate() { this.terminated++; } };
    workers.push(worker); return worker;
  }, progress);
  return { workers, estimator };
}
const listeners = signal => getEventListeners(signal, 'abort').length;

test('worker is lazy, sends the exact newest queued request and rejects superseded waiting work', async () => {
  const updates = [], { workers, estimator } = fixture((score, generation) => updates.push([score, generation]));
  const first = context(10, ['fixture-a']), middle = context(20), last = context(30, ['fixture-b']);
  try {
    assert.equal(workers.length, 0);
    const canceled = context(0); canceled.controller.abort();
    const skipped = observed(estimator.estimate('canceled', canceled)); await turn();
    assert.equal(skipped.name, 'AbortError'); assert.equal(workers.length, 0);
    const active = observed(estimator.estimate('first', first));
    const worker = workers[0];
    const waiting = observed(estimator.estimate('middle', middle));
    const latest = observed(estimator.estimate('last', last)); await turn();
    assert.equal(waiting.name, 'AbortError'); assert.equal(listeners(middle.signal), 0);
    assert.equal(worker.sent.length, 1);
    assert.deepEqual(worker.sent[0], { id: worker.sent[0].id, value: 'first', userInputs: ['fixture-a'] });
    const id = worker.sent[0].id;
    for (const data of [null, undefined, 'invalid', {}, { id: id + 100, score: 2 }]) worker.onmessage({ data });
    await turn();
    assert.equal(active.status, 'pending'); assert.equal(worker.sent.length, 1);
    worker.onmessage({ data: { id, score: 0 } }); await turn();
    assert.deepEqual(active, { status: 'resolved', value: 0 });
    assert.equal(listeners(first.signal), 0);
    assert.equal(worker.sent.length, 2);
    assert.notEqual(worker.sent[1].id, id);
    assert.deepEqual(worker.sent[1], { id: worker.sent[1].id, value: 'last', userInputs: ['fixture-b'] });
    worker.onmessage({ data: { id, score: 1 } }); await turn();
    assert.equal(latest.status, 'pending');
    worker.onmessage({ data: { id: worker.sent[1].id, score: 4 } }); await turn();
    assert.deepEqual(latest, { status: 'resolved', value: 4 });
    assert.equal(listeners(last.signal), 0);
    assert.deepEqual(updates, []);
  } finally { estimator.dispose(); }
});

test('aborted waiting requests never run and retired active results report only valid progress', async () => {
  const updates = [], { workers, estimator } = fixture((score, generation) => updates.push([score, generation]));
  try {
    for (const score of [0, 4, -1, 5, 2.5, NaN, '3']) {
      const active = context(101), waiting = context(202);
      const result = observed(estimator.estimate('active', active));
      const worker = workers[0], before = worker.sent.length;
      const queued = observed(estimator.estimate('waiting', waiting));
      waiting.controller.abort(); active.controller.abort(); await turn();
      assert.equal(queued.name, 'AbortError'); assert.equal(result.name, 'AbortError');
      assert.equal(listeners(active.signal), 0); assert.equal(listeners(waiting.signal), 0);
      worker.onmessage({ data: { id: worker.sent.at(-1).id, score } }); await turn();
      assert.equal(worker.sent.length, before);
    }
    assert.deepEqual(updates, [[0, 101], [4, 101]]);
  } finally { estimator.dispose(); }
});

test('invalid replies reject the active job and a transport error rejects both active and waiting jobs', async () => {
  const { workers, estimator } = fixture();
  try {
    for (const reply of [{ score: -1 }, { score: 5 }, { score: 2.5 }, { score: NaN }, { score: '3' }, { error: 'failed' }]) {
      const ctx = context(1), result = observed(estimator.estimate('invalid', ctx));
      const worker = workers[0];
      worker.onmessage({ data: { id: worker.sent.at(-1).id, ...reply } }); await turn();
      assert.equal(result.status, 'rejected'); assert.match(result.message, /estimate failed/);
      assert.equal(listeners(ctx.signal), 0);
    }
    const a = context(2), b = context(3);
    const active = observed(estimator.estimate('active', a)), queued = observed(estimator.estimate('queued', b));
    const retired = workers[0];
    retired.onmessageerror(); await turn();
    assert.match(active.message, /Invalid.*response/);
    assert.match(queued.message, /Invalid.*response/);
    assert.equal(listeners(a.signal), 0); assert.equal(listeners(b.signal), 0);
    assert.equal(retired.terminated, 1);
    const next = observed(estimator.estimate('recovered', context(4)));
    assert.equal(workers.length, 2);
    workers[1].onmessage({ data: { id: workers[1].sent[0].id, score: 2 } }); await turn();
    assert.deepEqual(next, { status: 'resolved', value: 2 });
  } finally { estimator.dispose(); }
});

test('worker factory and postMessage errors reject rather than strand a job; disposal cancels active and queued work', async () => {
  let calls = 0;
  const workers = [];
  const estimator = createPasswordWorkerEstimator(() => {
    if (++calls === 1) throw new Error('factory failed');
    const worker = { terminated: 0, sent: [], postMessage(request) { if (calls === 2) throw new Error('transport failed'); this.sent.push(request); }, terminate() { this.terminated++; } };
    workers.push(worker); return worker;
  });
  try {
    for (let i = 0; i < 2; i++) {
      const result = observed(estimator.estimate('failure', context(i))); await turn();
      assert.match(result.message, /worker unavailable/);
    }
    assert.equal(workers[0].terminated, 1);
    const a = context(2), b = context(3);
    const active = observed(estimator.estimate('active', a)), queued = observed(estimator.estimate('queued', b));
    estimator.dispose(); estimator.dispose(); await turn();
    assert.equal(active.name, 'AbortError'); assert.equal(queued.name, 'AbortError');
    assert.equal(listeners(a.signal), 0); assert.equal(listeners(b.signal), 0);
    assert.equal(workers[1].terminated, 1);
    const after = observed(estimator.estimate('disposed', context(4))); await turn();
    assert.equal(after.name, 'AbortError'); assert.equal(calls, 3);
  } finally { estimator.dispose(); }
});

test('a throwing progress observer does not strand a newer queued worker request', async () => {
  const { workers, estimator } = fixture(() => { throw new Error('progress callback failed'); });
  try {
    const a = context(1), old = observed(estimator.estimate('old', a));
    a.controller.abort(); await turn(); assert.equal(old.name, 'AbortError');
    const next = observed(estimator.estimate('next', context(2)));
    const worker = workers[0];
    try { worker.onmessage({ data: { id: worker.sent[0].id, score: 3 } }); }
    catch (error) { assert.match(error.message, /progress callback failed/); }
    assert.equal(worker.sent.length, 2);
    worker.onmessage({ data: { id: worker.sent[1].id, score: 4 } }); await turn();
    assert.deepEqual(next, { status: 'resolved', value: 4 });
  } finally { estimator.dispose(); }
});

test('synchronous worker factory reentry retains only the newest queued estimate and retires the worker', async () => {
  const workers = [], outer = context(1), nested = context(2);
  let inner;
  const estimator = createPasswordWorkerEstimator(() => {
    const worker = { sent: [], terminated: 0, postMessage(request) { this.sent.push(request); }, terminate() { this.terminated++; } };
    workers.push(worker);
    if (workers.length === 1) inner = observed(estimator.estimate('nested', nested));
    return worker;
  });
  try {
    const first = observed(estimator.estimate('outer', outer));
    await turn();
    assert.equal(first.name, 'AbortError');
    const sent = workers.flatMap(worker => worker.sent.map(request => ({ worker, request })));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].request.value, 'nested');
    sent[0].worker.onmessage({ data: { id: sent[0].request.id, score: 3 } });
    await turn();
    assert.deepEqual(inner, { status: 'resolved', value: 3 });
    assert.equal(listeners(outer.signal), 0);
    assert.equal(listeners(nested.signal), 0);
    estimator.dispose();
    assert.deepEqual(workers.map(worker => worker.terminated), [1]);
  } finally { estimator.dispose(); nested.controller.abort(); }
});

test('disposing from the worker factory retires the returned worker and rejects the estimate', async () => {
  const ctx = context(1);
  const worker = { terminated: 0, sent: [], postMessage(request) { this.sent.push(request); }, terminate() { this.terminated++; } };
  const estimator = createPasswordWorkerEstimator(() => {
    estimator.dispose();
    return worker;
  });
  try {
    const result = observed(estimator.estimate('fixture', ctx));
    await turn();
    assert.equal(result.name, 'AbortError');
    assert.equal(listeners(ctx.signal), 0);
    assert.equal(worker.sent.length, 0);
    assert.equal(worker.terminated, 1);
  } finally { estimator.dispose(); }
});

test('aborting in the worker factory does not dispatch canceled work and allows another estimate', async () => {
  const ctx = context(1), next = context(2), workers = [];
  const estimator = createPasswordWorkerEstimator(() => {
    const worker = { sent: [], terminated: 0, postMessage(request) { this.sent.push(request); }, terminate() { this.terminated++; } };
    workers.push(worker);
    if (workers.length === 1) ctx.controller.abort();
    return worker;
  });
  try {
    const canceled = observed(estimator.estimate('canceled', ctx));
    await turn();
    assert.equal(canceled.name, 'AbortError');
    assert.equal(listeners(ctx.signal), 0);
    assert.equal(workers.flatMap(worker => worker.sent).length, 0);
    const latest = observed(estimator.estimate('next', next));
    const worker = workers.at(-1);
    assert.equal(worker.sent.length, 1);
    worker.onmessage({ data: { id: worker.sent[0].id, score: 2 } });
    await turn();
    assert.deepEqual(latest, { status: 'resolved', value: 2 });
    assert.equal(listeners(next.signal), 0);
  } finally { estimator.dispose(); }
  assert.ok(workers.every(worker => worker.terminated === 1));
});
