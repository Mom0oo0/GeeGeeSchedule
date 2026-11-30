import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateDemoDataset, generateDemoManifest } from '@/data/mocks';
import { DataLoadError, StaticJsonCourseProvider } from '@/data/providers';

function mockFetch(routes: Record<string, { status?: number; body: string }>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const route = routes[url];
      if (!route) return Promise.resolve(new Response('missing', { status: 404 }));
      return Promise.resolve(new Response(route.body, { status: route.status ?? 200 }));
    }),
  );
}

const manifest = generateDemoManifest();
const fall = generateDemoDataset('2026-fall');

afterEach(() => vi.unstubAllGlobals());

describe('StaticJsonCourseProvider', () => {
  it('loads and validates the manifest and a term', async () => {
    mockFetch({
      '/data/manifest.json': { body: JSON.stringify(manifest) },
      '/data/terms/2026-fall.json': { body: JSON.stringify(fall) },
    });
    const provider = new StaticJsonCourseProvider('/data');
    expect((await provider.getManifest()).terms.map((t) => t.id)).toContain('2026-fall');
    const term = await provider.getTermDataset('2026-fall');
    expect(term.courses.length).toBeGreaterThan(40);
  });

  it('rejects malformed JSON, invalid shapes and unknown terms with typed errors', async () => {
    mockFetch({ '/a/manifest.json': { body: '{not json' } });
    await expect(new StaticJsonCourseProvider('/a').getManifest()).rejects.toMatchObject({ kind: 'invalid' });

    mockFetch({ '/b/manifest.json': { body: JSON.stringify({ ...manifest, schemaVersion: 7 }) } });
    await expect(new StaticJsonCourseProvider('/b').getManifest()).rejects.toBeInstanceOf(DataLoadError);

    mockFetch({ '/c/manifest.json': { body: JSON.stringify(manifest) } });
    await expect(new StaticJsonCourseProvider('/c').getTermDataset('1999-fall')).rejects.toMatchObject({
      kind: 'not-found',
    });
  });

  it('reports server errors as network errors and retries the manifest afterwards', async () => {
    mockFetch({ '/d/manifest.json': { status: 503, body: 'down' } });
    const provider = new StaticJsonCourseProvider('/d');
    await expect(provider.getManifest()).rejects.toMatchObject({ kind: 'network' });
    mockFetch({ '/d/manifest.json': { body: JSON.stringify(manifest) } });
    await expect(provider.getManifest()).resolves.toBeDefined();
  });

  it('rejects a term file that contains a different term', async () => {
    mockFetch({
      '/e/manifest.json': { body: JSON.stringify(manifest) },
      '/e/terms/2026-fall.json': { body: JSON.stringify(generateDemoDataset('2027-winter')) },
    });
    await expect(new StaticJsonCourseProvider('/e').getTermDataset('2026-fall')).rejects.toMatchObject({
      kind: 'invalid',
    });
  });
});
