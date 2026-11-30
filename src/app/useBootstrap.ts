import { useEffect } from 'react';
import { useCatalogStore } from '@/stores/catalogStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';

/** Loads the dataset manifest, picks a term, and loads that term's courses. */
export function useBootstrap(): void {
  const manifest = useCatalogStore((s) => s.manifest);
  const loadManifest = useCatalogStore((s) => s.loadManifest);
  const loadTerm = useCatalogStore((s) => s.loadTerm);
  const termId = useWorkspaceStore((s) => s.termId);
  const setTerm = useWorkspaceStore((s) => s.setTerm);

  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  // Fall back to the first term when nothing is saved or the saved term is no longer offered.
  const terms = manifest.status === 'ready' ? manifest.data.terms : null;
  const validTermId = terms?.some((t) => t.id === termId) ? termId : (terms?.[0]?.id ?? null);
  useEffect(() => {
    if (validTermId !== null && validTermId !== termId) setTerm(validTermId);
  }, [validTermId, termId, setTerm]);

  useEffect(() => {
    if (validTermId) void loadTerm(validTermId);
  }, [validTermId, loadTerm]);
}
