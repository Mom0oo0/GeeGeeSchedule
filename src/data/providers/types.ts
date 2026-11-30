import type { Course, Instructor, IsoTimestamp, Term } from '@/engine/types';

/**
 * Provider contracts. The UI and stores depend only on these interfaces and on engine types, so a
 * real data pipeline can replace the synthetic dataset by writing files that pass the same schemas.
 */
export interface DatasetProvenance {
  readonly source: string;
  readonly generator?: string;
  readonly seed?: number;
  readonly notes?: string;
}

export interface TermSummary extends Term {
  readonly file: string;
}

export interface DatasetManifest {
  readonly generatedAt: IsoTimestamp;
  /** True for generated demo data. The UI labels synthetic data everywhere it appears. */
  readonly synthetic: boolean;
  readonly provenance: DatasetProvenance;
  readonly terms: readonly TermSummary[];
}

export interface TermDataset {
  readonly term: Term;
  readonly generatedAt: IsoTimestamp;
  readonly synthetic: boolean;
  readonly courses: readonly Course[];
  readonly instructors: readonly Instructor[];
}

export interface CourseDataProvider {
  getManifest: (signal?: AbortSignal) => Promise<DatasetManifest>;
  getTermDataset: (termId: string, signal?: AbortSignal) => Promise<TermDataset>;
}

export type DataLoadErrorKind = 'network' | 'invalid' | 'not-found';

export class DataLoadError extends Error {
  readonly kind: DataLoadErrorKind;

  constructor(kind: DataLoadErrorKind, message: string) {
    super(message);
    this.name = 'DataLoadError';
    this.kind = kind;
  }
}
