import { describe, expect, it } from 'vitest';
import {
  buildCourseIndex,
  fold,
  formatCourseCode,
  normalizeCourseCode,
  searchCourses,
} from '@/data/catalog/search';
import { course } from '../../support/builders';

const titled = (code: string, title: string) => ({ ...course(code, []), title });
const index = buildCourseIndex([
  titled('CSI2110', 'Data Structures and Algorithms'),
  titled('CSI2510', 'Structures de données et algorithmes'),
  titled('CSI2101', 'Discrete Structures'),
  titled('ECO3150', 'Big Data for Economists'),
  titled('MAT2377', 'Probability and Statistics for Engineers'),
]);
const codes = (q: string) => searchCourses(index, q).map((c) => c.code);

describe('course search', () => {
  it('normalizes common code spellings', () => {
    expect(normalizeCourseCode('csi 2110')).toBe('CSI2110');
    expect(normalizeCourseCode('CSI-2110')).toBe('CSI2110');
    expect(formatCourseCode('CSI2110')).toBe('CSI 2110');
    expect(formatCourseCode('weird')).toBe('weird');
  });

  it('finds exact codes regardless of spacing or case', () => {
    for (const q of ['CSI2110', 'csi 2110', 'Csi-2110']) expect(codes(q)[0]).toBe('CSI2110');
  });

  it('matches code prefixes and number-only queries', () => {
    expect(codes('CSI 21')).toEqual(['CSI2101', 'CSI2110']);
    expect(codes('2377')).toEqual(['MAT2377']);
  });

  it('matches title word prefixes, earlier words first', () => {
    expect(codes('data')).toEqual(['CSI2110', 'ECO3150']);
    expect(codes('prob stat')).toEqual(['MAT2377']);
  });

  it('ignores accents in titles', () => {
    expect(fold('Données')).toBe('donnees');
    expect(codes('donnees')).toEqual(['CSI2510']);
  });

  it('returns nothing for blank or unmatched queries and caps long input', () => {
    expect(codes('   ')).toEqual([]);
    expect(codes('zzzz')).toEqual([]);
    expect(() => searchCourses(index, 'a'.repeat(100_000))).not.toThrow();
  });
});
