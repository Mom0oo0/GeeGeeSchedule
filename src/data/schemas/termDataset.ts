import { z } from 'zod';
import { courseSchema, instructorSchema } from './course';
import { LIMITS, isoDateSchema, isoTimestampSchema, termIdSchema, text } from './primitives';

export const termSchema = z
  .object({
    id: termIdSchema,
    name: text(LIMITS.shortText),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
  })
  .refine((t) => t.startDate <= t.endDate, {
    error: 'Term startDate must not be after endDate',
    path: ['endDate'],
  });

/** Stop reporting integrity problems after this many: one is enough to reject the file. */
const MAX_INTEGRITY_ISSUES = 50;

/**
 * One term's course offering. Field-level rules live in the element schemas; this adds the
 * cross-record rules the engine relies on (docs/scheduling-semantics.md §2): unique course
 * codes, section IDs unique across the whole term, and resolvable instructor references.
 */
export const termDatasetSchema = z
  .object({
    schemaVersion: z.literal(1),
    term: termSchema,
    generatedAt: isoTimestampSchema,
    synthetic: z.boolean(),
    courses: z.array(courseSchema).max(LIMITS.coursesPerTerm),
    instructors: z.array(instructorSchema).max(LIMITS.instructorsPerTerm),
  })
  .superRefine((dataset, ctx) => {
    let issues = 0;
    const report = (path: (string | number)[], message: string) => {
      if (issues++ < MAX_INTEGRITY_ISSUES) ctx.addIssue({ code: 'custom', path, message });
    };

    const instructorIds = new Set<string>();
    dataset.instructors.forEach((instructor, i) => {
      if (instructorIds.has(instructor.id))
        report(['instructors', i, 'id'], `Duplicate instructor ${instructor.id}`);
      instructorIds.add(instructor.id);
    });

    const { startDate: termStart, endDate: termEnd } = dataset.term;
    const courseCodes = new Set<string>();
    const sectionIds = new Set<string>();

    dataset.courses.forEach((course, c) => {
      if (courseCodes.has(course.code)) report(['courses', c, 'code'], `Duplicate course ${course.code}`);
      courseCodes.add(course.code);

      course.sectionGroups.forEach((group, g) => {
        group.components.forEach((component, k) => {
          component.sections.forEach((section, s) => {
            const path = ['courses', c, 'sectionGroups', g, 'components', k, 'sections', s];
            if (sectionIds.has(section.id)) report([...path, 'id'], `Duplicate section ID ${section.id}`);
            sectionIds.add(section.id);

            section.instructorIds.forEach((id, n) => {
              if (!instructorIds.has(id)) report([...path, 'instructorIds', n], `Unknown instructor ${id}`);
            });

            // A date range outside the term usually means sections from another term leaked in,
            // which would put calendar exports and odd/even week numbering in the wrong place.
            section.meetings.forEach((meeting, m) => {
              if (meeting.type !== 'timed') return;
              for (const key of ['startDate', 'endDate'] as const) {
                const date = meeting[key];
                if (date !== undefined && (date < termStart || date > termEnd)) {
                  report([...path, 'meetings', m, key], `Meeting ${key} ${date} is outside the term`);
                }
              }
            });
          });
        });
      });
    });
  });

export type TermDatasetJson = z.output<typeof termDatasetSchema>;
