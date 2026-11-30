# Scheduling semantics

This document is the normative definition of what a **valid schedule** is and how valid schedules are **numbered**. Two implementations are built against it independently:

- the production solver in `src/engine/`
- the exhaustive reference solver in `tests/reference-solver/`

When they disagree, this document decides which one is wrong. If the document itself is ambiguous, fix the document first.

Ranking (which schedules are shown first) is defined separately in [ranking-model.md](ranking-model.md).

## 1. Time representation

| Concept       | Representation                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| Time of day   | Integer minutes after local midnight, `0 ≤ t ≤ 1440`. 8:30 is `510`.                                                 |
| Day of week   | Integer `0..6`, Monday = `0`, Sunday = `6`.                                                                          |
| Calendar date | ISO `YYYY-MM-DD` string, interpreted in `America/Toronto`. Lexicographic comparison equals chronological comparison. |
| Interval      | Half-open `[start, end)`, with `start < end`. A class ending at 10:00 and one starting at 10:00 do **not** overlap.  |

All course times are local to `America/Toronto`. The engine never converts time zones.

## 2. Data model

```
Course
  code            unique within a term, normalized "CSI2110"
  credits
  sectionGroups[] ≥ 1
SectionGroup      (uOttawa's lettered groups: "A", "B", ...)
  id
  components[]    ≥ 1, each must be satisfied
Component
  kind            LEC | LAB | TUT | DGD | SEM | WRK | STG
  sections[]      ≥ 1, alternatives; exactly one is chosen
Section
  id              globally unique within a term, e.g. "CSI2110-A01"
  kind            the kind of the component it belongs to
  instructorIds[] may be empty (display only)
  language        en | fr | bilingual (display only)
  delivery        in-person | online | hybrid (display only)
  meetings[]      ≥ 1
  availability    see §5
Meeting =
  | { type: "timed", day, start, end, weekPattern, startDate?, endDate?, location? }
  | { type: "tba" }     time not yet published
  | { type: "async" }   no scheduled time (asynchronous online work)
weekPattern = every | odd | even
```

A section belongs to exactly one course. It may be listed in more than one group of that course: a lab that is open to every lecture group appears in each of them, as the same section with the same ID. Within a group a section appears once.

Instructor, language and delivery are shown to the student but never affect validity or ranking. A student who wants a particular professor, language or format chooses the sections that have it (§4, H4, and ranking-model.md §3.2).

### 2.1 Course options (bundles)

A **course option** for course `C` picks:

1. exactly one section group `G` of `C`, and
2. exactly one section from **each** component of `G`.

Components from different groups are never mixed. This is how linked lectures, labs and tutorials are modelled: section `A01` (lab) can only go with lecture `A00` because they share group `A`.

A schedule picks exactly one option for each requested course.

## 3. Meeting conflicts

Two **timed** meetings `m1` and `m2` conflict if and only if all four hold:

1. `m1.day == m2.day`
2. `m1.start < m2.end && m2.start < m1.end` (strict, so back-to-back is fine)
3. their week patterns intersect: `p1 == "every" || p2 == "every" || p1 == p2`
4. their date ranges intersect: `s1 <= e2 && s2 <= e1`, where a missing `startDate` or `endDate` is replaced by the term's start or end date.

`tba` and `async` meetings never conflict with anything. A schedule that contains a section with a `tba` meeting is still valid, and is flagged (`hasTba`) so the interface can warn that its conflicts could not be checked.

> **Conservative approximation:** conditions 3 and 4 are checked independently. A meeting with pattern `odd`, limited to a date range that happens to contain only even-numbered weeks, would still be treated as conflicting with an `odd` meeting. That can only reject a valid schedule, never accept an invalid one.

Odd and even weeks are counted from the term's first week (week 1 is odd). All sections in a term share that numbering.

## 4. Hard constraints

A schedule is **valid** if and only if every rule below holds. Rules H1–H3 are structural. H4–H9 are set by the student through `HardConstraints`.

| #   | Rule                                                                                                                                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Every requested course has exactly one option (§2.1).                                                                                                                                                                 |
| H2  | No two timed meetings in the schedule conflict (§3). This includes two meetings of the same section and meetings within one course's option.                                                                          |
| H3  | No chosen section is `cancelled` (§5). This applies in every mode.                                                                                                                                                    |
| H4  | `excludedSectionIds`: no chosen section is excluded. These are the sections the student removed. IDs that belong to no requested course are ignored.                                                                  |
| H5  | `blockedTimes`: no timed meeting overlaps a blocked interval `{day, start, end}`. Overlap means same day and `start < b.end && b.start < end`, regardless of week pattern or dates, because blocked times are weekly. |
| H6  | `requiredDaysOff`: no timed meeting falls on any listed day, whatever the section's delivery.                                                                                                                         |
| H7  | `earliestStart` (nullable): every timed meeting has `start >= earliestStart`.                                                                                                                                         |
| H8  | `latestEnd` (nullable): every timed meeting has `end <= latestEnd`.                                                                                                                                                   |
| H9  | `availabilityMode`: every chosen section is admissible under the mode (§5.1).                                                                                                                                         |

