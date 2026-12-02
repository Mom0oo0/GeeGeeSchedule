# GeeGee Schedule

A schedule builder for University of Ottawa students. Pick your courses, say what you need, and find the best schedule for you. It lists **every schedule that fits** and ranks the top picks, so the choice stays yours. Everything runs in your browser, in English or French.

**Try it: [geegeeschedule.ca](https://geegeeschedule.ca)**

Not affiliated with the University of Ottawa. Confirm in uoZone before you enrol.

<p align="center">
  <img src="docs/screenshots/desktop-light.png" alt="Desktop workspace: course list, weekly timetable, and the ranked and full schedule lists" width="100%">
</p>

<p align="center">
  <img src="docs/screenshots/mobile-schedule.png" alt="Timetable on a phone" width="30%">
  &nbsp;
  <img src="docs/screenshots/mobile-preferences.png" alt="Preferences on a phone" width="30%">
  &nbsp;
  <img src="docs/screenshots/desktop-dark.png" alt="Dark theme" width="36%">
</p>

## Why

Building a timetable by hand means juggling linked lectures, labs and tutorials, full sections and your own week, across dozens of section combinations. GeeGee Schedule does the juggling and leaves the judgement to you:

- it lists **every** valid schedule, numbered, so nothing is hidden behind an algorithm;
- requirements (which remove schedules) are kept separate from preferences (which only change the order);
- ranking is optional, and its order can be said in one sentence: _fewest days first if you asked for that, then schedules that break fewer of your preferences, then the least waiting between classes if you asked for that_;
- information such as professor ratings and seat status is shown, never ranked on.

## What it does

- **Course search** that forgives formatting (`csi2110`, `CSI 2110`, accents, number-only queries), with full keyboard support.
- **Sections.** Lectures, labs, tutorials and discussion groups with their times, instructors, language and whether they are open or full. Every section starts **included**; mark one **preferred** to see schedules with it first, or **remove** it. A lab open to every lecture group is listed once.
- **Optional goals:** fewer days, compact days, or both. With none, nothing is ranked and you browse the full list.
- **Prefer or require** days off (Monday to Saturday), a start time and a finish time. _Prefer_ shows matching schedules first; _require_ removes the others.
- **Unavailable times** for work, practice, lunch or anything else, added once for several days, with your own reason.
- **Seats:** open sections only, or full sections too in case a seat frees up. A full section is never ranked lower; the schedule is marked instead.
- **Top 20 and all schedules.** The ranked list shows each pick's schedule number; the full list below shows every schedule in order, including the ranked ones.
- **Honest search status.** "Every schedule found" when the search checked everything; "Search stopped early" when a very large selection ran out of time, with the count shown as "at least".
- **Weekly timetable.** Classes held every other week sit side by side, unavailable times are hatched, and classes without set times are listed below the grid. Section details open in a popover (a bottom sheet on phones).
- **Professor ratings.** A rating and its number of reviews appear beside a professor's name, linked to its source, only when the match is certain. Otherwise the name stands alone.
- **Past grades.** Each course you add links to its page of past grade distributions.
- **Export to calendar.** The schedule on screen is saved as an `.ics` file for Google Calendar, Apple Calendar or Outlook, with each class repeating weekly until it ends.
- **English and French**, switched from the top bar. Light theme and a true-black dark theme. A three-pane desktop workspace and a dedicated phone layout. WCAG 2.2 AA checks and reduced-motion support.
- **Privacy.** No account and no backend. Your selections stay in your browser's local storage, validated on every load. The hosted site counts visits with Cloudflare Web Analytics, which uses no cookies.

## Course data

`npm run data:collect` reads every subject of the current terms from uOttawa's public class search and writes one dataset per term. It asks one page at a time with a pause between requests, and writes nothing unless every subject was read and the result passes the same validation the app applies. The app shows when the data was last updated.

The public search publishes sections, times, instructors and whether a section is open or closed. It does not publish seat counts, waitlists or rooms, so the app shows none.

Two things are added when their sources answer:

- **Ratings** from RateMyProfessors, attached only when exactly one rated profile fits the instructor's name (the same name, or one that differs only by middle names).
- **Links** to each course's page on [uo.grades.zone](https://uo.grades.zone), a site run by students. Only the link is kept.

The repository also carries a small **synthetic** dataset (`public/data/v1/`) for development and tests. It is generated by `npm run data:generate` and labelled as demo data in the app.

## Try it

```bash
npm install
npm run dev        # http://localhost:5173, on the demo data
```

To run it on real data, collect a snapshot and point the app at it:

```bash
npm run data:collect                               # about 25 minutes
echo "VITE_DATA_PATH=data/uottawa/" > .env.local
npm run dev
```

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
  Provider -->|fetch + Zod| Data[(/data/*.json<br/>static files)]
  Collector[scripts/collect-uottawa.ts<br/>daily] --> Data
```

- **`src/engine`**: framework-free TypeScript with no runtime dependencies. ESLint blocks it from importing React, Zod or app code.
- **`src/data`**: Zod schemas at the trust boundary, the data provider, search, the collector's parsing and assembly, and the seeded synthetic generator.
- **`src/features`**: course selection, preferences, timetable, results, availability.

## How the solver works

1. **Filter sections** against the requirements that concern one section (cancelled, removed by you, seats, unavailable times, days off, start and finish times), recording why each was removed.
2. **Enumerate course options.** An option is a section group plus one section per component (lecture, lab, tutorial), so linked sections can't be mismatched.
3. **Precompute conflicts** between options of different courses as bitsets. The conflict rule handles half-open times, odd and even weeks, and date ranges.
4. **Visit every valid schedule**, depth first, in a fixed canonical order. The n-th one reached is schedule number n. Each is counted; the first 2,000 are listed; and when there is something to rank by, a bounded heap keeps the best 20.
5. **One shortcut only:** a branch is abandoned when a remaining course has no option left that fits the choices so far. Such a branch holds no valid schedule, so the count, the numbering and the ranking are unaffected.

What a valid schedule is, and how schedules are numbered, is defined in [docs/scheduling-semantics.md](docs/scheduling-semantics.md).

**Ranking** uses three whole-number measures (class days, broken preferences, minutes between classes) compared in a fixed order. There are no weights and no score. Every definition and limitation is in [docs/ranking-model.md](docs/ranking-model.md).

## Correctness

The solver is checked against an **independent exhaustive reference solver** (`tests/reference-solver`). It was written separately, from the two documents above alone, and imports nothing from the production engine except its types; ESLint enforces this.

| Suite                                        | What it checks                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference fixtures                           | Hand-computed expected values validate the reference itself.                                                                                                                                                                            |
| Differential (1,500 seeds by default)        | Random problems. The total, the numbered list and the ranked list (order, numbers and every measure) must match the reference **exactly**; all quantities are integers, so there are no tolerances. Failures print the seed to rerun.   |
| Property-based (fast-check)                  | On larger problems: every listed and ranked schedule passes the reference's rule checks, numbering is 1..n without gaps, ranked order is correct, preferences never change which schedules exist, and added requirements never add any. |
| Unit and component (Vitest, Testing Library) | Measures and ranking order, conflict edge cases, the admissibility table, settings, persistence validation, the collector's parsing, name matching and calendar export, both language catalogs.                                         |
| End-to-end (Playwright and axe)              | Real user flows on desktop and phone, both themes, both languages, keyboard-only use, data-load failures, corrupted storage, the production CSP, HTML injection. Fails on serious WCAG 2.2 AA violations.                               |

Current totals: **461 unit, property and differential tests**, and **17 end-to-end tests** (Chromium desktop and mobile).

## Benchmarks

These are real measurements (`npm run bench`, Node 24, Ryzen 7 5800X). The full table and analysis are in [docs/benchmarks.md](docs/benchmarks.md).

| Workload                                | Result                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Demo selections, 5 courses              | Every schedule found in **about a millisecond or less**, matching the exhaustive reference       |
| Dense synthetic, 5 × 16 options (6×10⁵) | All 56,358 schedules found and ranked in **100 ms**                                              |
| Dense synthetic, 6 × 25 options (2×10⁸) | **Stopped early** at the 6 s budget after about 3.2 million schedules (about 525,000 per second) |

Ordinary selections finish far inside the budget. Only very large ones run out of time, and the interface then says the search stopped early.

## Development

```bash
npm run check          # typecheck, lint, unit/property/differential tests
npm run test:e2e       # Playwright against the production build
E2E_ALL_BROWSERS=1 npm run test:e2e   # also Firefox and WebKit
npm run build          # production bundle in dist/
npm run bench          # solver benchmarks
npm run data:generate  # regenerate the demo data from the seeded generator
npm run data:collect   # collect a snapshot of the real course data
DIFF_SEEDS=20000 npx vitest run tests/differential   # longer differential run
```

CI (GitHub Actions) runs typecheck, lint, format check, all Vitest suites, the build and the Playwright suite on every push and pull request. Tests always run on the demo data.

## Publishing

The app is a static site. The `Publish` workflow collects the course data every day, builds the site with it and uploads `dist/` to Cloudflare Pages; a code change is published with the latest snapshot once CI has passed. If a day's collection fails, nothing is uploaded and the site keeps the previous data. The upload needs two repository secrets, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

`public/_headers` sets a strict Content-Security-Policy (no `unsafe-inline`; the only outside source is Cloudflare Web Analytics), HSTS, nosniff and caching rules.

## Known limitations

- The course data is a daily snapshot of a public page, not an official record. A section's status can be up to a day old.
- Seat counts, waitlists, rooms, units and whether a section is taught in person or online are not published by the public search, so they are not shown.
- "Open" means open to someone. Whether a seat is open to _you_ (seats reserved for a program) is not known.
- Ratings are matched by name. Many instructors have none, and a match can occasionally be wrong when two people share a name.
- The calendar export has no holidays or reading week, so classes repeat through them.
- A very large selection can stop early, with the full list capped at the first 2,000 schedules. Adding a requirement or removing sections narrows it.
- Ranking ignores date ranges, so a half-term section counts all term, and it counts broken preferences by day, not by how many minutes they are off.
- The interface is translated; course titles appear as the university publishes them.

## License

Code is released under the [MIT License](LICENSE). The license covers this repository's code only. It does **not** grant rights to course data, professor ratings or grade data, which belong to their sources and carry their own terms.
