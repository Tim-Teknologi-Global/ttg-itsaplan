'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { useProjectsQuery } from '@/services/projects.service';
import { useIssueSearchQuery } from '@/services/issues.service';
import { useCreateWorklog } from '@/features/issue/services/worklogs.service';
import Modal from '@/components/common/overlay/Modal';
import WorklogForm from '@/components/common/worklog/WorklogForm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function TimesheetLogWork({
  workspaceSlug,
  projectId,
  onLogged,
}: {
  workspaceSlug: string;
  projectId?: string;
  onLogged: () => void;
}) {
  const t = useTranslations('reports.revision');
  const [open, setOpen] = useState(false);
  const projects = useProjectsQuery(open);
  const choices = projects.data?.filter((p) => p.workspaceSlug === workspaceSlug) ?? [];
  const [picked, setPicked] = useState('');
  const project = choices.find((p) => String(p.id) === picked);
  const [search, setSearch] = useState('');
  const [issue, setIssue] = useState<number | null>(null);
  const hits = useIssueSearchQuery(project?.ref ?? null, search, { enabled: open });
  const log = useCreateWorklog();
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setPicked(projectId ?? '');
          setIssue(null);
          setSearch('');
          log.reset();
          setOpen(true);
        }}
      >
        <Plus className="size-4" />
        {t('logWork')}
      </Button>
      {open && (
        <Modal title={t('logWork')} onClose={() => setOpen(false)}>
          <div className="space-y-3 p-4">
            <label className="grid gap-1 text-sm">
              {t('project')}
              <select
                className="h-9 rounded-md border bg-background px-2"
                value={project?.id ?? ''}
                onChange={(event) => {
                  setPicked(event.target.value);
                  setIssue(null);
                  setSearch('');
                }}
              >
                <option value="">{t('selectProject')}</option>
                {choices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.key})
                  </option>
                ))}
              </select>
            </label>
            {project && (
              <>
                <Input
                  aria-label={t('searchIssues')}
                  placeholder={t('searchIssues')}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setIssue(null);
                  }}
                />
                <select
                  aria-label={t('issue')}
                  className="h-9 w-full rounded-md border bg-background px-2"
                  value={issue ?? ''}
                  onChange={(event) => setIssue(Number(event.target.value) || null)}
                >
                  <option value="">{t('selectIssue')}</option>
                  {search.trim() &&
                    !hits.isPlaceholderData &&
                    hits.data?.map((hit) => (
                      <option key={hit.id} value={hit.id}>
                        {hit.identifier} · {hit.title}
                      </option>
                    ))}
                </select>
                {issue !== null && (
                  <WorklogForm
                    key={issue}
                    saving={log.isPending}
                    onCancel={() => setOpen(false)}
                    onSubmit={(input) =>
                      log.mutate(
                        { issueId: issue, projectKey: project.ref, input },
                        {
                          onSuccess: () => {
                            setOpen(false);
                            onLogged();
                          },
                        },
                      )
                    }
                  />
                )}
              </>
            )}
            {log.isError && (
              <p role="alert" className="text-sm text-destructive">
                {t('logFailed')}
              </p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
