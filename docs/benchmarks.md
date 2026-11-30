# Benchmarks

Measured with `npm run bench` (`tests/benchmarks/`). The workloads are deterministic: committed demo data and fixed seeds. These are **actual measurements** from one machine, not targets. Rerun them on your own hardware to compare.

Every workload runs with both goals on, so the timing covers counting, listing and ranking together.

## Results (2026-11-30)

```

Environment: Node v24.22.1, win32 x64, AMD Ryzen 7 5800X 8-Core Processor (16 threads)
median of 7 runs after one warm-up (single run when the budget is hit); top-20; time budget 6000 ms.

┌─────────┬────────────────────────────────────────┬─────────┬──────────┬───────────────┬──────────────┬─────────┬─────────┬──────────────────┬─────────────────┬───────────────┬───────────────────┐
│ (index) │ workload                               │ courses │ sections │ option combos │ status       │ ms      │ nodes   │ fwd-check prunes │ valid schedules │ exhaustive ms │ matches reference │
├─────────┼────────────────────────────────────────┼─────────┼──────────┼───────────────┼──────────────┼─────────┼─────────┼──────────────────┼─────────────────┼───────────────┼───────────────────┤
│ 0       │ 'demo sample: cs-year2-fall'           │ 5       │ 29       │ '5.8e+2'      │ 'complete'   │ 0.43    │ 66      │ 8                │ 12              │ 4.2           │ 'yes'             │
│ 1       │ 'demo sample: seg-year2-fall'          │ 5       │ 38       │ '2.3e+3'      │ 'complete'   │ 0.83    │ 230     │ 18               │ 111             │ 11.8          │ 'yes'             │
│ 2       │ 'demo sample: cs-year2-fall-fr'        │ 5       │ 15       │ '1.8e+1'      │ 'complete'   │ 0.03    │ 9       │ 1                │ 1               │ 0.1           │ 'yes'             │
│ 3       │ 'demo: 2026-fall, 6 largest courses'   │ 6       │ 65       │ '4.0e+5'      │ 'complete'   │ 0.47    │ 211     │ 86               │ 8               │ '-'           │ '-'               │
│ 4       │ 'demo sample: eng-year1-winter'        │ 5       │ 45       │ '1.7e+4'      │ 'complete'   │ 1.26    │ 815     │ 0                │ 256             │ 41.2          │ 'yes'             │
│ 5       │ 'demo: 2027-winter, 6 largest courses' │ 6       │ 75       │ '4.7e+5'      │ 'complete'   │ 0.38    │ 193     │ 46               │ 8               │ '-'           │ '-'               │
│ 6       │ 'stress: seed 11, 7 random courses'    │ 7       │ 27       │ '4.5e+2'      │ 'complete'   │ 0.08    │ 24      │ 8                │ 1               │ '-'           │ '-'               │
│ 7       │ 'stress: seed 37, 12 random courses'   │ 12      │ 72       │ '1.2e+7'      │ 'infeasible' │ 0.26    │ 44      │ 36               │ 0               │ '-'           │ '-'               │
│ 8       │ 'dense: 4 courses x 16 options'        │ 4       │ 32       │ '4.3e+4'      │ 'complete'   │ 12.82   │ 7117    │ 0                │ 5960            │ 230.9         │ 'yes'             │
│ 9       │ 'dense: 5 courses x 16 options'        │ 5       │ 40       │ '6.0e+5'      │ 'complete'   │ 101.14  │ 68838   │ 23               │ 56358           │ '-'           │ '-'               │
│ 10      │ 'dense: 6 courses x 25 options'        │ 6       │ 60       │ '2.2e+8'      │ 'partial'    │ 6003.76 │ 3661824 │ 0                │ 3176452         │ '-'           │ '-'               │
│ 11      │ 'dense: 8 courses x 25 options'        │ 8       │ 80       │ '1.1e+11'     │ 'partial'    │ 6003.81 │ 4259840 │ 854              │ 2516587         │ '-'           │ '-'               │
└─────────┴────────────────────────────────────────┴─────────┴──────────┴───────────────┴──────────────┴─────────┴─────────┴──────────────────┴─────────────────┴───────────────┴───────────────────┘
```

Column meanings:

- **option combos**: the product of each course's option count after requirements are applied. This is the size of the search space before conflicts are checked.
- **nodes**: search-tree nodes visited.
- **fwd-check prunes**: branches abandoned because a remaining course had no option left. Such a branch holds no valid schedule.
- **valid schedules**: schedules counted. Exact when the status is `complete`; a lower bound when it is `partial`.
- **exhaustive ms** and **matches reference**: the independent reference solver enumerated every combination, and its total and its top 20 schedule numbers were compared with the production solver's.

## What the numbers show

- **Realistic selections** (5–7 uOttawa-style courses from the synthetic catalog) are fully enumerated in **about a millisecond or less**. The exhaustive reference is 10–60× slower on the same inputs and agrees on the total and on every ranked position.
- **Throughput** is about 525,000 valid schedules counted, listed and ranked per second on this machine.
- **Dense synthetic problems** are built so that almost every combination is valid. At 5 courses × 16 options, all 56,358 schedules are found in about 100 ms. At 6 courses × 25 options (about 2×10⁸ combinations) the search does **not** finish within the app's 6-second budget. It is then reported as `partial`: the interface says "Search stopped early", shows the count as "at least", and ranks the best of what it saw.
- One workload is `infeasible`: twelve random courses from the stress dataset that cannot all fit together.

## Known limitation and next steps

The solver must visit every valid schedule, because it lists and counts all of them. There is no ranking-based pruning to fall back on, by design. So the cost grows with the number of valid schedules, and a selection with hundreds of millions of them cannot be finished in a browser.

In practice a student narrows such a selection by removing sections or adding a requirement, and the interface says so. Possible improvements, none implemented yet:

1. Count schedules past the budget without listing or ranking them (counting alone is cheaper), so the total stays exact for longer.
2. Measure incrementally per day instead of rebuilding the two weeks at every schedule.
3. When a selection is too large, say which course contributes the most options, so the student knows where to narrow.

Any change must keep `tests/differential` and `tests/property` passing.
