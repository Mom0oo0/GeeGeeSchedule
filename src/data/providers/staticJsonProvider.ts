import { parseManifest, parseTermDataset } from '@/data/schemas';
import { DataLoadError, type CourseDataProvider, type DatasetManifest, type TermDataset } from './types';

/** Refuse absurdly large payloads before parsing; the real dataset is a few hundred kilobytes. */
const MAX_PAYLOAD_BYTES = 20 * 1024 * 1024;

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    // "no-cache" revalidates with the CDN (ETag) so a newly published dataset is picked up promptly
    // while unchanged files still come from the HTTP cache.
    response = await fetch(url, { cache: 'no-cache', ...(signal ? { signal } : {}) });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new DataLoadError('network', `Could not reach ${url}`);
  }
  if (response.status === 404) throw new DataLoadError('not-found', `${url} was not found`);
  if (!response.ok) throw new DataLoadError('network', `${url} responded with ${response.status}`);

  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > MAX_PAYLOAD_BYTES) throw new DataLoadError('invalid', `${url} is too large`);
  const text = await response.text();
  if (text.length > MAX_PAYLOAD_BYTES) throw new DataLoadError('invalid', `${url} is too large`);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new DataLoadError('invalid', `${url} is not valid JSON`);
  }
}

/**
 * Loads versioned JSON datasets from static hosting (public/data/v1 in development, the CDN in
 * production) and validates every file with Zod before it reaches the app.
 */
export class StaticJsonCourseProvider implements CourseDataProvider {
  private manifest: Promise<DatasetManifest> | null = null;
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  }

  getManifest(signal?: AbortSignal): Promise<DatasetManifest> {
    this.manifest ??= fetchJson(`${this.baseUrl}manifest.json`, signal).then((json) => {
      const parsed = parseManifest(json);
      if (!parsed.ok) throw new DataLoadError('invalid', `Dataset manifest is invalid: ${parsed.error}`);
      return parsed.data;
    });
    // A failed manifest load must not be cached forever.
    this.manifest.catch(() => (this.manifest = null));
    return this.manifest;
  }

  async getTermDataset(termId: string, signal?: AbortSignal): Promise<TermDataset> {
    const manifest = await this.getManifest(signal);
    const entry = manifest.terms.find((t) => t.id === termId);
    if (!entry) throw new DataLoadError('not-found', `Term ${termId} is not in the dataset`);
    const parsed = parseTermDataset(await fetchJson(`${this.baseUrl}${entry.file}`, signal));
    if (!parsed.ok)
      throw new DataLoadError('invalid', `Course data for ${entry.name} is invalid: ${parsed.error}`);
    if (parsed.data.term.id !== termId) {
      throw new DataLoadError('invalid', `Course data file for ${termId} contains ${parsed.data.term.id}`);
    }
    return parsed.data;
  }
}

/** Serves datasets from memory; used by tests and available for embedding fixtures. */
export class InMemoryCourseProvider implements CourseDataProvider {
  private readonly manifest: DatasetManifest;
  private readonly datasets: ReadonlyMap<string, TermDataset>;

  constructor(manifest: DatasetManifest, datasets: readonly TermDataset[]) {
    this.manifest = manifest;
    this.datasets = new Map(datasets.map((d) => [d.term.id, d]));
  }

  getManifest(): Promise<DatasetManifest> {
    return Promise.resolve(this.manifest);
  }

  getTermDataset(termId: string): Promise<TermDataset> {
    const dataset = this.datasets.get(termId);
    return dataset
      ? Promise.resolve(dataset)
      : Promise.reject(new DataLoadError('not-found', `Term ${termId} is not in the dataset`));
  }
}
