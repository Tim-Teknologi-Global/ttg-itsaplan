import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, PanelBottom, Pencil, Play, Redo2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { ReactFlowProvider } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import type { EveWorkflow, EveWorkflowDraft } from '@/lib/api/endpoints/eveWorkflowDraft';
import { useEveAgents } from '@/services/eveAgents.service';
import {
  useEveWorkflowRun,
  type useEveWorkflowDraft,
  type useEveWorkflows,
} from '@/services/eveWorkflowDraft.service';
import AutofactoryWorkflowDialog from './AutofactoryWorkflowDialog';
import AutofactoryRunPanel from './AutofactoryRunPanel';
import AutofactoryWorkflowCanvas from './AutofactoryWorkflowCanvas';
import { useAutofactoryGraph, workflowDraftKey } from './useAutofactoryGraph';

export default function AutofactoryEditorSession({
  teamId,
  workflow,
  saved,
  save,
  rename,
  backHref,
}: {
  teamId: number;
  workflow: EveWorkflow;
  saved: EveWorkflowDraft;
  save: ReturnType<typeof useEveWorkflowDraft>['save'];
  rename: ReturnType<typeof useEveWorkflows>['rename'];
  backHref: string;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const { agents } = useEveAgents(teamId);
  const graph = useAutofactoryGraph(saved);
  const { run, start } = useEveWorkflowRun(teamId, workflow.id);
  const [drawer, setDrawer] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const dirty = workflowDraftKey(graph.draft) !== workflowDraftKey(saved);
  const { mutate, isPending, isError } = save;
  const unsaved = dirty || isPending;
  useEffect(() => {
    if (!dirty || isPending || isError) return;
    const timer = setTimeout(() => mutate(graph.draft), 750);
    return () => clearTimeout(timer);
  }, [dirty, isPending, isError, graph.draft, mutate]);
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
        {isError && dirty && (
          <Button size="sm" variant="outline" onClick={() => mutate(graph.draft)}>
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
