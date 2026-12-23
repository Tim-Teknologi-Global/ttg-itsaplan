import { useFormatter, useTranslations } from 'next-intl';
import { RotateCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { useEveWorkflowRun } from '@/services/eveWorkflowDraft.service';

export default function AutofactoryRunPanel({
  run,
  close,
}: {
  run: ReturnType<typeof useEveWorkflowRun>['run'];
  close: () => void;
}) {
  const t = useTranslations('sections.autofactory');
  const common = useTranslations('common');
  const format = useFormatter();
  const result = run.data;
  return (
    <section
      aria-label={t('latestRun')}
      className="flex max-h-[45vh] min-h-40 shrink-0 resize-y flex-col overflow-auto border-t bg-card"
    >
      <header className="flex items-center justify-between gap-2 border-b px-4 py-1">
        <h2 className="text-sm font-medium">{t('latestRun')}</h2>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={run.isFetching}
            onClick={() => void run.refetch()}
          >
            <RotateCw />
            {t('refreshRun')}
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={close} aria-label={t('closeRuns')}>
            <X />
          </Button>
        </div>
      </header>
      {run.isError && (
        <p role="alert" className="px-4 py-2 text-destructive-text">
          {run.error.message}
        </p>
      )}
      {run.isPending ? (
        <p className="p-4">{common('loading')}</p>
      ) : result ? (
        <div
          className="grid min-h-0 grow divide-y text-sm lg:grid-cols-[minmax(10rem,1fr)_minmax(10rem,1fr)_2fr] lg:divide-x lg:divide-y-0"
          aria-live="polite"
        >
          <div className="space-y-2 bg-muted/50 p-4">
            <p className="font-medium">{t('testRun')}</p>
            <p className="text-muted-foreground">
              {format.dateTime(new Date(result.createdAt), {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>
          <div className="space-y-2 p-4">
            <p className="font-medium">{t('agent')}</p>
            <p>{t(`runStatus.${result.status}`)}</p>
          </div>
          <div className="space-y-2 overflow-auto p-4">
            <p className="font-medium">{t('runOutput')}</p>
            <p dir="auto" className="break-words whitespace-pre-wrap">
              {result.output || t('noRunOutput')}
            </p>
          </div>
        </div>
      ) : (
        !run.isError && <p className="p-4 text-sm text-muted-foreground">{t('noWorkflowRuns')}</p>
      )}
    </section>
  );
}
