/**
 * Adds public professor ratings (RateMyProfessors) to a collected term.
 *
 * A rating is attached only when exactly one rated profile can be the instructor. Anything less
 * certain is left without a rating: a missing rating is harmless, one on the wrong person is not.
 */
import { z } from 'zod';
import type { TermDatasetJson } from '../schemas/termDataset';

export const RATINGS_ENDPOINT = 'https://www.ratemyprofessors.com/graphql';
/** The University of Ottawa's number on RateMyProfessors. */
export const RATINGS_SCHOOL = 1452;
export const RATINGS_PAGE_SIZE = 1000;

const PROFILE_URL = 'https://www.ratemyprofessors.com/professor/';

export interface RatedProfile {
  readonly id: number;
  readonly firstName: string;
  readonly lastName: string;
  /** Mean of all reviews, 1 to 5. */
  readonly rating: number;
  readonly reviewCount: number;
}

const LIST_QUERY = `query Professors($query: TeacherSearchQuery!, $first: Int, $after: String) {
  search: newSearch {
    teachers(query: $query, first: $first, after: $after) {
      resultCount
      pageInfo { hasNextPage endCursor }
      edges { node { legacyId firstName lastName avgRating numRatings school { legacyId } } }
    }
  }
}`;

/** The request that lists one page of the school's professors, starting after `cursor`. */
export function ratingsRequestBody(cursor: string | null): string {
  return JSON.stringify({
    query: LIST_QUERY,
    variables: {
      query: { text: '', schoolID: btoa(`School-${RATINGS_SCHOOL}`), fallback: false },
      first: RATINGS_PAGE_SIZE,
      after: cursor,
    },
  });
}

const pageSchema = z.object({
  data: z.object({
    search: z.object({
      teachers: z.object({
        resultCount: z.int().min(0),
        pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
        edges: z.array(
          z.object({
            node: z.object({
              legacyId: z.int().positive(),
              firstName: z.string(),
              lastName: z.string(),
              avgRating: z.number(),
              numRatings: z.int().min(0),
              school: z.object({ legacyId: z.int() }).nullable(),
            }),
          }),
        ),
      }),
    }),
  }),
});

export type RatingsPage =
  | {
      readonly ok: true;
      /** Profiles on this page that have at least one review. */
      readonly profiles: readonly RatedProfile[];
      /** Entries on this page, rated or not. */
      readonly listed: number;
      /** Professors the source lists for the school in total. */
      readonly total: number;
      /** Where the next page starts, or null on the last page. */
      readonly next: string | null;
    }
  | { readonly ok: false; readonly error: string };

/** Reads one page of the professor list. Profiles without a review carry no rating and are dropped. */
export function parseRatingsPage(json: unknown): RatingsPage {
  const parsed = pageSchema.safeParse(json);
  if (!parsed.success) return { ok: false, error: 'The professor list is not in the expected format' };
  const { edges, pageInfo, resultCount } = parsed.data.data.search.teachers;
  const profiles: RatedProfile[] = [];
  for (const { node } of edges) {
    if (node.school?.legacyId !== RATINGS_SCHOOL) continue;
    if (node.numRatings < 1 || node.avgRating < 1 || node.avgRating > 5) continue;
    profiles.push({
      id: node.legacyId,
      firstName: node.firstName,
      lastName: node.lastName,
      rating: node.avgRating,
      reviewCount: node.numRatings,
    });
  }
  return {
    ok: true,
    profiles,
    listed: edges.length,
    total: resultCount,
    next: pageInfo.hasNextPage ? pageInfo.endCursor : null,
  };
}

