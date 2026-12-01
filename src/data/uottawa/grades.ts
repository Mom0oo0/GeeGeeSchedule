/**
 * Links each course to its page of past grade distributions on uo.grades.zone, a site run by
 * students. Only the link is kept: the grades themselves stay on that site.
 */
import { z } from 'zod';
import type { TermDatasetJson } from '../schemas/termDataset';

/** Lists the code of every course the site has a page for. */
export const GRADES_COURSE_LIST = 'https://uo.grades.zone/api/courses';

const COURSE_PAGE = 'https://uo.grades.zone/course/';

const courseListSchema = z.array(z.string().max(16)).max(100_000);

/** The course codes the site has a page for, in lower case, or null when the list is not usable. */
export function parseGradeCourseList(json: unknown): Set<string> | null {
  const parsed = courseListSchema.safeParse(json);
  if (!parsed.success) return null;
  return new Set(parsed.data.map((code) => code.trim().toLowerCase()).filter((code) => code !== ''));
}

/** Returns the dataset with a grades link on every course the site has a page for. */
export function applyGradeLinks(
  dataset: TermDatasetJson,
  knownCodes: ReadonlySet<string>,
): { dataset: TermDatasetJson; linked: number } {
  let linked = 0;
  const courses = dataset.courses.map((course) => {
    const code = course.code.toLowerCase();
    if (!knownCodes.has(code)) return course;
    linked++;
    return { ...course, gradesUrl: `${COURSE_PAGE}${code}` };
  });
  return { dataset: { ...dataset, courses }, linked };
}
