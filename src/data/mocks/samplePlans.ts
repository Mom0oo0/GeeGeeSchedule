import type { DemoTermId } from './constants';

/**
 * One-click demo selections for the UI. These are sample course baskets chosen to show the
 * optimizer working on the synthetic data. They are NOT official program sequences and must
 * not be presented as degree requirements.
 */
export interface SamplePlan {
  readonly id: string;
  readonly label: string;
  readonly termId: DemoTermId;
  readonly courseCodes: readonly string[];
  readonly disclaimer: string;
}

const DISCLAIMER =
  'Sample course selection for trying the app with synthetic data. Not an official program sequence: ' +
  'check your program requirements with the University.';

export const SAMPLE_PLANS: readonly SamplePlan[] = [
  {
    id: 'cs-year2-fall',
    label: 'Second-year Computer Science',
    termId: '2026-fall',
    courseCodes: ['CSI2110', 'CSI2101', 'CEG2136', 'MAT2377', 'PHI1101'],
    disclaimer: DISCLAIMER,
  },
  {
    id: 'seg-year2-fall',
    label: 'Second-year Software Engineering',
    termId: '2026-fall',
    courseCodes: ['SEG2105', 'CSI2110', 'CSI2101', 'MAT2377', 'CEG2136'],
    disclaimer: DISCLAIMER,
  },
  {
    id: 'cs-year2-fall-fr',
    label: 'Second-year Computer Science (French)',
    termId: '2026-fall',
    courseCodes: ['CSI2510', 'CSI2501', 'MAT1741', 'ITI1521', 'PHI1501'],
    disclaimer: DISCLAIMER,
  },
  {
    id: 'eng-year1-winter',
    label: 'First-year Engineering',
    termId: '2027-winter',
    courseCodes: ['ITI1121', 'MAT1322', 'MAT1341', 'PHY1122', 'GNG1103'],
    disclaimer: DISCLAIMER,
  },
];