function plain(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * A name reduced to what identifies the person: no accents, case or punctuation, hyphens read as
 * spaces, and initials dropped. "Éric J. Côté-Roy" and "Eric Cote Roy" give the same key.
 */
export function nameKey(name: string): string {
  return plain(name)
    .replace(/[^a-z]+/g, ' ')
    .split(' ')
    .filter((word) => word.length > 1)
    .join(' ');
}

/** The words of a name, with hyphenated names kept whole and initials dropped. */
function nameWords(name: string): string[] {
  return plain(name)
    .replace(/[^a-z\s-]+/g, '')
    .split(/\s+/)
    .map((word) => word.replace(/^-+|-+$/g, ''))
    .filter((word) => word.length > 1);
}

/**
 * True when the two names differ only by middle names: same first word, same last word, and the
 * shorter name's words appear in order in the longer one. Hyphenated names count as one word, so
 * "Marie Tremblay" is not "Marie-Josée Tremblay" and "Jean Roy" is not "Jean Côté-Roy".
 */
export function differOnlyByMiddleNames(a: string, b: string): boolean {
  const [short, long] = [nameWords(a), nameWords(b)].sort((x, y) => x.length - y.length) as [
    string[],
    string[],
  ];
  if (short.length < 2 || short.length === long.length) return false;
  if (short[0] !== long[0] || short[short.length - 1] !== long[long.length - 1]) return false;
  let at = 0;
  for (const word of long) if (word === short[at]) at++;
  return at === short.length;
}

export interface RatingsReport {
  /** Instructors given a rating. */
  readonly matched: number;
  /** Of those, the ones matched by ignoring middle names. */
  readonly matchedByMiddleNames: number;
  /** Instructors left out because more than one rated profile could be theirs. */
  readonly ambiguous: number;
  /** Instructors with no rated profile under their name. */
  readonly notFound: number;
}

export interface RatingMatch {
  readonly instructorId: string;
  readonly instructorName: string;
  readonly profile: RatedProfile;
  readonly byMiddleNames: boolean;
}

/**
 * Decides which instructor gets which profile.
 *
 * 1. The full name, compared by `nameKey`, matches exactly one rated profile: that is the match.
 *    Several rated profiles under the same name: none is used.
 * 2. Otherwise, exactly one rated profile differs from the instructor only by middle names, and no
 *    other instructor could claim that profile the same way: that is the match.
 *
 * Spelling that is merely close ("Li" and "Liu") never matches.
 */
export function matchRatings(
  instructors: readonly { readonly id: string; readonly name: string }[],
  profiles: readonly RatedProfile[],
): { matches: RatingMatch[]; report: RatingsReport } {
  const fullName = (p: RatedProfile) => `${p.firstName} ${p.lastName}`;
  const byKey = new Map<string, RatedProfile[]>();
  /** Profiles by first and last word, to find middle-name candidates without comparing everyone. */
  const byEnds = new Map<string, RatedProfile[]>();
  const ends = (name: string): string | null => {
    const words = nameWords(name);
    return words.length >= 2 ? `${words[0]} ${words[words.length - 1]}` : null;
  };
  const push = <K>(map: Map<K, RatedProfile[]>, key: K, profile: RatedProfile) => {
    const list = map.get(key);
    if (list) list.push(profile);
    else map.set(key, [profile]);
  };
  for (const profile of profiles) {
    const key = nameKey(fullName(profile));
    if (key === '') continue;
    push(byKey, key, profile);
    const end = ends(fullName(profile));
    if (end) push(byEnds, end, profile);
  }

  const matches: RatingMatch[] = [];
  const loose: { instructor: { id: string; name: string }; profile: RatedProfile }[] = [];
  let ambiguous = 0;
  let notFound = 0;

  for (const instructor of instructors) {
    const exact = byKey.get(nameKey(instructor.name)) ?? [];
    if (exact.length === 1) {
      matches.push({
        instructorId: instructor.id,
        instructorName: instructor.name,
        profile: exact[0]!,
        byMiddleNames: false,
      });
      continue;
    }
    if (exact.length > 1) {
      ambiguous++;
      continue;
    }
    const end = ends(instructor.name);
    const candidates = (end ? (byEnds.get(end) ?? []) : []).filter((profile) =>
      differOnlyByMiddleNames(instructor.name, fullName(profile)),
    );
    if (candidates.length === 1) loose.push({ instructor, profile: candidates[0]! });
    else if (candidates.length > 1) ambiguous++;
    else notFound++;
  }

  // A profile reached through middle names counts only when a single person reaches it. The same
  // person entered twice (the same name key) is still one person.
  const claims = new Map<number, Set<string>>();
  for (const { instructor, profile } of loose) {
    const keys = claims.get(profile.id) ?? new Set<string>();
    keys.add(nameKey(instructor.name));
    claims.set(profile.id, keys);
  }
  let matchedByMiddleNames = 0;
  for (const { instructor, profile } of loose) {
    if ((claims.get(profile.id)?.size ?? 0) > 1) {
      ambiguous++;
      continue;
    }
    matchedByMiddleNames++;
    matches.push({
      instructorId: instructor.id,
      instructorName: instructor.name,
      profile,
      byMiddleNames: true,
    });
  }

  return {
    matches,
    report: { matched: matches.length, matchedByMiddleNames, ambiguous, notFound },
  };
}

/** Returns the dataset with a rating on every instructor that `matchRatings` could place. */
export function applyRatings(
  dataset: TermDatasetJson,
  profiles: readonly RatedProfile[],
  collectedAt: string,
): { dataset: TermDatasetJson; matches: RatingMatch[]; report: RatingsReport } {
  const { matches, report } = matchRatings(dataset.instructors, profiles);
  const byInstructor = new Map(matches.map((match) => [match.instructorId, match.profile]));
  const instructors = dataset.instructors.map((instructor) => {
    const profile = byInstructor.get(instructor.id);
    if (!profile) return instructor;
    return {
      ...instructor,
      rating: {
        overall: profile.rating,
        reviewCount: profile.reviewCount,
        difficulty: null,
        sourceUrl: `${PROFILE_URL}${profile.id}`,
        updatedAt: collectedAt,
      },
    };
  });
  return { dataset: { ...dataset, instructors }, matches, report };
}