When a section breaks several rules, diagnostics report the first one in this order: H3, H4, H9, H5, H6, H7, H8.

## 5. Availability

```
Availability
  status            open | closed | waitlist | cancelled | unknown
  capacity          int | null
  enrolled          int | null
  waitlistCapacity  int | null
  waitlistSize      int | null
  reservedSeats     int | null    seats held for specific programs
  restrictions[]    free-text program restrictions (display only)
  updatedAt         ISO timestamp of the snapshot
```

`status` is the source of truth. The engine never derives status from the counts; the counts are for display only.

### 5.1 Admissibility by mode

| status    | `open-only` | `include-full` |
| --------- | ----------- | -------------- |
| open      | yes         | yes            |
| waitlist  | no          | yes            |
| closed    | no          | yes            |
| unknown   | yes         | yes            |
| cancelled | no (H3)     | no (H3)        |

`open-only` keeps the sections a student could enrol in right now. `include-full` also keeps sections that are full (`closed`) or have a waitlist, for a student who plans to wait for a seat.

uOttawa's public class search publishes only Open or Closed, so with that source `waitlist` never occurs and all counts are null. The `waitlist` status and the counts remain in the model for sources that provide them.

A section whose seat status is `unknown` is admissible in both modes: missing seat data is not evidence that a section is full. The interface labels it "Seats unknown".

A full or waitlisted section is a normal member of a schedule. It is **never ranked lower** for it (ranking-model.md); the interface only marks it.

Whether an open seat is open _to a particular student_ (seats reserved for a program) is not modelled. `reservedSeats` and `restrictions` are display-only until a data source provides per-program availability.

## 6. Problem and result

```
ScheduleProblem
  term            { id, startDate, endDate }
  courses[]       the requested courses (full data); their order defines schedule numbering (§6.1)
  constraints     HardConstraints
  preferences     RankingPreferences   (ranking-model.md)
  topK            int ≥ 1, how many ranked schedules to return
  maxListed       int ≥ 1, how many schedules to list
```

A course code that appears twice in `courses` is an error.

### 6.1 Canonical order and schedule numbers

Every valid schedule has a **number**, so the student can refer to "schedule 124".

The **position vector** of a schedule is the concatenation, over the requested courses in problem order, of:

```
(group index, section index in component 1, section index in component 2, ...)
```

where every index is the zero-based position in the course data as given: the group's position in `sectionGroups`, and the chosen section's position in its component's `sections`, with components taken in the group's `components` order. Indices refer to the full data, before any section is removed by a hard constraint.

The **canonical order** sorts valid schedules by position vector, lexicographically. Two different schedules always differ at some index, so the order is total.

The **number** of a valid schedule is its one-based position in the canonical order of all valid schedules. Numbers are therefore stable for a given problem, and schedules with nearby numbers differ only in their last courses.

### 6.2 Result

```
SolveResult
  status          complete | partial | infeasible | empty
  totalSchedules  number of valid schedules counted
  schedules[]     the first min(totalSchedules, maxListed) valid schedules in canonical order
  ranked[]        see ranking-model.md §5
```

| status       | Meaning                                                                                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `complete`   | Every valid schedule was visited. `totalSchedules` is exact and at least 1.                                                                                                                  |
| `infeasible` | Every possibility was checked and no valid schedule exists.                                                                                                                                  |
| `partial`    | A time or work budget, or a cancellation, stopped the search. `totalSchedules` counts the valid schedules visited so far, which form a prefix of the canonical order. It may be 0. See §6.3. |
| `empty`      | No courses were requested. Zero schedules, not one empty schedule.                                                                                                                           |

### 6.3 Partial results

The search visits schedules in canonical order. If it stops early, everything it reports is still true, just incomplete: the listed schedules are valid and correctly numbered, `totalSchedules` is a lower bound on the real total, and `ranked` is the best of the schedules visited. The interface says so and never presents a partial result as complete.

## 7. Identity

A schedule is identified by its **canonical key**: the IDs of all chosen sections, sorted ascending by UTF-16 code unit order (JavaScript's default `sort()`), joined with `|`. Two schedules with the same set of sections are the same schedule.

## 8. Clarifications

These were raised while building the independent reference solver. Both implementations follow them.

- **Cancelled sections and H9.** A cancelled section breaks H3. It is also inadmissible under H9 in every mode (§5.1), so a rule-by-rule checker may report both. Diagnostics report only the first, `cancelled`.
- **Sections whose own meetings overlap.** Such a section passes every per-section rule (H3–H9) and is then eliminated under H2. Diagnostics count it as an internal conflict, not under a rejection reason.
- **`Section.kind` equals its component's kind.** The dataset schema rejects data where they differ, so either may be used.
- **A duplicated course code** makes `solve` throw. It is a programming error in the caller, not a result status.
- **Inputs are assumed well formed.** The "≥ 1" rules of §2, `start < end` for meetings and blocked times, and `startDate <= endDate` are enforced where data enters the app (the dataset schema and the saved-settings schema), not by the engine. Behaviour on data that breaks them is unspecified.
- **Preferences never affect validity or numbering.** Changing a goal or a preference changes only `ranked`.
