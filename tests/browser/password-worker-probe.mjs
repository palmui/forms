// Deterministic test endpoint for the real Worker transport. It exercises
// message ordering, cancellation and structured clone, not password scoring.
const pending = new Set();
self.onmessage = ({ data }) => {
  if (data.kind === 'reply') {
    if (!pending.delete(data.id)) throw new Error('Unknown test request');
    self.postMessage({ id: data.id, score: data.score });
  } else if (data.kind === 'fail') {
    throw new Error('Test worker failure');
  } else {
    pending.add(data.id);
    self.postMessage({ kind: 'received', requestId: data.id, value: data.value, userInputs: data.userInputs });
  }
};
