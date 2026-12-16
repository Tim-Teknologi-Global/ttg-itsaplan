'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import PlannerView from './PlannerView';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePaging } from '@/hooks/usePaging';
import ListPager from '@/components/common/ListPager';
import { Button } from '@/components/ui/button';
import { useTimesheetAuthorsQuery, useTimesheetQuery } from './services/reports.service';
import { reportDays, validReportRange } from './utils/reportDates';
import { useReportFilters } from './useReportFilters';
import { useTimesheetRefresh } from './useTimesheetRefresh';
import ReportsFilters from './components/ReportsFilters';
import TimesheetTable from './components/TimesheetTable';
import ReportsExportButton from './components/ReportsExportButton';

export default function ReportsPage() {
  const workspace = useCurrentWorkspace();
  const searchParams = useSearchParams();
  const planner = searchParams.get('tab') === 'planner';
  const t = useTranslations('reports');
  const paging = usePaging(25);
  const filters = useReportFilters(paging.reset);
  const canView = !!workspace && !workspace.locked;
  const canViewAll = workspace?.role === 'owner' || workspace?.role === 'admin';
  const from = filters.from || '';
  const to = filters.to || '';
  const rangeValid = !!from && !!to && validReportRange(from, to);
  const userId = canViewAll ? filters.userId || undefined : undefined;
  const params = { from, to, userId, ...paging.params };
  const query = useTimesheetQuery(
    workspace?.id ?? 0,
    params,
    canViewAll,
    !planner && canView && rangeValid,
  );
  const authors = useTimesheetAuthorsQuery(
    workspace?.id ?? 0,
    from,
    to,
    !planner && canView && canViewAll && rangeValid,
  );
  const days = useMemo(() => (rangeValid ? reportDays(from, to) : []), [from, to, rangeValid]);
  useDocumentTitle(t('title'));
  useTimesheetRefresh(
    query.data?.projectIds ?? [],
    workspace?.id ?? 0,
    params,
    canViewAll,
    !planner && canView,
  );
  if (!workspace || !canView)
    return (
      <p className="p-6" role={workspace ? 'alert' : undefined}>
        {workspace ? t('denied') : t('loading')}
      </p>
    );
  return (
    <main className="space-y-5 overflow-auto p-6">
      <nav className="flex gap-2 border-b" aria-label={t('title')}>
        {[false, true].map((showPlanner) => {
          const params = new URLSearchParams(searchParams);
          if (showPlanner) params.set('tab', 'planner');
          else params.delete('tab');
          return (
            <Link
              key={String(showPlanner)}
              scroll={false}
              aria-current={planner === showPlanner ? 'page' : undefined}
              className="border-b-2 border-transparent px-3 py-2 aria-[current=page]:border-primary aria-[current=page]:font-medium"
              href={`?${params}`}
            >
              {t(showPlanner ? 'planner.tab' : 'timesheetTab')}
            </Link>
          );
        })}
      </nav>
      <div hidden={!planner}>
        <PlannerView
          key={workspace.id}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          canViewAll={canViewAll}
          active={planner}
        />
      </div>
      {!planner && (
        <>
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold">
                {t('title')} · {workspace.name}
              </h1>
              <p className="text-muted-foreground">{t('allProjects')}</p>
            </div>
            <ReportsExportButton
              workspaceId={workspace.id}
              from={from}
              to={to}
              userId={userId}
              disabled={!rangeValid || query.isLoading || !query.data?.total}
            />
          </header>
          <ReportsFilters {...filters} authors={canViewAll ? (authors.data ?? []) : undefined} />
          {!rangeValid ? (
            <p role="alert" className="text-destructive">
              {t('invalidRange')}
            </p>
          ) : query.isLoading ? (
            <p>{t('loading')}</p>
          ) : query.isError ? (
            <div role="alert" className="space-x-2">
              {t('error')}
              <Button variant="outline" onClick={() => query.refetch()}>
                {t('retry')}
              </Button>
            </div>
          ) : !query.data?.total ? (
            <p>{t('empty')}</p>
          ) : (
            <>
              <TimesheetTable
                workspace={workspace}
                days={days}
                items={query.data.items}
                authors={query.data.authors}
                totals={query.data}
              />
              <ListPager paging={paging} total={query.data.total} />
            </>
          )}
        </>
      )}
    </main>
  );
}
