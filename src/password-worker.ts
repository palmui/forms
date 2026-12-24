import type { PasswordStrengthContext, PasswordStrengthScore } from './password.types.js'
import type { StrengthRequest, StrengthResponse } from './password.types.js'

export interface WorkerContext extends PasswordStrengthContext { generation: number }
interface Job {
  id: number
  value: string
  context: WorkerContext
  resolve(score: PasswordStrengthScore): void
  reject(error: Error): void
  abort(): void
}
/** One lazy worker per mounted password field; only the newest waiting job is kept. */
export function createPasswordWorkerEstimator(createWorker: () => Worker, progress?: (score: PasswordStrengthScore, generation: number) => void) {
  let worker: Worker | undefined, serial = 0, inFlight: { id: number; generation: number } | undefined
  let current: Job | undefined, queued: Job | undefined, disposed = false, creating = false
  const aborted = () => new DOMException('Password estimate canceled', 'AbortError')
  function detach(job: Job) { job.context.signal.removeEventListener('abort', job.abort) }
  function fail(error: Error) {
    if (current) { detach(current); current.reject(error); current = undefined }
    if (queued) { detach(queued); queued.reject(error); queued = undefined }
    const previous = worker
    worker = undefined; inFlight = undefined
    if (previous) {
      previous.onmessage = null
      previous.onerror = null
      previous.onmessageerror = null
      previous.terminate()
    }
  }
  function flush() {
    if (disposed || creating || inFlight !== undefined || !queued) return
    try {
      if (!worker) {
        // The user-supplied factory may synchronously enqueue a newer
        // estimate, abort the pending job or dispose the adapter.
        creating = true
        let instance: Worker
        try { instance = createWorker() } finally { creating = false }
        if (disposed) { instance.terminate(); return }
        worker = instance
        instance.onmessage = ({ data }: MessageEvent<StrengthResponse>) => {
          const completed = inFlight
          if (disposed || worker !== instance || !completed || !data || typeof data !== 'object' || data.id !== completed.id) return
          inFlight = undefined
          if (current) {
            const job = current; current = undefined; detach(job)
            if ('score' in data && Number.isInteger(data.score) && data.score >= 0 && data.score <= 4) job.resolve(data.score)
            else job.reject(new Error('Password estimate failed'))
          } else if ('score' in data && Number.isInteger(data.score) && data.score >= 0 && data.score <= 4) {
            try { progress?.(data.score, completed.generation) } finally { flush() }
            return
          }
          flush()
        }
        instance.onerror = event => {
          if (disposed || worker !== instance) return
          event.preventDefault(); fail(new Error('Password estimate worker unavailable'))
        }
        instance.onmessageerror = () => {
          if (!disposed && worker === instance) fail(new Error('Invalid password estimate response'))
        }
      }
      if (!queued) return
      current = queued; queued = undefined; inFlight = { id: current.id, generation: current.context.generation }
      const request: StrengthRequest = { id: current.id, value: current.value, userInputs: [...current.context.userInputs] }
      worker.postMessage(request)
    } catch { fail(new Error('Password estimate worker unavailable')) }
  }
  const estimate = (value: string, context: WorkerContext): Promise<PasswordStrengthScore> => new Promise((resolve, reject) => {
    if (disposed || context.signal.aborted) { reject(aborted()); return }
    if (queued) { detach(queued); queued.reject(aborted()) }
    const job: Job = { id: ++serial, value, context, resolve, reject, abort: () => {
      if (queued === job) queued = undefined
      if (current === job) current = undefined
      detach(job); reject(aborted())
    } }
    queued = job
    context.signal.addEventListener('abort', job.abort, { once: true })
    flush()
  })
  return { estimate, dispose() { disposed = true; fail(aborted()) } }
}
