import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, PanelBottom, Pencil, Play, Redo2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { ReactFlowProvider } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { EveWorkflow, EveWorkflowSnapshot } from '@/lib/api/endpoints/eveWorkflowDraft';
import { useEveAgents } from '@/services/eveAgents.service';
import {
  useEveWorkflowRun,
  type useEveWorkflowDraft,
  type useEveWorkflows,
} from '@/services/eveWorkflowDraft.service';
import AutofactoryWorkflowDialog from './AutofactoryWorkflowDialog';
import AutofactoryRunPanel from './AutofactoryRunPanel';
import AutofactoryWorkflowCanvas from './AutofactoryWorkflowCanvas';
import { useAutofactoryDraft } from './useAutofactoryDraft';

export default function AutofactoryEditorSession({
  teamId,
  workflow,
  saved,
  recoveryKey,
  reload,
  save,
  rename,
  backHref,
}: {
  teamId: number;
  workflow: EveWorkflow;
  saved: EveWorkflowSnapshot;
  recoveryKey: string;
  reload: () => Promise<EveWorkflowSnapshot | undefined>;
  save: ReturnType<typeof useEveWorkflowDraft>['save'];
  rename: ReturnType<typeof useEveWorkflows>['rename'];
  backHref: string;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const { agents } = useEveAgents(teamId);
  const { graph, dirty, unsaved, conflict, retry, discard, discarding } = useAutofactoryDraft(
    recoveryKey,
    saved,
    save,
  );
  const { run, start } = useEveWorkflowRun(teamId, workflow.id);
  const [drawer, setDrawer] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const { isPending, isError } = save;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  const { nodes, edges } = graph.draft;
  const trigger = nodes.find(({ kind, value }) => kind === 'trigger' && value === 'manual');
  const agent = nodes.find(
    ({ kind, value }) => kind === 'agent' && agents.data?.some(({ id }) => id === value),
  );
  const valid =
    nodes.length === 2 &&
    edges.length === 1 &&
    trigger &&
    agent &&
    edges[0].source === trigger.id &&
    edges[0].target === agent.id;
  const canRun =
    valid &&
    !unsaved &&
    !run.isPending &&
    !run.isError &&
    !start.isPending &&
    run.data?.status !== 'running';

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-card px-3 py-2">
        <Button variant="ghost" size="icon-sm" asChild>
          <Link
            href={backHref}
            aria-label={t('backToWorkflows')}
            onClick={(event) => {
              if (unsaved && !window.confirm(t('leaveUnsaved'))) event.preventDefault();
            }}
          >
            <ArrowLeft className="rtl:rotate-180" />
          </Link>
        </Button>
        <h1 dir="auto" className="max-w-[24vw] truncate text-sm font-semibold">
          {workflow.name}
        </h1>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('workflowAction.rename')}
          onClick={() => setRenaming(true)}
        >
          <Pencil />
        </Button>
        <Badge variant="secondary">{t('draftBadge')}</Badge>
        <span className="me-auto text-xs text-muted-foreground" aria-live="polite">
          {t(
            isPending
              ? 'savingDraft'
              : isError && dirty
                ? 'saveFailed'
                : dirty
                  ? 'unsavedDraft'
                  : 'saved',
          )}
        </span>
        {isError && dirty && !conflict && (
          <Button size="sm" variant="outline" onClick={retry}>
            {common('save')}
          </Button>
        )}
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!graph.canUndo}
          onClick={graph.undo}
          aria-label={t('undo')}
        >
          <Undo2 />
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={!graph.canRedo}
          onClick={graph.redo}
          aria-label={t('redo')}
        >
          <Redo2 />
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-pressed={drawer}
          onClick={() => setDrawer(!drawer)}
        >
          <PanelBottom />
          {t('runs')}
        </Button>
        <Button
          size="sm"
          disabled={!canRun}
          onClick={() => {
            setDrawer(true);
            start.mutate();
          }}
        >
          <Play />
          {t('testRun')}
        </Button>
      </header>
      {conflict && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2 text-sm"
        >
          <p>{t('draftConflict')}</p>
          <Button
            size="sm"
            variant="outline"
            disabled={discarding}
            onClick={() => {
              if (window.confirm(t('discardRecoveredDraft'))) void discard(reload);
            }}
          >
            {t('loadSavedDraft')}
          </Button>
        </div>
      )}
      {!valid && (
        <p className="shrink-0 border-b px-4 py-1 text-xs text-muted-foreground">
          {t('testRunHint')}
        </p>
      )}
      {agents.isError && (
        <p role="alert" className="px-4 py-2 text-sm">
          {agents.error.message}
        </p>
      )}
      <ReactFlowProvider>
        <AutofactoryWorkflowCanvas graph={graph} agents={agents.data ?? []} />
      </ReactFlowProvider>
      {drawer && <AutofactoryRunPanel run={run} close={() => setDrawer(false)} />}
      {renaming && (
        <AutofactoryWorkflowDialog
          action="rename"
          name={workflow.name}
          busy={rename.isPending}
          onClose={() => setRenaming(false)}
          submit={(name) =>
            rename.mutate(
              { id: workflow.id, name },
              {
                onSuccess: () => {
                  toast.success(t('saved'));
                  setRenaming(false);
                },
              },
            )
          }
        />
      )}
    </div>
  );
}
