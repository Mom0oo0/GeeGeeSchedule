# GeeGee Schedule

A schedule optimizer for University of Ottawa students. Pick your courses, say what matters to you, and get ranked timetables that respect seats, waitlists, linked labs and tutorials, and your week. Everything runs in your browser.

> **Status:** in development. All data in this repository is **synthetic**: courses, sections, instructors, ratings and seat counts are generated for demonstration and are not official uOttawa information.

<p align="center">
  <img src="docs/screenshots/desktop-light.png" alt="Desktop workspace: course list, weekly timetable and ranked schedules" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/mobile-schedule.png" alt="Mobile timetable" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-details.png" alt="Mobile section details sheet" width="30%">
  &nbsp;
  <img src="docs/screenshots/desktop-dark.png" alt="Dark theme" width="36%">
</p>

## Why

Building a timetable by hand means juggling linked lectures, labs and tutorials, seat availability, and personal constraints, across dozens of section combinations. Existing tools generate every timetable that fits. GeeGee Schedule tries to help you _decide_:

- schedules are ranked by a transparent, documented score;
- hard requirements are kept separate from preferences;
- when nothing fits, it explains which constraint is blocking.

## What works today

- **Course search** that forgives formatting (`csi2110`, `CSI 2110`, accents, number-only queries), with full keyboard support.
- **Section browser** with lectures, labs, tutorials and discussion groups, instructors and ratings, language, format, rooms, and seat status. **Lock** or **exclude** any section.
- **Hard requirements versus preferences.** Days off, start and finish times, and format can each be _preferred_ (affects ranking) or _required_ (removes schedules). Also available: unavailable times, language, waitlist limits, and allowing sections whose times aren't announced yet.
- **Enrolment-aware.** Three seat modes: open only, waitlists allowed, and planning. Unknown availability is handled explicitly, waitlists are ranked lower, and reserved-seat warnings appear. Every seat count shows its snapshot time.
- **Professor ratings** with Bayesian shrinkage, so one 5-star review doesn't beat hundreds of 4.6s. Missing ratings count as neutral, never as low. Prefer, avoid or exclude any instructor.
- **Exact optimizer** in a Web Worker. Results are labelled **"Exact best N"** when the search proved them optimal, and **"Best found"** when the time budget ran out.
- **Weekly timetable.** Odd- and even-week classes sit side by side, unavailable times are hatched, and classes without set times are listed below the grid. Section details open in a popover (a bottom sheet on phones).
- **Ranked results** with week "fingerprints" for comparing at a glance, a statistics strip, and a score breakdown that shows how it was computed.
- **No-schedule explanations.** For example, "ENG 1112 has no section combination left: 2 sections removed by required days off", or "With your current requirements, every combination of CSI 2110 and CEG 2136 sections overlaps."
- **Responsive.** A three-pane desktop workspace and a dedicated phone layout. Light and dark themes, WCAG 2.2 AA checks, reduced-motion support.
- **Privacy.** No account and no backend. Your selections stay in your browser's local storage, validated on every load.

## Try it

```bash
npm install
npm run dev        # http://localhost:5173
```

