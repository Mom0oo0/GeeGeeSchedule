# Ranking model

This document defines which valid schedules are shown first. It is normative: the production engine (`src/engine/ranking/`) and the independent reference solver (`tests/reference-solver/`) both implement exactly these rules.

## 1. Principles

The student makes the judgement, not the algorithm. So:

- **Every valid schedule is listed**, numbered in canonical order (scheduling-semantics.md §6.1). Nothing valid is hidden.
- **Ranking is optional help.** On top of the full list, the engine picks out a short **top K** (the app uses 20) so the student has a good place to start.
- **No weights, no scores.** The order is a fixed sequence of plain comparisons that can be said in one sentence: _fewest days first if you asked for that, then schedules that break fewer of your preferences, then the least waiting between classes if you asked for that._
- Requirements are not part of ranking. They remove schedules (scheduling-semantics.md §4).

## 2. Week expansion

Alternating-week meetings make "a week" ambiguous, so every measure is taken over a two-week cycle:

- **Week A** contains timed meetings with pattern `every` or `odd`.
- **Week B** contains timed meetings with pattern `every` or `even`.

A measure defined "per week" below is computed on week A and on week B, and the two values are **added**. All measures are therefore whole numbers. A section that meets every week simply counts twice.

`startDate` and `endDate` are **ignored** for ranking: a meeting counts in every week of its pattern. This is exact for full-term sections, which are the large majority.

Within a week, a **day's meetings** are the timed meetings on that day. `tba` and `async` meetings do not contribute to any measure. Delivery does not matter: an online class at a fixed time counts like any other class.

## 3. Measures

### 3.1 `days`

Per week: the number of distinct days that have at least one timed meeting.

### 3.2 `missed`

The number of broken preferences. A preference is never a requirement: breaking one only moves a schedule down.

```
missed = earlyStartDays + lateEndDays + daysOffBroken + 2 · sectionMisses
```

| Part             | Definition                                                                                                                      | When the preference is not set |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `earlyStartDays` | Per week: the number of days whose earliest timed meeting starts before `preferredStart`.                                       | `preferredStart == null` → 0   |
| `lateEndDays`    | Per week: the number of days whose latest timed meeting ends after `preferredEnd`.                                              | `preferredEnd == null` → 0     |
| `daysOffBroken`  | Per week: the number of distinct days in `preferredDaysOff` that have at least one timed meeting. Duplicate entries count once. | empty list → 0                 |
| `sectionMisses`  | Not week-based; see below. It is doubled in `missed` because a section choice holds in both weeks of the cycle.                 | empty list → 0                 |

**Preferred sections.** `preferredSectionIds` lists the sections the student marked as preferred. For each requested course, let `K` be the set of component kinds `k` (LEC, LAB, ...) such that at least one section of kind `k` anywhere in the course (any group, removed by a hard constraint or not) is preferred. The chosen option **misses** kind `k` when it contains no preferred section of kind `k`. `sectionMisses` is the number of missed kinds, summed over the requested courses.

Consequences worth stating:

- Preferring two alternative lectures of a course is satisfied by either.
- Preferring a lecture in group A and choosing group B is one miss (LEC), even though group B has its own lecture.
- A preferred section that is also excluded, or otherwise inadmissible, can never be chosen, so every schedule misses it equally and the order is unaffected.
- Preferred IDs that belong to no requested course are ignored.

### 3.3 `gapMinutes`

Per week: the sum over days of the idle minutes between consecutive meetings. With the day's meetings sorted by start time (ties by end time) and `prevEnd` the running maximum end time so far, each meeting adds `max(0, start − prevEnd)`.

## 4. Order

The student may switch on two optional **goals**: `fewerDays` and `compactDays`. Schedule `S` ranks before `T` when the first of these comparisons that differs favours `S`:

| Step | Applies when        | Comparison              |
| ---- | ------------------- | ----------------------- |
| 1    | `goals.fewerDays`   | smaller `days`          |
| 2    | always              | smaller `missed`        |
| 3    | `goals.compactDays` | smaller `gapMinutes`    |
| 4    | always              | smaller schedule number |

Step 4 makes the order total and deterministic. Every quantity is an integer, so there are no rounding or tolerance questions.

**Why this order.** A whole day off is worth more than a preference: a student who asked for fewer days would take two free days with one early class over one free day with none. A preference in turn is worth more than a few minutes of waiting: gap time differs slightly between almost any two schedules, so if it came first, preferences would almost never decide anything. The order is fixed so the student never has to rank their own goals.

### 4.1 When ranking is active

Ranking is **active** when at least one of these holds: `goals.fewerDays`, `goals.compactDays`, `preferredStart != null`, `preferredEnd != null`, `preferredDaysOff` is non-empty, `preferredSectionIds` is non-empty.

When ranking is not active there is nothing to rank by, and `ranked` is empty. The student browses the full numbered list.

## 5. Result

```
ranked[]   when ranking is active: the first min(topK, totalSchedules) valid schedules in the order of §4
           otherwise: empty
```

Each ranked schedule carries its schedule number and all of its measures (`days`, `gapMinutes`, `missed`, and the four parts of `missed`), whether or not the goal that uses a measure is switched on.

When the search is cut short (`partial`, scheduling-semantics.md §6.3), `ranked` is the top of the schedules visited so far. Better ones may exist among those not visited.

## 6. Limitations

- Date ranges are ignored (§2). Half-term sections are measured as if they ran all term.
- `missed` counts days, not minutes: starting 5 minutes early and 2 hours early are the same single miss.
- `days` counts any day with a scheduled class, including a day with only online classes.
- Seat status never affects the order. Full and waitlisted sections are marked in the interface instead.
- Professor ratings never affect the order. They are shown beside each section so the student can prefer or remove sections.

## 7. Clarifications

These were raised while building the independent reference solver. Both implementations follow them.

- **A chosen group without the preferred kind is a miss.** If a lab in group A is preferred and group B has no lab at all, choosing group B misses LAB once.
- **Ranking is active whenever a preference is set, even one that changes nothing** (§4.1 is purely about what is set). A preferred section ID from a course that is not requested, a preferred day off on which no section meets, or a preferred start of midnight all make ranking active; every schedule then has the same `missed`, and the order falls through to the next step.
- **`sectionMisses` counts kinds, not sections.** Preferring three lectures of one course and using none of them is one miss.
