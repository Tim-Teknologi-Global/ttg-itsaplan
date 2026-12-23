'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useEveWorkflowDraft, useEveWorkflows } from '@/services/eveWorkflowDraft.service';
import AutofactoryEditorSession from './AutofactoryEditorSession';

export default function AutofactoryWorkflowEditor({
  teamId,
  id,
  backHref,
}: {
  teamId: number;
  id: string;
  backHref: string;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const { workflows, rename } = useEveWorkflows(teamId);
  const { draft, save } = useEveWorkflowDraft(teamId, id);
  const workflow = workflows.data?.find((row) => row.id === id);
  useDocumentTitle(workflow?.name ?? t('workflowName'));
  const error = (workflows.data ? null : workflows.error) ?? (draft.data ? null : draft.error);
  if (error || (!workflow && workflows.data))
    return (
      <div className="space-y-3 p-6">
        <p role="alert">{error?.message ?? t('workflowUnavailable')}</p>
        <Link className="underline" href={backHref}>
          {t('backToWorkflows')}
        </Link>
      </div>
    );
  if (!draft.data || !workflow) return <p className="p-6">{common('loading')}</p>;
  return (
    <AutofactoryEditorSession
      teamId={teamId}
      workflow={workflow}
      saved={draft.data}
      save={save}
      rename={rename}
      backHref={backHref}
    />
  );
}
