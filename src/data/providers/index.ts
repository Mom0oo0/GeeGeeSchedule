import { StaticJsonCourseProvider } from './staticJsonProvider';
import type { CourseDataProvider } from './types';

export * from './types';
export { StaticJsonCourseProvider, InMemoryCourseProvider } from './staticJsonProvider';

/** The provider the app uses. Swap this line to point at a different data source. */
export const courseDataProvider: CourseDataProvider = new StaticJsonCourseProvider(
  `${import.meta.env.BASE_URL}data/v1/`,
);
