/// <reference lib="webworker" />
import { solve } from '@/engine';
import type { SolverRequest, SolverResponse } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

function post(message: SolverResponse): void {
  self.postMessage(message);
}

self.onmessage = (event: MessageEvent<SolverRequest>) => {
  const { id, problem, limits } = event.data;
  try {
    const result = solve(problem, {
      limits,
      onProgress: (progress) => post({ type: 'progress', id, progress }),
    });
    post({ type: 'result', id, result });
  } catch (error) {
    post({ type: 'error', id, message: error instanceof Error ? error.message : String(error) });
  }
};
