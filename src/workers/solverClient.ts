import type { ScheduleProblem, SearchProgress, SolveLimits, SolveResult } from '@/engine';
import type { SolverRequest, SolverResponse } from './protocol';

export interface SolverRun {
  readonly promise: Promise<SolveResult>;
  /** Stops the search immediately. The promise rejects with a SolverCancelledError. */
  cancel: () => void;
}

export class SolverCancelledError extends Error {
  constructor() {
    super('Schedule search was cancelled');
    this.name = 'SolverCancelledError';
  }
}

export type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () =>
  new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module', name: 'solver' });

/**
 * Owns at most one solver worker and reuses it between runs. Starting a run while another is in
 * flight cancels the old one by terminating its worker: the search is a synchronous loop, so
 * termination is the only way to stop it instantly. Respawning costs a few milliseconds.
 */
export class SolverClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending: { id: number; reject: (e: Error) => void } | null = null;
  private readonly factory: WorkerFactory;

  constructor(factory: WorkerFactory = defaultFactory) {
    this.factory = factory;
  }

  run(
    problem: ScheduleProblem,
    limits: Partial<SolveLimits>,
    onProgress?: (progress: SearchProgress) => void,
  ): SolverRun {
    if (this.pending) this.cancel();
    const id = this.nextId++;
    const worker = this.worker ?? this.factory();
    this.worker = worker;

    const promise = new Promise<SolveResult>((resolve, reject) => {
      this.pending = { id, reject };
      worker.onmessage = (event: MessageEvent<SolverResponse>) => {
        const message = event.data;
        if (message.id !== id) return;
        if (message.type === 'progress') {
          onProgress?.(message.progress);
          return;
        }
        this.finish(id);
        if (message.type === 'result') resolve(message.result);
        else reject(new Error(message.message));
      };
      worker.onerror = (event) => {
        this.finish(id);
        // A crashed worker is not reused.
        this.worker?.terminate();
        this.worker = null;
        reject(new Error(event.message || 'The schedule solver crashed'));
      };
      const request: SolverRequest = { id, problem, limits };
      worker.postMessage(request);
    });

    return { promise, cancel: () => (this.pending?.id === id ? this.cancel() : undefined) };
  }

  cancel(): void {
    this.worker?.terminate();
    this.worker = null;
    const pending = this.pending;
    this.pending = null;
    pending?.reject(new SolverCancelledError());
  }

  /** Releases the worker for good, e.g. when the page unmounts the solver. */
  dispose(): void {
    this.cancel();
  }

  private finish(id: number): void {
    if (this.pending?.id === id) this.pending = null;
  }
}
