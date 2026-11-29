# Scheduling semantics

This document is the normative definition of what a **valid schedule** is. Two implementations are built against it independently:

- the production solver in `src/engine/`
- the exhaustive reference solver in `tests/reference-solver/`

When they disagree, this document decides which one is wrong. If the document itself is ambiguous, fix the document first.

Scoring (how valid schedules are ranked) is defined separately in [scoring-model.md](scoring-model.md).

## 1. Time representation

| Concept       | Representation                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| Time of day   | Integer minutes after local midnight, `0 ≤ t ≤ 1440`. 8:30 is `510`.                                                 |
| Day of week   | Integer `0..6`, Monday = `0`, Sunday = `6`.                                                                          |
| Calendar date | ISO `YYYY-MM-DD` string, interpreted in `America/Toronto`. Lexicographic comparison equals chronological comparison. |
| Interval      | Half-open `[start, end)`, with `start < end`. A class ending at 10:00 and one starting at 10:00 do **not** overlap.  |

All course times are local to `America/Toronto`. The engine never converts time zones. That only happens at export.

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
  kind            LEC | LAB | TUT | DGD | SEM | WRK | STG (other kinds are allowed)
  sections[]      ≥ 1, alternatives; exactly one is chosen
Section
  id              globally unique within a term, e.g. "CSI2110-A01"
  instructorIds[] may be empty (instructor not yet assigned)
  language        en | fr | bilingual
  delivery        in-person | online | hybrid
  meetings[]      ≥ 1
  availability    see §5
Meeting =
  | { type: "timed", day, start, end, weekPattern, startDate?, endDate?, location? }
  | { type: "tba" }     time not yet published
  | { type: "async" }   no scheduled time (asynchronous online work)
weekPattern = every | odd | even
```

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

`tba` and `async` meetings never conflict with anything **in the conflict relation**. TBA handling is a separate hard constraint (§4, `allowTba`), so unknown times are never silently treated as conflict-free. Either they are excluded, or they are allowed and the schedule is flagged.

> **Conservative approximation:** conditions 3 and 4 are checked independently. A meeting with pattern `odd`, limited to a date range that happens to contain only even-numbered weeks, would still be treated as conflicting with an `odd` meeting. That can only reject a valid schedule, never accept an invalid one.

Odd and even weeks are counted from the term's first week (week 1 is odd). All sections in a term share that numbering.

## 4. Hard constraints

A schedule is **valid** if and only if every rule below holds. Rules H1–H3 are structural. H4–H16 are user-configurable through `HardConstraints`.

| #   | Rule                                                                                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Every requested course has exactly one option (§2.1).                                                                                                                                                                      |
| H2  | No two timed meetings in the schedule conflict (§3). This includes two meetings of the same section and meetings within one course's option.                                                                               |
| H3  | No chosen section is `cancelled` (§5). This applies in every mode.                                                                                                                                                         |
| H4  | `lockedSectionIds`: for each locked section `s` that belongs to a requested course, the schedule contains `s`. Locked IDs that belong to no requested course are ignored.                                                  |
| H5  | `excludedSectionIds`: no chosen section is excluded. If a section is both locked and excluded, the schedule is infeasible.                                                                                                 |
| H6  | `excludedInstructorIds`: no chosen section lists an excluded instructor in `instructorIds`.                                                                                                                                |
| H7  | `blockedTimes`: no timed meeting overlaps a blocked interval `{day, start, end}`. Overlap means same day and `start < b.end && b.start < end`, regardless of week pattern or dates, because blocked times are weekly.      |
| H8  | `requiredDaysOff`: no timed meeting falls on any listed day. This applies to every delivery mode.                                                                                                                          |
| H9  | `earliestStart` (nullable): every timed meeting has `start >= earliestStart`.                                                                                                                                              |
| H10 | `latestEnd` (nullable): every timed meeting has `end <= latestEnd`.                                                                                                                                                        |
| H11 | `languages` (nullable means any): every chosen section's language is listed. A `bilingual` section satisfies any non-empty list.                                                                                           |
| H12 | `deliveryModes` (nullable means any): every chosen section's delivery mode is listed.                                                                                                                                      |
| H13 | `availabilityMode`: every chosen section is admissible under the mode (§5.1).                                                                                                                                              |
| H14 | `maxWaitlistSize` (nullable): every chosen section with status `waitlist` has a known `waitlistSize` with `waitlistSize <= maxWaitlistSize`. A waitlisted section with an unknown size is rejected when this limit is set. |
| H15 | `maxWaitlistedCourses` (nullable): the number of requested courses whose option contains at least one `waitlist` section is `<= maxWaitlistedCourses`.                                                                     |
| H16 | `allowTba`: when `false`, no chosen section has a `tba` meeting.                                                                                                                                                           |

Empty `languages` or `deliveryModes` arrays are rejected at validation. "Any" is expressed as `null`.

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

`status` is the source of truth. The engine never derives status from the counts. The counts are for display and for the waitlist rules (H14, scoring).

### 5.1 Admissibility by mode

| status    | `open-only`                        | `allow-waitlist`                   | `planning`           |
| --------- | ---------------------------------- | ---------------------------------- | -------------------- |
| open      | yes                                | yes                                | yes                  |
| waitlist  | no                                 | yes (subject to H14)               | yes (subject to H14) |
| closed    | no                                 | no                                 | yes                  |
| unknown   | only if `allowUnknownAvailability` | only if `allowUnknownAvailability` | yes                  |
| cancelled | no (H3)                            | no (H3)                            | no (H3)              |

## 6. Problem and result

```
ScheduleProblem
  term            { id, startDate, endDate }
  courses[]       the requested courses (full data), order is significant for display only
  constraints     HardConstraints
  preferences     SoftPreferences   (scoring-model.md)
  instructors     map id -> rating info (scoring-model.md §4)
  topK            int ≥ 1
```

The solver returns up to `topK` valid schedules, sorted by the ranking in scoring-model.md §6. If fewer than `topK` valid schedules exist, it returns all of them.

An empty `courses` list is a degenerate problem. It returns zero schedules with status `empty`, not one empty schedule.

## 7. Identity

A schedule is identified by its **canonical key**: the IDs of all chosen sections, sorted ascending by UTF-16 code unit order (JavaScript's default `sort()`), joined with `|`. Two schedules with the same set of sections are the same schedule.
