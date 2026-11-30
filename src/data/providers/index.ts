import { StaticJsonCourseProvider } from './staticJsonProvider';
import type { CourseDataProvider } from './types';

export * from './types';
export { StaticJsonCourseProvider, InMemoryCourseProvider } from './staticJsonProvider';

/** The bundled demo dataset. */
const DEFAULT_DATA_PATH = 'data/v1/';

/**
 * Where the dataset lives, relative to the site root. `VITE_DATA_PATH` selects another one at
 * build time, for example the snapshot written by `npm run data:collect` (`data/uottawa/`).
 */
function dataPath(): string {
  const configured = import.meta.env.VITE_DATA_PATH;
  return configured && /^[a-z0-9][a-z0-9/_-]*\/$/.test(configured) ? configured : DEFAULT_DATA_PATH;
}

/** The provider the app uses. Swap this line to point at a different data source. */
export const courseDataProvider: CourseDataProvider = new StaticJsonCourseProvider(
  `${import.meta.env.BASE_URL}${dataPath()}`,
);
