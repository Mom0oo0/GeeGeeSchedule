import { describe, expect, it } from 'vitest';
import { createFilterContext, enumerateCourseOptions } from '@/engine/constraints/options';
import type { HardConstraints } from '@/engine/types';
import { course, OPEN_CONSTRAINTS, section, TERM, timed } from '../../support/builders';

const enumerate = (c: ReturnType<typeof course>, constraints: Partial<HardConstraints> = {}) =>
  enumerateCourseOptions(c, createFilterContext({ ...OPEN_CONSTRAINTS, ...constraints }, TERM));

const lecA = section({ id: 'C-A00', meetings: [timed(0, '10:00', '11:20'), timed(2, '10:00', '11:20')] });
const labA1 = section({ id: 'C-A01', kind: 'LAB', meetings: [timed(1, '08:30', '11:20')] });
const labA2 = section({ id: 'C-A02', kind: 'LAB', meetings: [timed(3, '08:30', '11:20')] });
const lecB = section({ id: 'C-B00', meetings: [timed(1, '13:00', '14:20')] });
const labB1 = section({ id: 'C-B01', kind: 'LAB', meetings: [timed(4, '13:00', '15:50')] });

const linked = course('C', [
  { id: 'A', components: [{ sections: [lecA] }, { kind: 'LAB', sections: [labA1, labA2] }] },
  { id: 'B', components: [{ sections: [lecB] }, { kind: 'LAB', sections: [labB1] }] },
]);

describe('enumerateCourseOptions', () => {
  it('never pairs components across section groups', () => {
    const { options } = enumerate(linked);
    expect(options.map((o) => o.sections.map((s) => s.id))).toEqual([
      ['C-A00', 'C-A01'],
      ['C-A00', 'C-A02'],
      ['C-B00', 'C-B01'],
    ]);
  });

  it('drops options whose own sections overlap', () => {
    const clash = section({ id: 'C-A03', kind: 'LAB', meetings: [timed(0, '11:00', '12:00')] });
    const c = course('C', [
      { id: 'A', components: [{ sections: [lecA] }, { kind: 'LAB', sections: [clash] }] },
    ]);
    const result = enumerate(c);
    expect(result.options).toHaveLength(0);
    expect(result.diagnostics.internalConflictOptions).toBe(1);
  });

  it('records why sections were rejected and which components were emptied', () => {
    const result = enumerate(linked, { requiredDaysOff: [1] });
    expect(result.diagnostics.rejectedSections).toEqual({ dayOff: 2 });
    expect(result.diagnostics.emptiedComponents).toEqual(['B LEC']);
    expect(result.options.map((o) => o.sections.map((s) => s.id))).toEqual([['C-A00', 'C-A02']]);
  });

  it('keeps only options containing every locked section', () => {
    const result = enumerate(linked, { lockedSectionIds: ['C-A02'] });
    expect(result.options.map((o) => o.sections.map((s) => s.id))).toEqual([['C-A00', 'C-A02']]);
    expect(result.diagnostics.lockMismatchOptions).toBe(2);
    expect(result.lockConflicts).toEqual([]);
  });

  it('reports locks that cannot coexist', () => {
    const same = enumerate(linked, { lockedSectionIds: ['C-A01', 'C-A02'] });
    expect(same.options).toHaveLength(0);
    expect(same.lockConflicts.map((c) => c.reason)).toEqual(['sameComponent', 'sameComponent']);

    const groups = enumerate(linked, { lockedSectionIds: ['C-A01', 'C-B01'] });
    expect(groups.options).toHaveLength(0);
    expect(groups.lockConflicts.every((c) => c.reason === 'differentGroups')).toBe(true);

    const excluded = enumerate(linked, { lockedSectionIds: ['C-A01'], excludedSectionIds: ['C-A01'] });
    expect(excluded.options).toHaveLength(0);
    expect(excluded.lockConflicts).toEqual([{ sectionId: 'C-A01', courseCode: 'C', reason: 'excluded' }]);
  });

  it('ignores locks on sections of other courses', () => {
    expect(enumerate(linked, { lockedSectionIds: ['OTHER-A00'] }).options).toHaveLength(3);
  });
});
