/**
 * Reproducible solver benchmarks. Prints measured numbers only; nothing here is a target.
 *
 *   npm run bench            # table
 *   npm run bench -- --json  # machine-readable output
 *
 * Workloads are deterministic (fixed seeds, committed demo data). Timings depend on the machine, so
 * the environment is printed with the results. Searches that hit the time budget are run once and
 * reported as best-found: they are not repeated, and their time is the budget, not a solve time.
 */
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { solve, type ScheduleProblem, type SolveResult } from '@/engine';
import { referenceSolve } from '../reference-solver/referenceSolver';
import { TOP_K, workloads } from './workloads';

const RUNS = 7;
const TIME_BUDGET_MS = 6000; // the same budget the app gives the solver

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function measure(problem: ScheduleProblem): { ms: number; runs: number; result: SolveResult } {
  const limits = { timeLimitMs: TIME_BUDGET_MS };
  const t0 = performance.now();
  const first = solve(problem, { limits }); // doubles as the JIT warm-up
  if (first.status === 'best-found' || first.status === 'stopped') {
    return { ms: performance.now() - t0, runs: 1, result: first };
  }
  const times: number[] = [];
  let result = first;
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    result = solve(problem, { limits });
    times.push(performance.now() - start);
  }
  return { ms: median(times), runs: RUNS, result };
}

const rows = workloads().map((w) => {
  const { ms, runs, result } = measure(w.problem);
  let reference: { ms: number; valid: number; agrees: boolean } | null = null;
  if (w.compareReference) {
    const start = performance.now();
    const ref = referenceSolve(w.problem);
    const refMs = performance.now() - start;
    const expected = ref.validSchedules.slice(0, TOP_K).map((s) => s.penalty);
    const actual = result.schedules.map((s) => s.score.penalty);
    reference = {
      ms: refMs,
      valid: ref.validSchedules.length,
      agrees: expected.length === actual.length && expected.every((p, i) => Math.abs(p - actual[i]!) < 1e-9),
    };
  }
  return {
    workload: w.name,
    courses: w.problem.courses.length,
    sections: result.stats.candidateSections,
    combinations: result.stats.optionsPerCourse.reduce((p, n) => p * n, 1),
    status: result.status,
    ms: Number(ms.toFixed(2)),
    runs,
    nodes: result.stats.nodesExplored,
    prunedByBound: result.stats.prunedByBound,
    prunedByForwardCheck: result.stats.prunedByForwardCheck,
    scored: result.stats.completeSchedulesEvaluated,
    reference,
  };
});

const environment = {
  node: process.version,
  platform: `${os.platform()} ${os.arch()}`,
  cpu: os.cpus()[0]?.model.trim() ?? 'unknown',
  cores: os.cpus().length,
  timeBudgetMs: TIME_BUDGET_MS,
  statistic: `median of ${RUNS} runs after one warm-up (single run when the budget is hit)`,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ environment, rows }, null, 2));
} else {
  console.log(
    `Environment: Node ${environment.node}, ${environment.platform}, ${environment.cpu} (${environment.cores} threads)`,
  );
  console.log(`${environment.statistic}; top-${TOP_K}; time budget ${TIME_BUDGET_MS} ms.\n`);
  console.table(
    rows.map((r) => ({
      workload: r.workload,
      courses: r.courses,
      sections: r.sections,
      'option combos': r.combinations.toExponential(1),
      status: r.status,
      ms: r.ms,
      nodes: r.nodes,
      'bound prunes': r.prunedByBound,
      'fwd-check prunes': r.prunedByForwardCheck,
      scored: r.scored,
      'exhaustive ms': r.reference ? Number(r.reference.ms.toFixed(1)) : '-',
      'valid schedules': r.reference?.valid ?? '-',
      'top-K matches': r.reference ? (r.reference.agrees ? 'yes' : 'NO') : '-',
    })),
  );
}
