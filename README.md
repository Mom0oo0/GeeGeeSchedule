# GeeGee Schedule

A schedule builder for University of Ottawa students. Pick your courses, say what you need, and find the best schedule for you. It lists **every schedule that fits** and ranks the top picks, so the choice stays yours. It respects seats, waitlists, linked labs and tutorials, and your week. Everything runs in your browser, in English or French.

> **Status:** in development. All data in this repository is **synthetic**: courses, sections, instructors, ratings and seat counts are generated for demonstration and are not official uOttawa information.

<p align="center">
  <img src="docs/screenshots/desktop-light.png" alt="Desktop workspace: course list, weekly timetable, and the ranked and full schedule lists" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/mobile-schedule.png" alt="Mobile timetable" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-details.png" alt="Mobile section details sheet" width="30%">
  &nbsp;
  <img src="docs/screenshots/desktop-dark.png" alt="Dark theme" width="36%">
</p>

## Why

Building a timetable by hand means juggling linked lectures, labs and tutorials, seat availability, and personal constraints, across dozens of section combinations. GeeGee Schedule does the juggling and leaves the judgement to you:

- it lists **every** valid schedule, numbered, so nothing is hidden behind an algorithm;
- requirements (which remove schedules) are kept separate from preferences (which only change the order);
- ranking is optional, and its order can be said in one sentence: _fewest days first if you asked for that, then schedules that break fewer of your preferences, then the least waiting between classes if you asked for that_;
- when nothing fits, it explains which requirement is blocking.

## What works today

- **Course search** that forgives formatting (`csi2110`, `CSI 2110`, accents, number-only queries), with full keyboard support.
- **Section browser** with lectures, labs, tutorials and discussion groups, instructors and their ratings, language, format, rooms, and seat status. Every section starts **included**; mark one **preferred** to see schedules with it first, or **remove** it.
- **Optional goals:** fewer days, compact days, or both. With none, nothing is ranked and you browse the full list.
- **Prefer or require** days off, a start time and a finish time. _Prefer_ shows matching schedules first; _require_ removes the others.
- **Unavailable times** for work, practice, lunch or anything else, added once for several days, with your own reason.
- **Seats:** open seats only, or waitlists accepted. A waitlisted section is never ranked lower; the schedule is marked instead. Every seat count shows its snapshot time, and seats reserved for specific programs carry a warning.
- **Top 20 and all schedules.** The ranked list shows each pick's schedule number; the full list below shows every schedule in order, including the ranked ones.
- **Honest search status.** "Every schedule found" when the search checked everything; "Search stopped early" when a very large selection ran out of time, with the count shown as "at least".
- **Weekly timetable.** Odd- and even-week classes sit side by side, unavailable times are hatched, and classes without set times are listed below the grid. Section details open in a popover (a bottom sheet on phones).
- **No-schedule explanations.** For example, "ENG 1112 has no section combination left: 2 sections removed: required days off", or "With your current requirements, every combination of CSI 2110 and CEG 2136 sections overlaps."
- **English and French**, switched from the top bar. Light theme and a true-black dark theme. A three-pane desktop workspace and a dedicated phone layout. WCAG 2.2 AA checks and reduced-motion support.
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

## How the solver works

1. **Filter sections** against the requirements that concern one section (cancelled, removed by you, seats, unavailable times, days off, start and finish times), recording why each was removed.
2. **Enumerate course options.** An option is a section group plus one section per component (lecture, lab, tutorial), so linked sections can't be mismatched.
3. **Precompute conflicts** between options of different courses as bitsets. The conflict rule handles half-open times, odd/even weeks and date ranges.
4. **Visit every valid schedule**, depth first, in a fixed canonical order. The n-th one reached is schedule number n. Each is counted; the first 2,000 are listed; and when there is something to rank by, a bounded heap keeps the best 20.
5. **One shortcut only:** a branch is abandoned when a remaining course has no option left that fits the choices so far. Such a branch holds no valid schedule, so the count, the numbering and the ranking are unaffected.

**Ranking** uses three whole-number measures (class days, broken preferences, minutes between classes) compared in a fixed order. There are no weights and no score. Every definition and limitation is in [docs/ranking-model.md](docs/ranking-model.md).

## Correctness

The solver is checked against an **independent exhaustive reference solver** (`tests/reference-solver`). It was written separately, from [docs/scheduling-semantics.md](docs/scheduling-semantics.md) and [docs/ranking-model.md](docs/ranking-model.md) alone, and imports nothing from the production engine except its types; ESLint enforces this.

| Suite                                        | What it checks                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference fixtures (158)                     | Hand-computed expected values validate the oracle itself.                                                                                                                                                                               |
| Differential (1,500 seeds by default)        | Random problems. The total, the numbered list and the ranked list (order, numbers and every measure) must match the reference **exactly**; all quantities are integers, so there are no tolerances. Failures print the seed to rerun.   |
| Property-based (fast-check)                  | On larger problems: every listed and ranked schedule passes the reference's rule checks, numbering is 1..n without gaps, ranked order is correct, preferences never change which schedules exist, and added requirements never add any. |
| Unit and component (Vitest, Testing Library) | Measures and ranking order, conflict edge cases, the admissibility table, settings mapping, persistence validation, provider errors, search combobox, both language catalogs.                                                           |
| End-to-end (Playwright and axe)              | Real user flows on desktop and phone, both themes, both languages, keyboard-only use, data-load failures, corrupted storage, the production CSP, HTML injection. Fails on serious WCAG 2.2 AA violations.                               |

Current totals: **401 unit, property and differential tests**, and **16 end-to-end tests** (Chromium desktop and mobile).

## Benchmarks

These are real measurements (`npm run bench`, Node 24, Ryzen 7 5800X). The full table and analysis are in [docs/benchmarks.md](docs/benchmarks.md).

| Workload                                | Result                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Sample selections, 5 courses            | Every schedule found in **0.05–0.6 ms**. Matches the exhaustive reference, which is far slower.  |
| Dense synthetic, 5 × 16 options (6×10⁵) | All 56,358 schedules found and ranked in **100 ms**                                              |
| Dense synthetic, 6 × 25 options (2×10⁸) | **Stopped early** at the 6 s budget after about 3.2 million schedules (about 525,000 per second) |

Realistic selections finish far inside the budget. Only deliberately dense synthetic selections run out of time, and the interface then says the search stopped early.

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
- "Open seats" means open to someone. Whether a seat is open to _you_ (seats reserved for a program) is not known; the app warns instead. Showing it depends on what uOttawa's data provides.
- A very large selection can stop early, with the full list capped at the first 2,000 schedules. Adding a requirement or removing sections narrows it.
- Ranking ignores date ranges, so a half-term section counts all term, and it counts broken preferences by day, not by how many minutes they are off.
- The interface is translated; course titles and section details appear as the data source publishes them.
- Elective choice, degree sequences, schedule repair, comparison, sharing and calendar export are not built yet.

## License

Code is released under the [MIT License](LICENSE). The MIT license covers this repository's code only. It does **not** grant rights to third-party course data or professor ratings, which carry their own terms.
