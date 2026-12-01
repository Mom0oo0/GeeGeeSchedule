import { z } from 'zod';
import {
  LIMITS,
  countSchema,
  courseCodeSchema,
  dayOfWeekSchema,
  findDuplicates,
  httpsUrlSchema,
  idSchema,
  isoDateSchema,
  isoTimestampSchema,
  minutesSchema,
  text,
} from './primitives';

/** Schemas mirroring src/engine/types/model.ts. Cross-record integrity lives in termDataset.ts. */

/** A uOttawa component code such as LEC, LAB, TUT, DGD, SEM, REC. New codes need no schema change. */
export const componentKindSchema = z
  .string()
  .regex(/^[A-Z]{2,4}$/, 'Component kinds look like "LEC" or "LAB"');

export const locationSchema = z.object({
  campus: text(LIMITS.shortText),
  building: text(LIMITS.shortText),
  room: text(LIMITS.shortText),
});

export const timedMeetingSchema = z
  .object({
    type: z.literal('timed'),
    day: dayOfWeekSchema,
    start: minutesSchema,
    end: minutesSchema,
    weekPattern: z.enum(['every', 'odd', 'even']),
    // exactOptional: the engine types use exactOptionalPropertyTypes, so a present-but-undefined
    // key would not be assignable. JSON cannot carry undefined anyway.
    startDate: isoDateSchema.exactOptional(),
    endDate: isoDateSchema.exactOptional(),
    location: locationSchema.exactOptional(),
  })
  .refine((m) => m.start < m.end, { error: 'Meeting start must be before its end', path: ['end'] })
  .refine((m) => m.startDate === undefined || m.endDate === undefined || m.startDate <= m.endDate, {
    error: 'Meeting startDate must not be after endDate',
    path: ['endDate'],
  });

export const meetingSchema = z.discriminatedUnion('type', [
  timedMeetingSchema,
  z.object({ type: z.literal('tba') }),
  z.object({ type: z.literal('async') }),
]);

export const availabilitySchema = z.object({
  status: z.enum(['open', 'closed', 'waitlist', 'cancelled', 'unknown']),
  capacity: countSchema,
  enrolled: countSchema,
  waitlistCapacity: countSchema,
  waitlistSize: countSchema,
  reservedSeats: countSchema,
  restrictions: z.array(text(LIMITS.restriction)).max(LIMITS.restrictionsPerSection),
  updatedAt: isoTimestampSchema,
});

export const sectionSchema = z.object({
  id: idSchema,
  code: z.string().regex(/^[A-Z0-9]{1,8}$/, 'Section codes look like "A00" or "B01"'),
  kind: componentKindSchema,
  instructorIds: z
    .array(idSchema)
    .max(LIMITS.instructorsPerSection)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate instructor ID in section'),
  language: z.enum(['en', 'fr', 'bilingual']),
  delivery: z.enum(['in-person', 'online', 'hybrid', 'unknown']),
  meetings: z.array(meetingSchema).min(1).max(LIMITS.meetingsPerSection),
  availability: availabilitySchema,
});

export const componentSchema = z
  .object({
    kind: componentKindSchema,
    sections: z.array(sectionSchema).min(1).max(LIMITS.sectionsPerComponent),
  })
  .superRefine((component, ctx) => {
    // The solver picks "one section per component"; a mislabelled section would be shown
    // under the wrong heading and mis-scored by kind-aware rules.
    component.sections.forEach((section, i) => {
      if (section.kind !== component.kind) {
        ctx.addIssue({
          code: 'custom',
          path: ['sections', i, 'kind'],
          message: `Section kind ${section.kind} does not match its component kind ${component.kind}`,
        });
      }
    });
  });

export const sectionGroupSchema = z.object({
  id: z.string().regex(/^[A-Z0-9]{1,6}$/, 'Group IDs look like "A"'),
  components: z.array(componentSchema).min(1).max(LIMITS.componentsPerGroup),
});

export const courseSchema = z
  .object({
    code: courseCodeSchema,
    title: text(LIMITS.title),
    credits: z.number().min(0).max(LIMITS.maxCredits).nullable(),
    faculty: text(LIMITS.shortText).exactOptional(),
    department: text(LIMITS.shortText).exactOptional(),
    description: text(LIMITS.description).exactOptional(),
    gradesUrl: httpsUrlSchema.exactOptional(),
    sectionGroups: z.array(sectionGroupSchema).min(1).max(LIMITS.groupsPerCourse),
  })
  .superRefine((course, ctx) => {
    for (const { value, index } of findDuplicates(course.sectionGroups.map((g) => g.id))) {
      ctx.addIssue({
        code: 'custom',
        path: ['sectionGroups', index, 'id'],
        message: `Duplicate section group ${value}`,
      });
    }
  });

export const instructorRatingSchema = z.object({
  overall: z.number().min(1).max(5),
  reviewCount: z
    .int()
    .min(0)
    .max(LIMITS.maxCount * 10),
  difficulty: z.number().min(1).max(5).nullable(),
  sourceUrl: httpsUrlSchema.nullable(),
  updatedAt: isoTimestampSchema,
});

export const instructorSchema = z.object({
  id: idSchema,
  name: text(LIMITS.title),
  rating: instructorRatingSchema.nullable(),
});
