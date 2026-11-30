/**
 * Forgiving course search: tolerates spacing and case in codes ("csi 2110", "CSI2110", "csi-2110"),
 * accents in titles ("donnees" finds "données"), partial words, and number-only queries ("2110").
 * The index is built once per term; each query is a linear scan over a few thousand entries,
 * which measures well under a millisecond and needs no extra dependency.
 */
import type { Course } from '@/engine/types';

export interface SearchEntry {
  readonly course: Course;
  readonly code: string;
  readonly subject: string;
  readonly number: string;
  readonly titleFolded: string;
  readonly titleWords: readonly string[];
}

export interface CourseIndex {
  readonly entries: readonly SearchEntry[];
}

/** Lowercase and strip diacritics so "Données" and "donnees" compare equal. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** "csi 2110" → "CSI2110". Removes spaces, dashes and dots; uppercases. */
export function normalizeCourseCode(text: string): string {
  return text.replace(/[\s\-._]/g, '').toUpperCase();
}

/** "CSI2110" → "CSI 2110" for display. Leaves unexpected formats unchanged. */
export function formatCourseCode(code: string): string {
  const match = /^([A-Z]{3})(\d{4,5}[A-Z]?)$/.exec(code);
  return match ? `${match[1]} ${match[2]}` : code;
}

export function buildCourseIndex(courses: readonly Course[]): CourseIndex {
  return {
    entries: courses.map((course) => {
      const titleFolded = fold(course.title);
      return {
        course,
        code: course.code,
        subject: course.code.slice(0, 3),
        number: course.code.slice(3),
        titleFolded,
        titleWords: titleFolded.split(/[^\p{L}\p{N}]+/u).filter(Boolean),
      };
    }),
  };
}

const MAX_QUERY_LENGTH = 100;

function scoreEntry(entry: SearchEntry, codeQuery: string, words: readonly string[], raw: string): number {
  if (codeQuery.length > 0) {
    if (entry.code === codeQuery) return 1000;
    if (entry.code.startsWith(codeQuery)) return 900 - (entry.code.length - codeQuery.length);
    if (/^\d+$/.test(codeQuery) && entry.number.startsWith(codeQuery)) return 700;
  }
  if (words.length === 0) return 0;
  const allWordsMatch = words.every((w) => entry.titleWords.some((tw) => tw.startsWith(w)));
  if (allWordsMatch) {
    // Earlier matches rank higher: "data" should surface "Data Structures" before "Big Data".
    const firstIndex = entry.titleWords.findIndex((tw) => tw.startsWith(words[0]!));
    return 500 - firstIndex;
  }
  if (raw.length >= 3 && entry.titleFolded.includes(raw)) return 200;
  return 0;
}

export function searchCourses(index: CourseIndex, query: string, limit = 20): Course[] {
  const raw = fold(query.slice(0, MAX_QUERY_LENGTH)).trim();
  if (raw.length === 0) return [];
  const codeQuery = normalizeCourseCode(raw);
  const looksLikeCode = /^[A-Z]{0,3}\d{0,4}[A-Z]?$/.test(codeQuery);
  const words = raw.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

  const scored: { course: Course; score: number }[] = [];
  for (const entry of index.entries) {
    const score = scoreEntry(entry, looksLikeCode ? codeQuery : '', words, raw);
    if (score > 0) scored.push({ course: entry.course, score });
  }
  scored.sort((a, b) => b.score - a.score || a.course.code.localeCompare(b.course.code));
  return scored.slice(0, limit).map((s) => s.course);
}
