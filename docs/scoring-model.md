# Scoring model

This document defines how valid schedules are ranked. It is normative: the production scorer (`src/engine/scoring/`) and the independent reference scorer (`tests/reference-solver/`) both implement exactly these formulas.

## 1. Overview

Each metric produces a **raw value** in its natural unit (minutes, days, counts). The raw value is then mapped to a **penalty** `p ∈ [0, 1)`, where 0 means fully satisfied. Penalties are combined by a weighted average:

```
P = Σ_i (w_i · p_i) / Σ_i w_i      over active metrics with w_i > 0
P = 0                             if no metric is active
score = 100 · (1 − P)
```

**Interpretation of the score.** `score` is the weighted average satisfaction across the preferences the student has turned on, on a 0–100 scale. A score of 100 means every active preference is fully met. A score of 50 means the weighted average metric is at its half-saturation point (§2). It is **not** a probability and not a percentile among schedules.

Lower `P` is better. Ranking uses `P`, not the rounded score (§6).

## 2. Normalization

Most metrics use the same monotone saturating map:

```
sat(x, k) = x / (x + k)      for x ≥ 0, k > 0
```

`k` is the **half-saturation constant**: the raw value that produces a penalty of 0.5. This map was chosen because:

- it is strictly increasing, so ranking within a single metric is never distorted and no two different raw values collapse to the same penalty (unlike clipping);
- it is bounded, so one extreme metric cannot dominate the weighted sum;
- `k` is a single interpretable number per metric ("3 hours of gaps a week is half as bad as it gets").

The instructor-rating metric is already on `[0, 1]` and is used directly (§4).

## 3. Week expansion

Alternating-week meetings make "a week" ambiguous, so metrics are evaluated on two concrete weeks:

- **Week A** contains timed meetings with pattern `every` or `odd`.
- **Week B** contains timed meetings with pattern `every` or `even`.

For a per-week metric `f`, the raw value is `(f(A) + f(B)) / 2`, except for `maxGap`, which uses `max(f(A), f(B))`. `startDate` and `endDate` are **ignored** for scoring: a meeting counts in every week of its pattern. This is a documented limitation. It is exact for full-term sections, which make up the large majority.

Within a week, a **day's meetings** are the timed meetings on that day, sorted by start time. `tba` and `async` meetings do not contribute to time-based metrics.

A **campus meeting** is a timed meeting of a section whose delivery is `in-person` or `hybrid`. Hybrid sections are assumed to meet in person at their scheduled times.

## 4. Metrics

Each metric has an ID, a raw-value definition, a normalization, and a monotonicity property. Monotonicity is used by the solver's branch-and-bound.

| ID             | Raw value `x` (per week, then combined per §3)                                                                                                                                                                                              | Penalty       | `k` | Active when                         | Monotone?      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | --- | ----------------------------------- | -------------- |
| `gaps`         | Sum over days of idle minutes between consecutive meetings: `Σ max(0, next.start − prevEnd)`, where `prevEnd` is the running maximum end time on that day.                                                                                  | `sat(x, 180)` | 180 | always                              | **No**         |
| `maxGap`       | Longest single idle period between consecutive meetings on any day, defined as for `gaps`. Combined with `max` over weeks.                                                                                                                  | `sat(x, 90)`  | 90  | always                              | **No**         |
| `campusDays`   | Number of distinct days with at least one campus meeting.                                                                                                                                                                                   | `sat(x, 3)`   | 3   | always                              | Yes            |
| `campusTime`   | Sum over days of `(last campus meeting end − first campus meeting start)`.                                                                                                                                                                  | `sat(x, 900)` | 900 | always                              | Yes            |
| `earlyStart`   | Sum over days with any timed meeting of `max(0, preferredStart − earliest meeting start)`.                                                                                                                                                  | `sat(x, 120)` | 120 | `preferredStart != null`            | Yes            |
| `lateEnd`      | Sum over days with any timed meeting of `max(0, latest meeting end − preferredEnd)`.                                                                                                                                                        | `sat(x, 120)` | 120 | `preferredEnd != null`              | Yes            |
| `daysOff`      | Number of days in `preferredDaysOff` that have any timed meeting.                                                                                                                                                                           | `sat(x, 1)`   | 1   | `preferredDaysOff` non-empty        | Yes            |
| `lunch`        | Number of days with any timed meeting for which no free interval of at least `lunchMinutes` (default 45) lies entirely inside the lunch window `[lunchStart, lunchEnd]` (default 11:00–14:00). Free means not covered by any timed meeting. | `sat(x, 1)`   | 1   | `lunch` enabled                     | Yes (see note) |
| `balance`      | Population standard deviation of total class minutes on each day Monday–Friday (5 values; weekend meetings are ignored for this metric).                                                                                                    | `sat(x, 60)`  | 60  | always                              | **No**         |
| `rating`       | See §4.1. Already on `[0, 1]`.                                                                                                                                                                                                              | `x`           | —   | always                              | Additive bound |
| `instructors`  | `missedPreferred + avoidedSections`, see §4.2. Not week-based.                                                                                                                                                                              | `sat(x, 1)`   | 1   | preferred or avoided list non-empty | Yes (additive) |
| `availability` | Sum over chosen sections of the section's availability cost (§4.3). Not week-based.                                                                                                                                                         | `sat(x, 1)`   | 1   | always                              | Yes (additive) |
| `delivery`     | Sum over chosen sections: 0 if delivery equals `preferredDelivery`, 0.5 if either one is `hybrid`, otherwise 1. Not week-based.                                                                                                             | `sat(x, 2)`   | 2   | `preferredDelivery != null`         | Yes (additive) |

