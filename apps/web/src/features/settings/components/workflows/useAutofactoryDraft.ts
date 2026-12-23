import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api/core/client';
import type { EveWorkflowSnapshot } from '@/lib/api/endpoints/eveWorkflowDraft';
import type { useEveWorkflowDraft } from '@/services/eveWorkflowDraft.service';
import { useAutofactoryGraph, workflowDraftKey } from './useAutofactoryGraph';

function recoveryCopy(key: string): EveWorkflowSnapshot | null {
  try {
    const copy = JSON.parse(sessionStorage.getItem(key) ?? 'null') as EveWorkflowSnapshot | null;
    if (typeof copy?.revision === 'string' && workflowDraftKey(copy.draft)) return copy;
  } catch {
    return null;
  }
  return null;
}

export function useAutofactoryDraft(
  key: string,
  saved: EveWorkflowSnapshot,
  save: ReturnType<typeof useEveWorkflowDraft>['save'],
) {
  const [initial] = useState(() => recoveryCopy(key) ?? saved);
  const [base, setBase] = useState(saved);
  const [revision, setRevision] = useState(initial.revision);
  const [discarding, setDiscarding] = useState(false);
  const graph = useAutofactoryGraph(initial.draft);
  const { draft, replace } = graph;
  const dirty = workflowDraftKey(draft) !== workflowDraftKey(base.draft);
  const unsaved = dirty || save.isPending;
  const conflict =
    dirty &&
    (revision !== saved.revision || (save.error instanceof ApiError && save.error.status === 409));

  useEffect(() => {
    if (unsaved || revision === saved.revision) return;
    replace(saved.draft);
    setBase(saved);
    setRevision(saved.revision);
  }, [unsaved, revision, saved, replace]);

  useEffect(() => {
    try {
      if (unsaved) sessionStorage.setItem(key, JSON.stringify({ draft, revision }));
      else sessionStorage.removeItem(key);
    } catch {
      // Storage can be disabled by browser settings.
    }
  }, [key, draft, revision, unsaved]);

  const { mutateAsync, isPending, isError, reset } = save;
  useEffect(() => {
    if (!dirty || conflict || isPending || isError) return;
    const timer = setTimeout(() => {
      void mutateAsync({ draft, revision }).then(
        (next) => {
          try {
            const copy = recoveryCopy(key);
            if (copy?.revision === revision) {
              if (workflowDraftKey(copy.draft) === workflowDraftKey(next.draft))
                sessionStorage.removeItem(key);
              else
                sessionStorage.setItem(
                  key,
                  JSON.stringify({ draft: copy.draft, revision: next.revision }),
                );
            }
          } catch {
            // Storage can be disabled by browser settings.
          }
          setBase(next);
          setRevision(next.revision);
        },
        () => {},
      );
    }, 750);
    return () => clearTimeout(timer);
  }, [dirty, conflict, isPending, isError, draft, revision, mutateAsync, key]);

  function retry() {
    reset();
  }

  async function discard(load: () => Promise<EveWorkflowSnapshot | undefined>) {
    setDiscarding(true);
    try {
      const latest = await load();
      if (!latest) return;
      replace(latest.draft);
      setBase(latest);
      setRevision(latest.revision);
      reset();
    } finally {
      setDiscarding(false);
    }
  }
  return { graph, dirty, unsaved, conflict, retry, discard, discarding };
}
