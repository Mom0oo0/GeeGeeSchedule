import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createRng,
  demoFiles,
  DEMO_TERM_IDS,
  DEMO_TERMS,
  generateDemoDataset,
  generateStressDataset,
  mulberry32,
  SAMPLE_PLANS,
  serializeJson,
} from '@/data/mocks';
import { parseTermDataset } from '@/data/schemas';
import { findSchedule } from './feasibility';

const PUBLIC_DATA = join(process.cwd(), 'public', 'data', 'v1');

describe('prng', () => {
  it('is deterministic per seed and differs across seeds', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const c = mulberry32(8);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(seqA);
    expect(seqA.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  it('int stays within inclusive bounds', () => {
    const rng = createRng(1);
    const values = Array.from({ length: 500 }, () => rng.int(3, 5));
    expect(new Set(values)).toEqual(new Set([3, 4, 5]));
  });
});

describe('demo generator', () => {
  it('is deterministic', () => {
    for (const id of DEMO_TERM_IDS) expect(generateDemoDataset(id)).toEqual(generateDemoDataset(id));
  });

  it('matches the committed files in public/data/v1 (run npm run data:generate after changes)', () => {
    for (const file of demoFiles()) {
      const committed = readFileSync(join(PUBLIC_DATA, file.path), 'utf8').replace(/\r\n/g, '\n');
      expect(committed, file.path).toBe(serializeJson(file.data));
    }
  });

  it.each(DEMO_TERM_IDS)('produces a realistically sized %s term', (id) => {
    const d = generateDemoDataset(id);
    expect(d.synthetic).toBe(true);
    expect(d.term).toEqual(DEMO_TERMS[id]);
    expect(d.courses.length).toBeGreaterThanOrEqual(45);
    expect(d.courses.length).toBeLessThanOrEqual(60);
    expect(d.instructors.length).toBeGreaterThanOrEqual(120);
    expect(d.instructors.length).toBeLessThanOrEqual(180);
  });

  it('uses uOttawa-style section IDs and codes', () => {
    for (const id of DEMO_TERM_IDS) {
      for (const course of generateDemoDataset(id).courses) {
        for (const group of course.sectionGroups) {
          for (const component of group.components) {
            for (const section of component.sections) {
              expect(section.id).toBe(`${course.code}-${section.code}`);
              expect(section.code.startsWith(group.id)).toBe(true);
              if (component.kind === 'LEC' || component.kind === 'SEM')
                expect(section.code).toBe(`${group.id}00`);
            }
          }
        }
      }
    }
  });
});

describe('sample plans', () => {
  it.each(SAMPLE_PLANS.map((p) => [p.id, p] as const))(
    '%s references real courses and has a schedule',
    (_, plan) => {
      const dataset = generateDemoDataset(plan.termId);
      const courses = plan.courseCodes.map((code) => dataset.courses.find((c) => c.code === code));
      expect(
        courses.every((c) => c !== undefined),
        `missing course in ${plan.id}`,
      ).toBe(true);
      expect(plan.disclaimer).toMatch(/not an official/i);
      expect(
        findSchedule(
          courses.filter((c) => c !== undefined),
          dataset.term,
        ),
      ).not.toBeNull();
    },
  );
});

describe('stress generator', () => {
  it('is deterministic for a seed', () => {
    expect(generateStressDataset({ seed: 3, courses: 40 })).toEqual(
      generateStressDataset({ seed: 3, courses: 40 }),
    );
    expect(generateStressDataset({ seed: 3, courses: 40 })).not.toEqual(
      generateStressDataset({ seed: 4, courses: 40 }),
    );
  });

  it('scales to 300 courses that validate', () => {
    const d = generateStressDataset({ seed: 99, courses: 300, maxGroups: 4, maxSectionsPerComponent: 6 });
    expect(d.courses).toHaveLength(300);
    const result = parseTermDataset(JSON.parse(JSON.stringify(d)));
    if (!result.ok) throw new Error(result.error);
    const sections = d.courses.flatMap((c) =>
      c.sectionGroups.flatMap((g) => g.components.flatMap((k) => k.sections)),
    );
    expect(sections.length).toBeGreaterThan(600);
  });
});
