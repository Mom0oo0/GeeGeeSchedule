import type { z } from 'zod';
import { manifestSchema, type ManifestJson } from './manifest';
import { termDatasetSchema, type TermDatasetJson } from './termDataset';

export type ParseResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: string };

/** How many issues to spell out; the rest are summarised so errors stay readable in the UI. */
const MAX_REPORTED_ISSUES = 3;

function formatPath(path: readonly PropertyKey[]): string {
  let out = '';
  for (const key of path) {
    out += typeof key === 'number' ? `[${key}]` : `${out === '' ? '' : '.'}${String(key)}`;
  }
  return out === '' ? '(root)' : out;
}

export function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  const shown = issues.slice(0, MAX_REPORTED_ISSUES).map((i) => `${formatPath(i.path)}: ${i.message}`);
  const rest = issues.length - shown.length;
  return rest > 0 ? `${shown.join('; ')} (and ${rest} more)` : shown.join('; ');
}

function safeParseWith<T>(schema: z.ZodType<T>, json: unknown): ParseResult<T> {
  try {
    const result = schema.safeParse(json);
    return result.success
      ? { ok: true, data: result.data }
      : { ok: false, error: formatIssues(result.error.issues) };
  } catch (err) {
    // safeParse only throws on exotic inputs (e.g. throwing getters); callers still get a result.
    return { ok: false, error: `Validation failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

export function parseManifest(json: unknown): ParseResult<ManifestJson> {
  return safeParseWith(manifestSchema, json);
}

export function parseTermDataset(json: unknown): ParseResult<TermDatasetJson> {
  return safeParseWith(termDatasetSchema, json);
}
