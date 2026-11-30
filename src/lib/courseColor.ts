import type { CSSProperties } from 'react';
import { COURSE_COLOR_COUNT } from '@/stores/persistence';

/** CSS variables consumed by the .course-tint / .course-bar / .course-ink utilities. */
export function courseColorStyle(colorIndex: number): CSSProperties {
  const i = ((colorIndex % COURSE_COLOR_COUNT) + COURSE_COLOR_COUNT) % COURSE_COLOR_COUNT;
  return {
    '--course-tint': `var(--c${i}-tint)`,
    '--course-bar': `var(--c${i}-bar)`,
    '--course-ink': `var(--c${i}-ink)`,
  } as CSSProperties;
}
