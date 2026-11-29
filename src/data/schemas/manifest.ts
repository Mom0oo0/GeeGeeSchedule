import { z } from 'zod';
import { LIMITS, findDuplicates, isoDateSchema, isoTimestampSchema, termIdSchema, text } from './primitives';

/**
 * Term file paths are resolved against the manifest URL. Restricting them to one flat
 * directory stops a tampered manifest from pointing the app at "../" or another origin.
 */
const termFilePathSchema = z
  .string()
  .max(LIMITS.idLength + 12)
  .regex(/^terms\/[a-z0-9-]+\.json$/, 'Term files must be paths like "terms/2026-fall.json"');

export const manifestTermSchema = z
  .object({
    id: termIdSchema,
    name: text(LIMITS.shortText),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    file: termFilePathSchema,
  })
  .refine((t) => t.startDate <= t.endDate, {
    error: 'Term startDate must not be after endDate',
    path: ['endDate'],
  });

export const provenanceSchema = z.object({
  source: text(LIMITS.shortText),
  generator: text(LIMITS.title).exactOptional(),
  seed: z.int().exactOptional(),
  notes: text(LIMITS.notes).exactOptional(),
});

/** public/data/v1/manifest.json: the entry point that lists available terms. */
export const manifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    generatedAt: isoTimestampSchema,
    synthetic: z.boolean(),
    provenance: provenanceSchema,
    terms: z.array(manifestTermSchema).min(1).max(LIMITS.termsPerManifest),
  })
  .superRefine((manifest, ctx) => {
    for (const { value, index } of findDuplicates(manifest.terms.map((t) => t.id))) {
      ctx.addIssue({ code: 'custom', path: ['terms', index, 'id'], message: `Duplicate term ${value}` });
    }
  });

export type ManifestJson = z.output<typeof manifestSchema>;
