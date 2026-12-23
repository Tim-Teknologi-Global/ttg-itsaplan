import { useState } from 'react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { GitBranch, MoreHorizontal, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useEveWorkflows } from '@/services/eveWorkflowDraft.service';
import type { EveWorkflow } from '@/lib/api/endpoints/eveWorkflowDraft';
import AutofactoryWorkflowDialog from './AutofactoryWorkflowDialog';

export default function AutofactoryWorkflowList({
  teamId,
  href,
}: {
  teamId: number;
  href: string;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const format = useFormatter();
  const { workflows, create, rename, remove } = useEveWorkflows(teamId);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<{
    action: 'create' | 'rename' | 'duplicate' | 'delete';
    row?: EveWorkflow;
  }>();
  const rows = (workflows.data ?? []).filter(({ name }) =>
    name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const busy = create.isPending || rename.isPending || remove.isPending;

  async function submit(name: string) {
    if (!dialog) return;
    try {
      if (dialog.action === 'rename' && dialog.row)
        await rename.mutateAsync({ id: dialog.row.id, name });
      else if (dialog.action === 'delete' && dialog.row) await remove.mutateAsync(dialog.row.id);
      else await create.mutateAsync({ name, copyFrom: dialog.row?.id });
      toast.success(t(dialog.action === 'delete' ? 'workflowDeleted' : 'saved'));
      setDialog(undefined);
    } catch {
      // The mutation cache shows the request error.
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Input
          className="max-w-80"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={t('searchWorkflows')}
          placeholder={t('searchWorkflows')}
        />
        <Button onClick={() => setDialog({ action: 'create' })}>
          <Plus />
          {t('newWorkflow')}
        </Button>
      </div>
      {workflows.isPending ? (
        <p>{common('loading')}</p>
      ) : workflows.isError ? (
        <div role="alert" className="space-y-2">
          <p>{workflows.error.message}</p>
          <Button variant="outline" onClick={() => void workflows.refetch()}>
            {t('refreshRun')}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed px-6 py-12 text-center">
          <GitBranch className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-medium">
            {t(search.trim() ? 'noMatchingWorkflows' : 'emptyWorkflows')}
          </p>
          {!search.trim() && (
            <p className="mt-1 text-sm text-muted-foreground">{t('emptyWorkflowHint')}</p>
          )}
        </div>
      ) : (
        <table className="w-full text-start text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t('workflowName')}</th>
              <th className="px-3 py-2 text-start font-medium">{t('updated')}</th>
              <th>
                <span className="sr-only">{t('workflowActions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0 hover:bg-muted/50">
                <td className="px-3 py-2">
                  <Link
                    className="inline-flex items-center gap-2 font-medium hover:underline"
                    href={`${href}/${row.id}?team=${teamId}`}
                  >
                    <GitBranch size={16} aria-hidden />
                    <span dir="auto">{row.name}</span>
                  </Link>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {format.dateTime(new Date(row.updatedAt), { dateStyle: 'medium' })}
                </td>
                <td className="px-3 py-2 text-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={t('workflowActions')}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {(['rename', 'duplicate', 'delete'] as const).map((action) => (
                        <DropdownMenuItem key={action} onSelect={() => setDialog({ action, row })}>
                          {t(`workflowAction.${action}`)}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {dialog && (
        <AutofactoryWorkflowDialog
          action={dialog.action}
          name={dialog.row?.name ?? ''}
          busy={busy}
          onClose={() => setDialog(undefined)}
          submit={submit}
        />
      )}
    </div>
  );
}
