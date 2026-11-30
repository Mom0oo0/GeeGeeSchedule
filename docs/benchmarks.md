# Benchmarks

Measured with `npm run bench` (`tests/benchmarks/`). The workloads are deterministic: committed demo data and fixed seeds. These are **actual measurements** from one machine, not targets. Rerun them on your own hardware to compare.

## Results (2026-11-29)

```
Environment: Node v24.22.1, win32 x64, AMD Ryzen 7 5800X 8-Core Processor (16 threads)
median of 7 runs after one warm-up (single run when the budget is hit); top-30; time budget 6000 ms.

┌─────────┬────────────────────────────────────────┬─────────┬──────────┬───────────────┬──────────────┬─────────┬─────────┬──────────────┬──────────────────┬─────────┬───────────────┬─────────────────┬───────────────┐
│ (index) │ workload                               │ courses │ sections │ option combos │ status       │ ms      │ nodes   │ bound prunes │ fwd-check prunes │ scored  │ exhaustive ms │ valid schedules │ top-K matches │
├─────────┼────────────────────────────────────────┼─────────┼──────────┼───────────────┼──────────────┼─────────┼─────────┼──────────────┼──────────────────┼─────────┼───────────────┼─────────────────┼───────────────┤
│ 0       │ 'demo sample: cs-year2-fall'           │ 5       │ 29       │ '1.4e+2'      │ 'optimal'    │ 0.43    │ 19      │ 0            │ 1                │ 6       │ 5.2           │ 6               │ 'yes'         │
│ 1       │ 'demo sample: seg-year2-fall'          │ 5       │ 38       │ '3.6e+2'      │ 'optimal'    │ 0.76    │ 49      │ 0            │ 2                │ 22      │ 10.1          │ 22              │ 'yes'         │
│ 2       │ 'demo sample: cs-year2-fall-fr'        │ 5       │ 15       │ '1.2e+1'      │ 'optimal'    │ 0.07    │ 6       │ 0            │ 0                │ 1       │ 0.2           │ 1               │ 'yes'         │
│ 3       │ 'demo: 2026-fall, 6 largest courses'   │ 6       │ 65       │ '4.0e+5'      │ 'optimal'    │ 0.59    │ 55      │ 0            │ 18               │ 8       │ '-'           │ '-'             │ '-'           │
│ 4       │ 'demo sample: eng-year1-winter'        │ 5       │ 45       │ '8.4e+3'      │ 'optimal'    │ 1.85    │ 339     │ 0            │ 85               │ 114     │ 41.9          │ 114             │ 'yes'         │
│ 5       │ 'demo: 2027-winter, 6 largest courses' │ 6       │ 75       │ '4.7e+5'      │ 'optimal'    │ 0.33    │ 143     │ 0            │ 79               │ 8       │ '-'           │ '-'             │ '-'           │
│ 6       │ 'stress: seed 11, 7 random courses'    │ 7       │ 27       │ '4.5e+2'      │ 'optimal'    │ 0.07    │ 12      │ 0            │ 2                │ 1       │ '-'           │ '-'             │ '-'           │
│ 7       │ 'stress: seed 37, 12 random courses'   │ 12      │ 72       │ '1.2e+7'      │ 'infeasible' │ 0.22    │ 10      │ 0            │ 5                │ 0       │ '-'           │ '-'             │ '-'           │
│ 8       │ 'dense: 4 courses x 16 options'        │ 4       │ 32       │ '4.3e+4'      │ 'optimal'    │ 21.65   │ 6839    │ 0            │ 0                │ 5960    │ 433.8         │ 5960            │ 'yes'         │
│ 9       │ 'dense: 5 courses x 16 options'        │ 5       │ 40       │ '6.0e+5'      │ 'optimal'    │ 195.51  │ 63893   │ 0            │ 3                │ 56358   │ '-'           │ '-'             │ '-'           │
│ 10      │ 'dense: 6 courses x 25 options'        │ 6       │ 60       │ '2.2e+8'      │ 'best-found' │ 6006.34 │ 1816576 │ 0            │ 892              │ 1654023 │ '-'           │ '-'             │ '-'           │
│ 11      │ 'dense: 8 courses x 25 options'        │ 8       │ 80       │ '1.1e+11'     │ 'best-found' │ 6005.05 │ 1552384 │ 0            │ 12715            │ 1271608 │ '-'           │ '-'             │ '-'           │
└─────────┴────────────────────────────────────────┴─────────┴──────────┴───────────────┴──────────────┴─────────┴─────────┴──────────────┴──────────────────┴─────────┴───────────────┴─────────────────┴───────────────┘
```

Column meanings:

- **option combos**: the product of each course's option count after hard-constraint filtering. This is the size of the search space before conflicts are checked.
- **nodes**: search-tree nodes visited.
- **scored**: complete valid schedules whose penalty was computed.
- **exhaustive ms** and **top-K matches**: the independent reference solver enumerated every combination, and its top 30 penalties were compared with the production solver's.

## What the numbers show

- **Realistic selections** (5–7 uOttawa-style courses from the synthetic catalog) are proven optimal in **under 2 ms**. Forward checking over the precomputed conflict bitsets cuts most of the search space early. The exhaustive reference is 10–40× slower on the same inputs and agrees on every top-30 result.
- **Dense synthetic problems** are built so that almost every combination is valid. At 6 courses × 25 options (about 2×10⁸ combinations), exact search does **not** finish within the app's 6-second budget. The solver then returns valid schedules marked **best found**, and the UI says so. Throughput is about 280,000 schedules scored per second.
- **Branch-and-bound pruned nothing on these workloads.** The bound is sound but weak: the gap metrics carry about a quarter of the default weight, and they cannot be bounded during search because adding a class can shrink a gap. The monotone metrics barely separate schedules that all span 4–5 days.

## Known limitation and next steps

On very dense selections, the result may be a near-optimal "best found" rather than a proven optimum. Possible improvements, none implemented yet:

1. Tighter monotone bounds that look ahead to each remaining course's cheapest option (for example, campus days computed from day bitmasks).
2. A faster leaf evaluation that updates per-day structures incrementally instead of rebuilding weeks.
3. A valid lower bound on gaps for days that are already "closed", meaning no remaining course can place a meeting there.

Any of these must keep `tests/differential` and `tests/property` passing.
