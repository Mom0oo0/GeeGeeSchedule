import type { ResolvedCourse } from './resolveSchedule';

const DAY_START = 8 * 60;
const DAY_END = 22 * 60;
const COLUMN = 10;
const GAP = 2;
const HEIGHT = 40;

/**
 * A miniature week: five columns, one coloured stroke per class. Lets students compare the shape of
 * alternatives at a glance. Purely visual; the adjacent text carries the same information.
 */
export function ScheduleFingerprint({ courses }: { courses: readonly ResolvedCourse[] }) {
  const width = 5 * COLUMN + 4 * GAP;
  const y = (m: number) =>
    ((Math.min(Math.max(m, DAY_START), DAY_END) - DAY_START) / (DAY_END - DAY_START)) * HEIGHT;
  return (
    <svg aria-hidden width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} className="shrink-0">
      {[0, 1, 2, 3, 4].map((d) => (
        <rect
          key={d}
          x={d * (COLUMN + GAP)}
          y={0}
          width={COLUMN}
          height={HEIGHT}
          rx={1.5}
          fill="var(--surface-2)"
        />
      ))}
      {courses.flatMap((rc) =>
        rc.sections.flatMap((s) =>
          s.meetings.map((m, i) =>
            m.type === 'timed' && m.day < 5 ? (
              <rect
                key={`${s.id}${i}`}
                x={m.day * (COLUMN + GAP) + (m.weekPattern === 'even' ? COLUMN / 2 : 0)}
                y={y(m.start)}
                width={m.weekPattern === 'every' ? COLUMN : COLUMN / 2}
                height={Math.max(1.5, y(m.end) - y(m.start))}
                rx={1}
                fill={`var(--c${rc.colorIndex % 8}-bar)`}
              />
            ) : null,
          ),
        ),
      )}
    </svg>
  );
}
