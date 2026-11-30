import { create } from 'zustand';
import { buildCourseIndex, type CourseIndex } from '@/data/catalog/search';
import {
  courseDataProvider,
  DataLoadError,
  type CourseDataProvider,
  type DatasetManifest,
  type TermDataset,
} from '@/data/providers';
import type { Course, Instructor } from '@/engine';

export interface LoadedTerm {
  readonly dataset: TermDataset;
  readonly index: CourseIndex;
  readonly coursesByCode: ReadonlyMap<string, Course>;
  readonly instructorsById: Readonly<Record<string, Instructor>>;
}

export type LoadState<T> =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'error'; readonly message: string };

interface CatalogState {
  readonly manifest: LoadState<DatasetManifest>;
  readonly terms: Readonly<Record<string, LoadState<LoadedTerm>>>;
  loadManifest: () => Promise<void>;
  loadTerm: (termId: string) => Promise<void>;
}

function describeError(error: unknown): string {
  if (error instanceof DataLoadError) return error.message;
  return 'Something went wrong while loading course data.';
}

export function indexTerm(dataset: TermDataset): LoadedTerm {
  return {
    dataset,
    index: buildCourseIndex(dataset.courses),
    coursesByCode: new Map(dataset.courses.map((c) => [c.code, c])),
    instructorsById: Object.fromEntries(dataset.instructors.map((i) => [i.id, i])),
  };
}

/** Course data is read-only, versioned and cached per term for the session. */
export function createCatalogStore(provider: CourseDataProvider) {
  return create<CatalogState>()((set, get) => ({
    manifest: { status: 'idle' },
    terms: {},

    loadManifest: async () => {
      if (get().manifest.status === 'loading' || get().manifest.status === 'ready') return;
      set({ manifest: { status: 'loading' } });
      try {
        set({ manifest: { status: 'ready', data: await provider.getManifest() } });
      } catch (error) {
        set({ manifest: { status: 'error', message: describeError(error) } });
      }
    },

    loadTerm: async (termId) => {
      const current = get().terms[termId];
      if (current?.status === 'loading' || current?.status === 'ready') return;
      set({ terms: { ...get().terms, [termId]: { status: 'loading' } } });
      try {
        const loaded = indexTerm(await provider.getTermDataset(termId));
        set({ terms: { ...get().terms, [termId]: { status: 'ready', data: loaded } } });
      } catch (error) {
        set({ terms: { ...get().terms, [termId]: { status: 'error', message: describeError(error) } } });
      }
    },
  }));
}

export const useCatalogStore = createCatalogStore(courseDataProvider);
