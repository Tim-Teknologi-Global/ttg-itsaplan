'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { Filter, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSyncSubscribe } from '@/context/syncContext';
import { revScope } from '@/utils/revScopes';
import type { EntrySort, ReportFilters } from '@/lib/api/endpoints/reports';
import { useTeamsQuery } from '@/services/teams.service';
import TimesheetTemplates from './components/TimesheetTemplates';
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
  const [preset, setPreset] = useState<string | undefined>('thisWeek');
  const [chosen, setFilters] = useState<ReportFilters>();
  const teamsQuery = useTeamsQuery();
  const teams = teamsQuery.data?.filter((team) => team.workspaceId === workspace.id);
  const filters = chosen ?? {
    ...reportPreset('thisWeek', new Date()),
    teamIds: teams?.length ? String(teams[0].id) : undefined,
  };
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
  const valid = validReportRange(from, to) && teamsQuery.isSuccess;
  const { entries, timeline } = useWorklogReport(
    workspace.id,
    canViewAll,
    mode,
    {
      ...effective,
      all: 'true',
      grouping: detailedGrouping,
      sort: sort.key,
      direction: sort.direction,
    },
    { ...effective, all: 'true', grouping: timelineGrouping, bucket },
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
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['reports', workspace.id, 'worklogs'] });
  };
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
              onClick={() => setMode(value)}
            >
              {t(value)}
            </Button>
          ))}
        </div>
        <TimesheetRange
          range={{ from, to, preset }}
          onChange={({ from, to, preset }) => {
            setPreset(preset);
            setFilters({ ...filters, from, to });
          }}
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
            onChange={(event) => setBucket(event.target.value as ReportBucket)}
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
      <TimesheetTemplates
        workspaceId={workspace.id}
        settings={{
          filters: effective,
          preset,
          mode,
          bucket,
          timelineGrouping,
          detailedGrouping,
          sort,
        }}
        onApply={(value) => {
          setPreset(value.preset);
          setFilters({
            ...value.filters,
            ...(value.preset ? reportPreset(value.preset, new Date()) : {}),
          });
          setMode(value.mode);
          setBucket(value.bucket);
          setSort(value.sort);
          setTimelineGrouping(value.timelineGrouping);
          setDetailedGrouping(value.detailedGrouping);
        }}
      />
      <div className={`grid min-w-0 gap-3 ${sidebar ? 'md:grid-cols-[15rem_minmax(0,1fr)]' : ''}`}>
        {sidebar && (
          <TimesheetSidebar
            key={mode}
            options={
              options.data && {
                ...options.data,
                teams: teams?.map(({ id, name }) => ({ id: String(id), label: name })) ?? [],
              }
            }
            filters={effective}
            canViewAll={canViewAll}
            grouping={grouping}
            detailed={mode === 'detailed'}
            onFilters={setFilters}
            onGrouping={(value) =>
              mode === 'timeline' ? setTimelineGrouping(value) : setDetailedGrouping(value)
            }
          />
        )}
        <div className="min-w-0 space-y-2">
          {teamsQuery.isPending ? (
            <p>{reports('loading')}</p>
          ) : teamsQuery.isError ? (
            <p role="alert">{reports('error')}</p>
          ) : !valid ? (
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
                  onSort={(key) =>
                    setSort({
                      key,
                      direction: sort.key === key && sort.direction === 'asc' ? 'desc' : 'asc',
                    })
                  }
                />
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
