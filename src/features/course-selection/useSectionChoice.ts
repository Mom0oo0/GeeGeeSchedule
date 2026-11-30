import type { SectionChoice } from '@/lib/settings/settings';
import { selectedCoursesOf, useWorkspaceStore } from '@/stores/workspaceStore';

/** A section is plainly included until the student prefers or removes it. */
export type ChoiceValue = 'included' | SectionChoice;

export function useSectionChoice(courseCode: string, sectionId: string): ChoiceValue {
  return useWorkspaceStore(
    (s) => selectedCoursesOf(s).find((c) => c.code === courseCode)?.sections[sectionId] ?? 'included',
  );
}