**Lunch monotonicity note.** Adding a meeting can only shrink free time. A day that already lacks a lunch slot can never regain one, and a day without meetings contributes 0. So the count of violating days in a partial schedule is a valid lower bound on the final count.

### 4.1 Instructor rating

Ratings are on a 1–5 scale with `n` reviews. To account for review-count uncertainty, each rated instructor gets a **Bayesian-adjusted** rating, shrunk toward a prior:

```
adjusted = (C · m + n · r) / (C + n)        C = 8 (prior strength in reviews), m = 3.5 (prior mean)
```

One perfect review gives `(8·3.5 + 1·5)/9 ≈ 3.67`. Two hundred reviews averaging 4.6 give `≈ 4.56`. The prior mean of 3.5 is a deliberately neutral value near the middle of the scale. It is configurable when real data allows estimating the population mean.

**Missing data is neutral, not worst.** An instructor with no rating, or a section with no assigned instructor, takes the value `m` (3.5). The UI separately reports **rating coverage**, the share of sections with at least one rated instructor, so a missing rating is never shown as a low rating.

```
sectionRating(s)  = mean of adjusted ratings of s.instructorIds that are rated; m if none are rated
coursePenalty(o)  = mean over sections s in option o of (5 − sectionRating(s)) / 4
rating raw x      = mean over requested courses of coursePenalty(chosen option)
```

Averaging per course first gives every course equal weight, however many components it has.

### 4.2 Instructor preferences

- `missedPreferred`: the number of requested courses where (a) at least one section anywhere in the course (any group, any component, before any filtering) lists a preferred instructor, and (b) the chosen option contains no section that lists a preferred instructor.
- `avoidedSections`: the number of chosen sections that list at least one avoided instructor.

Excluding an instructor is a hard constraint (H6), not a preference.

### 4.3 Availability cost per section

| status   | cost                                                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------- |
| open     | 0                                                                                                                      |
| unknown  | 0.25                                                                                                                   |
| waitlist | `0.5 + 0.5 · min(1, waitlistSize / waitlistCapacity)` when both are known and `waitlistCapacity > 0`; otherwise `0.75` |
| closed   | 1 (only reachable in planning mode)                                                                                    |

## 5. Default weights and presets

Weights are integers 0–10. A weight of 0 turns the metric off. Inactive metrics (column "Active when") are excluded from both the numerator and the denominator, so turning on a weight for a metric with no target does not inflate scores.

| Metric       | Balanced (default) | Compact | Fewer days | Late mornings | Best professors | Open seats |
| ------------ | ------------------ | ------- | ---------- | ------------- | --------------- | ---------- |
| gaps         | 6                  | 10      | 4          | 4             | 3               | 3          |
| maxGap       | 2                  | 6       | 1          | 1             | 1               | 1          |
| campusDays   | 5                  | 4       | 10         | 3             | 2               | 2          |
| campusTime   | 2                  | 8       | 3          | 2             | 1               | 1          |
| earlyStart   | 4                  | 2       | 2          | 10            | 2               | 2          |
| lateEnd      | 3                  | 2       | 2          | 2             | 2               | 2          |
| daysOff      | 6                  | 4       | 8          | 4             | 4               | 4          |
| lunch        | 3                  | 1       | 1          | 3             | 2               | 2          |
| balance      | 0                  | 0       | 0          | 0             | 0               | 0          |
| rating       | 4                  | 2       | 2          | 2             | 10              | 2          |
| instructors  | 6                  | 4       | 4          | 4             | 8               | 4          |
| availability | 5                  | 3       | 3          | 3             | 3               | 10         |
| delivery     | 4                  | 4       | 4          | 4             | 4               | 4          |

Default targets: `preferredStart` 9:00, `preferredEnd` 18:00, lunch enabled with 45 minutes in 11:00–14:00, `preferredDaysOff` empty, `preferredDelivery` null.

## 6. Ranking and tie-breaking

Schedules are sorted by:

1. `P` ascending;
2. then the canonical key (scheduling-semantics.md §7) ascending, by UTF-16 code unit order.

The order is therefore total and deterministic. When comparing two independently computed `P` values (for example, production against reference), use an absolute tolerance of `1e-9`. Floating-point summation order may differ in the last bits.

## 7. Limitations

- Date ranges are ignored for scoring (§3). Half-term sections are scored as if they ran all term.
- Gap metrics treat an online synchronous class between two campus classes as occupied time, not idle time.
- `balance` conflicts by design with `campusDays`. Both are available because students value them differently.
- Ratings in the demo are synthetic. Real ratings require a provider with redistribution rights.
- Half-saturation constants are judgement calls. They are documented here so they can be challenged and tuned against real student feedback.

## 8. Clarifications

These were raised while building the independent reference solver. Both implementations follow them.

- **campusTime** per day is the latest end minus the earliest start among that day's campus meetings, even if meetings nest.
- **balance** sums meeting durations per day; it does not take the length of their union. The two differ only when date-disjoint meetings overlap within one scoring week (§3).
- A metric with no configured target (for example `earlyStart` when `preferredStart` is null) reports a raw value of 0.
- A metric is **active** when its target is configured **and** its weight is greater than 0.
- The lunch window behaves as the half-open interval `[lunchStart, lunchEnd)`. A free run may touch both ends of the window.
- Duplicate days in `preferredDaysOff` count once.
