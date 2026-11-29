import type { Course, Instructor, IsoDate, IsoTimestamp, Term } from '@/engine/types';

/**
 * What the generators emit, typed with the engine's readonly model. It has the same JSON shape
 * that src/data/schemas validates; tests run every generated dataset through those schemas.
 */
export interface TermDataset {
  readonly schemaVersion: 1;
  readonly term: Term;
  readonly generatedAt: IsoTimestamp;
  readonly synthetic: boolean;
  readonly courses: readonly Course[];
  readonly instructors: readonly Instructor[];
}

export interface Manifest {
  readonly schemaVersion: 1;
  readonly generatedAt: IsoTimestamp;
  readonly synthetic: boolean;
  readonly provenance: {
    readonly source: string;
    readonly generator?: string;
    readonly seed?: number;
    readonly notes?: string;
  };
  readonly terms: readonly {
    readonly id: string;
    readonly name: string;
    readonly startDate: IsoDate;
    readonly endDate: IsoDate;
    readonly file: string;
  }[];
}
