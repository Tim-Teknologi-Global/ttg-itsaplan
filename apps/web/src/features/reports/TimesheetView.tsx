'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Filter, RefreshCw } from 'lucide-react';
import { usePaging } from '@/hooks/usePaging';
import ListPager from '@/components/common/ListPager';
import { Button } from '@/components/ui/button';
import { useSyncSubscribe } from '@/context/syncContext';
import { revScope } from '@/utils/revScopes';
import type { EntrySort, ReportFilters } from '@/lib/api/endpoints/reports';
import { useWorklogOptions, useWorklogReport } from './services/reports.service';
import { validReportRange } from './utils/reportDates';
import { reportPreset, type ReportBucket } from './utils/worklogReport';
import ReportsExportButton from './components/ReportsExportButton';
import TimesheetRange from './components/TimesheetRange';
import TimesheetSidebar from './components/TimesheetSidebar';
import TimesheetDetailed from './components/TimesheetDetailed';
import TimesheetTimeline from './components/TimesheetTimeline';
import TimesheetLogWork from './components/TimesheetLogWork';

export default function TimesheetView({
  workspace,
  canViewAll,
}: {
  workspace: { id: number; slug: string };
  canViewAll: boolean;
}) {
  const t = useTranslations('reports.revision');
  const reports = useTranslations('reports');
  const qc = useQueryClient();
  const subscribe = useSyncSubscribe();
  const paging = usePaging(25);
  const [filters, setFilters] = useState<ReportFilters>(() =>
    reportPreset('thisMonth', new Date()),
  );
  const [mode, setMode] = useState<'timeline' | 'detailed'>('timeline');
  const [sidebar, setSidebar] = useState(true);
  const [bucket, setBucket] = useState<ReportBucket>('day');
  const [timelineGrouping, setTimelineGrouping] = useState('user,issue');
  const [detailedGrouping, setDetailedGrouping] = useState('user');
  const [sort, setSort] = useState<{ key: EntrySort; direction: 'asc' | 'desc' }>({
    key: 'date',
    direction: 'asc',
  });
  const grouping = mode === 'timeline' ? timelineGrouping : detailedGrouping;
  const effective = { ...filters, userIds: canViewAll ? filters.userIds : undefined };
  const { from, to } = effective;
  const valid = validReportRange(from, to);
  const { entries, timeline } = useWorklogReport(
    workspace.id,
    canViewAll,
    mode,
    {
      ...effective,
      ...paging.params,
      grouping: detailedGrouping,
      sort: sort.key,
      direction: sort.direction,
    },
    { ...effective, ...paging.params, grouping: timelineGrouping, bucket },
    valid,
  );
  const options = useWorklogOptions(workspace.id, canViewAll, { from, to }, valid);
  const active = mode === 'timeline' ? timeline : entries;
  const scopes = active.data?.projectIds.join(',') ?? '';
  useEffect(() => {
    if (!scopes) return;
    const cleanups = scopes.split(',').map((id) =>
      subscribe({
        scope: revScope.board(Number(id)),
        targets: [['reports', workspace.id, 'worklogs']],
      }),
    );
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [scopes, subscribe, workspace.id]);
  function changeFilters(next: ReportFilters) {
    setFilters(next);
    paging.reset();
  }
  function refresh() {
    void qc.invalidateQueries({ queryKey: ['reports', workspace.id, 'worklogs'] });
  }
  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5">
          {(['timeline', 'detailed'] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={mode === value ? 'secondary' : 'ghost'}
              aria-pressed={mode === value}
              onClick={() => {
                setMode(value);
                paging.reset();
              }}
            >
              {t(value)}
            </Button>
          ))}
        </div>
        <TimesheetRange
          range={{ from, to }}
          onChange={(range) => changeFilters({ ...filters, ...range })}
        />
        <Button variant="outline" aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)}>
          <Filter className="size-4" />
          {t('filters')}
        </Button>
        {mode === 'timeline' && (
          <select
            aria-label={t('interval')}
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={bucket}
            onChange={(event) => {
              setBucket(event.target.value as ReportBucket);
              paging.reset();
            }}
          >
            {(['day', 'week', 'month'] as const).map((unit) => (
              <option key={unit} value={unit}>
                {t(unit)}
              </option>
            ))}
          </select>
        )}
        <div className="ms-auto flex flex-wrap gap-2">
          <TimesheetLogWork
            workspaceSlug={workspace.slug}
            projectId={filters.projectIds?.split(',').length === 1 ? filters.projectIds : undefined}
            onLogged={refresh}
          />
          <Button variant="outline" onClick={refresh} disabled={!valid || active.isFetching}>
            <RefreshCw className="size-4" />
            {t('refresh')}
          </Button>
          <ReportsExportButton
            workspaceId={workspace.id}
            filters={{ ...effective, ...(mode === 'timeline' ? { grouping, bucket } : {}) }}
            disabled={!valid || !active.data?.total}
          />
        </div>
      </header>
      <div className={`grid min-w-0 gap-3 ${sidebar ? 'md:grid-cols-[15rem_minmax(0,1fr)]' : ''}`}>
        {sidebar && (
          <TimesheetSidebar
            key={mode}
            options={options.data}
            filters={effective}
            canViewAll={canViewAll}
            grouping={grouping}
            detailed={mode === 'detailed'}
            onFilters={changeFilters}
            onGrouping={(value) => {
              if (mode === 'timeline') setTimelineGrouping(value);
              else setDetailedGrouping(value);
              paging.reset();
            }}
          />
        )}
        <div className="min-w-0 space-y-2">
          {!valid ? (
            <p role="alert">{reports('invalidRange')}</p>
          ) : active.isError ? (
            <p role="alert">
              {reports('error')}{' '}
              <Button variant="outline" onClick={refresh}>
                {reports('retry')}
              </Button>
            </p>
          ) : active.isPending ? (
            <p>{reports('loading')}</p>
          ) : !active.data?.total ? (
            <p>{reports('empty')}</p>
          ) : (
            <>
              {mode === 'timeline' && timeline.data && (
                <TimesheetTimeline
                  key={`${grouping}:${bucket}:${from}:${to}`}
                  data={timeline.data}
                  from={from}
                  to={to}
                  bucket={bucket}
                  grouping={grouping}
                  weekdaysOnly={!!effective.weekdaysOnly}
                  workspaceSlug={workspace.slug}
                />
              )}
              {mode === 'detailed' && entries.data && (
                <TimesheetDetailed
                  key={grouping}
                  data={entries.data}
                  workspaceSlug={workspace.slug}
                  grouping={grouping}
                  sort={sort.key}
                  direction={sort.direction}
                  onSort={(key) => {
                    setSort({
                      key,
                      direction: sort.key === key && sort.direction === 'asc' ? 'desc' : 'asc',
                    });
                    paging.reset();
                  }}
                />
              )}
              <ListPager paging={paging} total={active.data.total} />
            </>
          )}
        </div>
      </div>
    </section>
  );
}
