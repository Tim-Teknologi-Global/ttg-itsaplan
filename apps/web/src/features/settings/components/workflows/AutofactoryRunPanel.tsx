import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { getEveWorkflowRun, startEveWorkflowRun } from '@/lib/api/endpoints/eveWorkflowDraft';

export default function AutofactoryRunPanel({
  teamId,
  canRun,
}: {
  teamId: number;
  canRun: boolean;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const client = useQueryClient();
  const queryKey = ['eveWorkflowRun', teamId];
  const run = useQuery({ queryKey, queryFn: () => getEveWorkflowRun(teamId) });
  const start = useMutation({
    mutationFn: () => startEveWorkflowRun(teamId),
    onSuccess: async (value) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, value);
    },
  });
  return (
    <details open className="rounded-md border bg-card p-3">
      <summary className="cursor-pointer font-medium">{t('latestRun')}</summary>
      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!canRun || run.isPending || start.isPending || run.data?.status === 'running'}
            onClick={() => start.mutate()}
          >
            {t('testRun')}
          </Button>
          <Button variant="outline" disabled={run.isFetching} onClick={() => void run.refetch()}>
            {t('refreshRun')}
          </Button>
        </div>
        {!canRun && <p className="text-sm text-muted-foreground">{t('testRunHint')}</p>}
        {run.isError && <p role="alert">{run.error.message}</p>}
        {run.isPending && <p>{common('loading')}</p>}
        {run.data && (
          <div aria-live="polite" className="space-y-2">
            <p>{t(`runStatus.${run.data.status}`)}</p>
            {run.data.output && (
              <p dir="auto" className="break-words whitespace-pre-wrap">
                {run.data.output}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