Pick **Second-year Software Engineering** under "Or start from a sample" to load a sample selection.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React UI<br/>features/*] <--> Stores[Zustand stores]
    Stores <-->|Zod-validated| LS[(localStorage)]
    Stores -->|ScheduleProblem| Client[Solver client]
    Client <-->|postMessage| Worker[Web Worker]
    Worker --> Engine[Pure TS engine<br/>src/engine]
    Stores --> Provider[Data provider]
  end
  Provider -->|fetch + Zod| Data[(/data/v1/*.json<br/>static CDN)]
  Gen[scripts/generate-mock-data.ts<br/>future scraper] --> Data
```

- **`src/engine`**: framework-free TypeScript with no runtime dependencies. ESLint blocks it from importing React, Zod or app code.
- **`src/data`**: Zod schemas at the trust boundary, providers, search, and the seeded synthetic generator. A real scraper only has to write JSON that passes the same schemas. No UI or engine change is needed.
- **`src/features`**: course selection, preferences, timetable, results, availability.

## How the optimizer works

1. **Filter sections** against single-section hard constraints (cancelled, excluded, seats, language, format, blocked times, days off and so on), recording why each was removed.
2. **Enumerate course options.** An option is a section group plus one section per component (lecture, lab, tutorial), so linked sections can't be mismatched. Options that overlap internally or miss a locked section are dropped.
3. **Precompute conflicts** between options of different courses as bitsets. The conflict rule handles half-open times, odd/even weeks and date ranges.
4. **Depth-first search:**
   - branch on the course with the fewest compatible options left;
   - forward-check so dead ends are cut early;
   - try cheap options first;
   - keep a bounded top-K heap with deterministic tie-breaking.
5. **Branch-and-bound** uses only _sound_ lower bounds. Monotone metrics (campus days, early starts) and additive metrics (seats, ratings) contribute; gap metrics contribute 0, because adding a class can shrink a gap.

**Scoring.** Each metric is mapped to a penalty with `x / (x + k)`, where `k` is a documented half-saturation constant. The penalties are averaged with your weights, and the match score is `100 × (1 − weighted penalty)`. Every formula, constant, default and limitation is in [docs/scoring-model.md](docs/scoring-model.md).

## Correctness

The optimizer is checked against an **independent exhaustive reference solver** (`tests/reference-solver`). It was written separately from [docs/scheduling-semantics.md](docs/scheduling-semantics.md) and imports none of the production solver, conflict or scoring code; ESLint enforces this.

| Suite                                        | What it checks                                                                                                                                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference fixtures (90)                      | Hand-computed expected values validate the oracle itself.                                                                                                                                                                              |
| Differential (1,500 seeds by default)        | Random problems; feasibility, validity, top-K penalties, per-metric raw values and tie-break order must match the reference. Failures print the seed and a rerun command. A 20,000-seed run also matched.                              |
| Property-based (fast-check)                  | On larger problems: every returned schedule passes the reference's rule checks, results are sorted and distinct, a smaller K is a prefix of a larger K, added constraints never improve the best score, and results are deterministic. |
| Unit and component (Vitest, Testing Library) | Every metric, conflict edge cases, admissibility table, settings mapping, persistence validation, provider errors, search combobox.                                                                                                    |
| End-to-end (Playwright and axe)              | Real user flows on desktop and phone, dark mode, keyboard-only use, data-load failures, corrupted storage, the production CSP, HTML injection. Fails on serious WCAG 2.2 AA violations.                                                |

Current totals: **321 unit, property and differential tests**, and **14 end-to-end tests** (Chromium desktop and mobile; WebKit passes locally too).

## Benchmarks

These are real measurements (`npm run bench`, Node 24, Ryzen 7 5800X). The full table and analysis are in [docs/benchmarks.md](docs/benchmarks.md).

| Workload                                              | Result                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Sample selections, 5 courses                          | Proven optimal in **0.1–1.9 ms**. Matches the exhaustive reference, which is 10–40× slower. |
| 6 most section-rich demo courses (4×10⁵ combinations) | Proven optimal in **0.3–0.6 ms**                                                            |
| Dense synthetic, 5 × 16 options (6×10⁵)               | Proven optimal in **196 ms**                                                                |
| Dense synthetic, 6 × 25 options (2×10⁸)               | **Best found** at the 6 s budget; about 280k schedules scored per second                    |

Branch-and-bound currently prunes little. On these workloads the speed comes from forward checking and bitsets. [docs/benchmarks.md](docs/benchmarks.md) explains why and lists sound improvements.

## Development

```bash
npm run check          # typecheck, lint, unit/property/differential tests
npm run test:e2e       # Playwright against the production build
E2E_ALL_BROWSERS=1 npm run test:e2e   # also Firefox and WebKit
npm run build          # production bundle in dist/
npm run bench          # solver benchmarks
npm run data:generate  # regenerate public/data from the seeded generator
DIFF_SEEDS=20000 npx vitest run tests/differential   # longer differential run
```

CI (GitHub Actions) runs typecheck, lint, format check, all Vitest suites, the build and the Playwright suite on every push and pull request.

## Using real data

Data flows through `CourseDataProvider` (`src/data/providers`). To use real data:

1. Produce `manifest.json` and `terms/<term>.json` matching `src/data/schemas`. Start from the generator's output for the shape.
2. Publish them under `/data/v1/` (or point `courseDataProvider` at another base URL).
3. Keep `synthetic: false` and accurate `updatedAt` timestamps: the UI shows them.

A data pipeline (retrieve, normalize, validate, diff, publish atomically) is planned. No scraper is included. Only collect data you are permitted to collect and redistribute.

## Deployment

The app is a static site. Build with `npm run build` and serve `dist/` from Cloudflare Pages, Netlify or any CDN. `public/_headers` sets a strict Content-Security-Policy (no `unsafe-inline`), HSTS, nosniff and caching rules. Vercel users should port it to `vercel.json`.

## Known limitations

- All data is synthetic. Real course data needs a permitted source.
- Dense selections can end at "best found" instead of a proven optimum (see Benchmarks).
- Scoring ignores date ranges, so a half-term section counts all term. Hybrid sections are assumed to meet in person.
- English only for now; the i18n layer is ready for a French catalog.
- Elective choice, degree sequences, schedule repair, comparison, sharing and calendar export are not built yet.

## License

Code is released under the [MIT License](LICENSE). The MIT license covers this repository's code only. It does **not** grant rights to third-party course data or professor ratings, which carry their own terms.
