/**
 * Curated demo dataset generator (Fall 2026 and Winter 2027).
 *
 * Everything here is SYNTHETIC: codes and titles follow uOttawa conventions, but sections,
 * times, rooms, instructors, ratings and availability are invented. Output is deterministic:
 * a fixed master seed, one independent PRNG stream per (term, course), and a fixed snapshot time.
 *
 * Edge cases (hand-built in edgeCases.ts; tests search the data for each, so keep this list true):
 * - Online and hybrid sections ............ ADM1300 (B00 synchronous online, C00 hybrid in-person + async)
 * - Asynchronous-only course .............. HSS1100 (every meeting is { type: 'async' })
 * - TBA meeting times ..................... CSI4900 (A00 meeting { type: 'tba' })
 * - Alternating-week labs (odd/even) ...... PHY1121 (fall), PHY1122 (winter)
 * - Half-term section with a date range ... PHI1101 group B (first six weeks of the term)
 * - No feasible combination ............... BIO1130 (every lab overlaps its own lecture)
 * - Friday-only sections .................. ENG1112
 * - Evening and Saturday sections ......... PSY1101 (fall), PSY1102 (winter): C00 Wed 19:00, D00 Saturday
 * - Section with two instructors .......... SEG2105 A00 (also reserved seats for Software Engineering)
 * - Bilingual sections .................... GNG1103 labs
 * - Second campus ......................... HSS1101 (Roger Guindon, Alta Vista campus, building RGN)
 * - English/French twins .................. ITI1121/ITI1521, CSI2110/CSI2510, MAT1341/MAT1741, …
 * - Rating cases (instructors.ts) ......... 5.0 from 1 review (CSI2110 A), 4.5 from many (CSI2110 B),
 *                                           low with many reviews (CSI2101 A, MAT2377 B), unrated (CSI2101 B)
 * Generated sections add closed, waitlisted, unknown and a few cancelled sections, null counts,
 * random program reservations and TBA instructors (empty instructorIds).
 */
import type { Course } from '@/engine/types';
import { CATALOG, type CatalogEntry, type Season } from './catalog';
import {
  DEMO_SEED,
  DEMO_TERMS,
  DEMO_TERM_IDS,
  SNAPSHOT_AT,
  SYNTHETIC_NOTICE,
  type DemoTermId,
} from './constants';
import { EDGE_BUILDERS } from './edgeCases';
import { buildRoster, ROSTER_SEED, ROSTER_SIZE, type Roster } from './instructors';
import { createRng, hashString } from './prng';
import {
  buildRegularCourse,
  type BuildContext,
  type CourseSpec,
  type EdgeShape,
  type RegularShape,
} from './sections';
import type { Manifest, TermDataset } from './types';

const SEASON_OF: Readonly<Record<DemoTermId, Season>> = { '2026-fall': 'fall', '2027-winter': 'winter' };

function isEdgeShape(shape: RegularShape | EdgeShape): shape is EdgeShape {
  return shape.startsWith('edge:');
}

/** Builds one course from its spec; shared with the stress generator. */
export function buildCourse(ctx: BuildContext): Course {
  const { shape } = ctx.spec;
  return isEdgeShape(shape) ? EDGE_BUILDERS[shape](ctx) : buildRegularCourse(ctx, shape);
}

function contextFor(termId: DemoTermId, spec: CourseSpec, roster: Roster): BuildContext {
  return {
    // Per-course stream: editing one catalog entry leaves every other course unchanged.
    rng: createRng(hashString(`${DEMO_SEED}:${termId}:${spec.code}`)),
    term: DEMO_TERMS[termId],
    spec,
    pool: roster.pools[spec.dept],
    maxAlternatives: 4,
  };
}

export function demoCatalog(termId: DemoTermId): readonly CatalogEntry[] {
  return CATALOG.filter((entry) => entry.seasons.includes(SEASON_OF[termId]));
}

export function generateDemoDataset(termId: DemoTermId): TermDataset {
  const roster = buildRoster(ROSTER_SEED, ROSTER_SIZE);
  const courses = demoCatalog(termId)
    .map((entry) => buildCourse(contextFor(termId, entry, roster)))
    .sort((a, b) => a.code.localeCompare(b.code));
  return {
    schemaVersion: 1,
    term: DEMO_TERMS[termId],
    generatedAt: SNAPSHOT_AT,
    synthetic: true,
    courses,
    // The whole roster ships with each term: it is small, and the instructor directory stays
    // the same whichever term is loaded.
    instructors: roster.instructors,
  };
}

export function termFilePath(termId: string): string {
  return `terms/${termId}.json`;
}

export function generateDemoManifest(): Manifest {
  return {
    schemaVersion: 1,
    generatedAt: SNAPSHOT_AT,
    synthetic: true,
    provenance: {
      source: 'synthetic',
      generator: 'scripts/generate-mock-data.ts (src/data/mocks)',
      seed: DEMO_SEED,
      notes: SYNTHETIC_NOTICE,
    },
    terms: DEMO_TERM_IDS.map((id) => ({ ...DEMO_TERMS[id], file: termFilePath(id) })),
  };
}

/** Files larger than this are written minified to keep the static payload small. */
export const PRETTY_PRINT_LIMIT_BYTES = 600 * 1024;

export function serializeJson(value: unknown): string {
  const pretty = `${JSON.stringify(value, null, 2)}\n`;
  return pretty.length > PRETTY_PRINT_LIMIT_BYTES ? `${JSON.stringify(value)}\n` : pretty;
}

export interface DemoFile {
  /** Relative to public/data/v1. */
  readonly path: string;
  readonly data: TermDataset | Manifest;
}

/** Every file under public/data/v1, in write order. Used by the script and the drift test. */
export function demoFiles(): DemoFile[] {
  return [
    { path: 'manifest.json', data: generateDemoManifest() },
    ...DEMO_TERM_IDS.map((id) => ({ path: termFilePath(id), data: generateDemoDataset(id) })),
  ];
}
