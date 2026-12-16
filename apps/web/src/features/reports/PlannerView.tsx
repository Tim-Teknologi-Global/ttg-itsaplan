'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getISOWeek } from 'date-fns';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Download, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { useSyncSubscribe } from '@/context/syncContext';
import { useSession } from '@/lib/auth-client';
import { downloadPlanner, getPlanner, type PlannerIssue } from '@/lib/api/endpoints/reports';
import { issuePath } from '@/utils/paths';
import { revScope } from '@/utils/revScopes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { localDateKey, validReportRange } from './utils/reportDates';
import {
  plannerDayCount,
  plannerPresets,
  presetRange,
  shiftPlannerDay,
  stackPlannerItems,
  type PlannerPreset,
} from './utils/planner';
import PlannerColor, { plannerColor } from './components/PlannerColor';

import PlannerCreate from './components/PlannerCreate';

const unscheduled = (item: PlannerIssue) =>
  (!item.startDate && !item.dueDate) ||
  (!!item.startDate && !!item.dueDate && item.startDate > item.dueDate);
const maxDays = 366;

export default function PlannerView({
  workspaceId,
  workspaceSlug,
  canViewAll,
  active,
}: {
  workspaceId: number;
  workspaceSlug: string;
  canViewAll: boolean;
  active: boolean;
}) {
  const t = useTranslations('reports.planner');
  const locale = useLocale();
  const params = useSearchParams();
  const { data: session } = useSession();
  const subscribe = useSyncSubscribe();
  const today = localDateKey(new Date());
  const rawPreset = params.get('period') as PlannerPreset;
  const preset = plannerPresets.includes(rawPreset) ? rawPreset : 'twoWeeks';
  const anchor = params.get('plannerFrom') ?? today;
  const base = validReportRange(anchor, anchor) ? anchor : today;
  const { from, to } =
    preset === 'custom'
      ? { from: anchor, to: params.get('plannerTo') ?? anchor }
      : presetRange(base, preset);
  const count = validReportRange(from, to) ? plannerDayCount(from, to) : 0;
  const valid = count > 0 && count <= maxDays;
  const key = ['reports', workspaceId, 'planner', session?.user.id, canViewAll, from, to] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () => getPlanner(workspaceId, from, to),
    enabled: active && valid && !!session,
    retry: false,
  });
  const scopes = query.data?.projectIds.join(',') ?? '';
  useEffect(() => {
    if (!active || !scopes) return;
    const cleanups = scopes.split(',').map((id) =>
      subscribe({
        scope: revScope.board(Number(id)),
        targets: [['reports', workspaceId, 'planner']],
      }),
    );
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [active, scopes, subscribe, workspaceId]);
  const [search, setSearch] = useState('');
  const [project, setProject] = useState('');
  const [assignee, setAssignee] = useState('');
  const [draft, setDraft] = useState<{ day: string; assigneeUserId?: string | null } | null>(null);
  const exportPending = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [overrides, setOverrides] = useState<Record<number, string>>({});
  const storageKey = `planner-colors:${session?.user.id}:${workspaceId}`;
  useEffect(() => {
    try {
      setOverrides(JSON.parse(localStorage.getItem(storageKey) ?? '{}') ?? {});
    } catch {
      setOverrides({});
    }
  }, [storageKey]);
  function saveColor(id: number, color: string | null) {
    const next = { ...overrides };
    if (color) next[id] = color;
    else delete next[id];
    setOverrides(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Keep the color for this visit. */
    }
  }
  function setRange(period: PlannerPreset, start: string, end = start) {
    const next = new URLSearchParams(params);
    next.set('period', period);
    next.set('plannerFrom', start);
    next.set('plannerTo', end);
    window.history.replaceState(null, '', `?${next}`);
  }
  function navigate(direction: number) {
    if (!valid) return;
    if (preset === 'custom')
      setRange(
        preset,
        shiftPlannerDay(from, direction * count),
        shiftPlannerDay(to, direction * count),
      );
    else setRange(preset, presetRange(from, preset, direction).from);
  }
  const all = query.data?.items ?? [];
  const choices = query.data?.projects ?? [];
  const projects = new Map(
    choices.filter((choice) => choice.canRead).map(({ id, name }) => [id, name]),
  );
  const createProjects = choices.filter((choice) => choice.canCreate);
  const canCreate = createProjects.length > 0;
  const people = new Map(
    (query.data?.assignees ?? [])
      .filter((person) => !project || person.projectIds.includes(Number(project)))
      .map(({ id, name }) => [id, name]),
  );
  if (canViewAll) people.set('', t('unassigned'));
  else if (session) people.set(session.user.id, session.user.name);
  const term = search.trim().toLowerCase();
  const items = all.filter(
    (item) =>
      (!project || String(item.projectId) === project) &&
      (!canViewAll || !assignee || (item.assigneeId ?? '__unassigned') === assignee) &&
      `${item.identifier} ${item.title}`.toLowerCase().includes(term),
  );
  const days = valid
    ? Array.from({ length: count }, (_, offset) => shiftPlannerDay(from, offset))
    : [];
  const format = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const weeks: { start: string; end: string; count: number; number: number }[] = [];
  for (const day of days) {
    const number = getISOWeek(new Date(`${day}T12:00:00`));
    const last = weeks.at(-1);
    if (last?.number === number) {
      last.end = day;
      last.count++;
    } else weeks.push({ start: day, end: day, count: 1, number });
  }
  const weekFormat = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const href = (item: PlannerIssue) =>
    issuePath(workspaceSlug, item.projectRef, item.sequenceNumber);
  const buckets = new Map<number, PlannerIssue[]>();
  const lanes = new Map<string, PlannerIssue[]>();
  for (const id of people.keys()) {
    if (!canViewAll || !assignee || (id || '__unassigned') === assignee) lanes.set(id, []);
  }
  const undated = [] as PlannerIssue[];
  for (const item of items) {
    if (unscheduled(item)) {
      undated.push(item);
      continue;
    }
    if (!buckets.has(item.projectId)) buckets.set(item.projectId, []);
    buckets.get(item.projectId)!.push(item);
    const id = item.assigneeId ?? '';
    if (!lanes.has(id)) lanes.set(id, []);
    people.set(id, item.assigneeName ?? people.get(id) ?? t('unassigned'));
    lanes.get(id)!.push(item);
  }
  if (!lanes.size) lanes.set('', []);
  const selectClass = 'h-9 max-w-52 rounded-md border bg-background px-2 text-sm';
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t('project')}
          className={selectClass}
          value={project}
          onChange={(e) => {
            setProject(e.target.value);
            setAssignee('');
          }}
        >
          <option value="">{t('allProjects')}</option>
          {[...projects].map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {canViewAll && (
          <select
            aria-label={t('assignee')}
            className={selectClass}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">{t('allAssignees')}</option>
            {[...people].map(([id, name]) => (
              <option key={id} value={id || '__unassigned'}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t('period')}
          className={selectClass}
          value={preset}
          onChange={(e) =>
            setRange(e.target.value as PlannerPreset, valid ? from : today, valid ? to : today)
          }
        >
          {plannerPresets.map((p) => (
            <option key={p} value={p}>
              {t(p)}
            </option>
          ))}
        </select>
        <Button variant="outline" onClick={() => navigate(-1)} disabled={!valid}>
          {t('previous')}
        </Button>
        <Button variant="outline" onClick={goToToday}>
          {t('today')}
        </Button>
        <Button variant="outline" onClick={() => navigate(1)} disabled={!valid}>
          {t('next')}
        </Button>
        <Input
          type="date"
          aria-label={t('from')}
          className="w-auto"
          value={from}
          onChange={(e) => setRange(preset, e.target.value, to)}
        />
        {preset === 'custom' && (
          <Input
            type="date"
            aria-label={t('to')}
            className="w-auto"
            value={to}
            onChange={(e) => setRange(preset, from, e.target.value)}
          />
        )}
        <Button
          onClick={() =>
            setDraft({
              day: today,
              assigneeUserId: assignee === '__unassigned' ? null : assignee || undefined,
            })
          }
          disabled={!canCreate}
        >
          <Plus className="size-4" /> {t('newTask')}
        </Button>
        <Button
          variant="outline"
          onClick={() => void exportIssues()}
          disabled={!valid || !items.length || exporting}
        >
          <Download className="size-4" /> {t(exporting ? 'exporting' : 'exportIssue')}
        </Button>
        <Button
          variant="outline"
          onClick={() => void query.refetch()}
          disabled={!valid || query.isFetching}
        >
          <RefreshCw className="size-4" /> {t('refresh')}
        </Button>
      </div>
      {!valid ? (
        <p role="alert">{t('invalidRange', { maxDays })}</p>
      ) : query.isPending ? (
        <p>{t('loading')}</p>
      ) : query.isError ? (
        <p role="alert">
          {t('error')}{' '}
          <Button variant="outline" onClick={() => query.refetch()}>
            {t('retry')}
          </Button>
        </p>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <details open className="max-h-[65vh] overflow-auto rounded-md border p-2">
            <summary className="cursor-pointer font-medium">
              {t('issues', { count: items.length })}
            </summary>
            <Input
              className="my-2"
              aria-label={t('search')}
              placeholder={t('search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {[...buckets].map(([id, group]) => (
              <details key={id} className="mt-2" open>
                <summary className="cursor-pointer text-sm font-medium">
                  {projects.get(id)} ({group.length})
                </summary>
                {group.map((item) => issueLine(item))}
              </details>
            ))}
            {!!undated.length && (
              <details open className="mt-2">
                <summary className="cursor-pointer text-sm font-medium">
                  {t('unscheduled')} ({undated.length})
                </summary>
                {undated.map((item) => issueLine(item))}
              </details>
            )}
          </details>
          <div className="max-h-[65vh] overflow-auto rounded-md border">
            <div
              className="grid min-w-full"
              style={{
                gridTemplateColumns: `10rem repeat(${count}, minmax(5.5rem, 1fr))`,
                width: 'max-content',
              }}
            >
              <div
                aria-hidden="true"
                className="sticky start-0 top-0 z-30 h-7 border-e border-b bg-background"
              />
              {weeks.map((week) => (
                <div
                  key={week.start}
                  className="sticky top-0 z-20 h-7 truncate border-e border-b bg-muted px-2 py-1 text-center text-xs"
                  style={{ gridColumn: `span ${week.count}` }}
                >
                  #{week.number} ·{' '}
                  {weekFormat.formatRange(new Date(week.start), new Date(week.end))}
                </div>
              ))}
              <div className="sticky start-0 top-7 z-30 border-e border-b bg-background p-2 text-sm font-semibold">
                {t('assignee')}
              </div>
              {days.map((day) => (
                <div
                  key={day}
                  className={`sticky top-7 z-20 border-e border-b p-2 text-xs ${day === today ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
                  aria-current={day === today ? 'date' : undefined}
                >
                  {format.format(new Date(day))}
                </div>
              ))}
              {[...lanes].map(([id, group]) => {
                const rows = stackPlannerItems(group, from, to);
                const height = rows.reduce((max, row) => Math.max(max, row.lane + 1), 2) + 1;
                return (
                  <div
                    key={id}
                    className="col-span-full grid grid-cols-subgrid border-b"
                    style={{ gridTemplateRows: `repeat(${height}, 2.375rem)` }}
                  >
                    <div
                      className="sticky start-0 z-10 truncate border-e bg-background p-2 text-sm font-medium"
                      style={{ gridColumn: 1, gridRow: `1 / span ${height}` }}
                    >
                      {people.get(id)}
                    </div>
                    {days.map((day, index) => (
                      <button
                        key={day}
                        type="button"
                        disabled={!canCreate}
                        aria-label={t('createOnDay', {
                          person: people.get(id) ?? t('unassigned'),
                          day: format.format(new Date(day)),
                        })}
                        className={`group flex items-end justify-center border-e p-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary enabled:hover:bg-accent ${day === today ? 'bg-sky-100/70 dark:bg-sky-950/60' : [0, 6].includes(new Date(day).getUTCDay()) ? 'bg-muted/60' : ''}`}
                        style={{ gridColumn: index + 2, gridRow: `1 / span ${height}` }}
                        onClick={() => setDraft({ day, assigneeUserId: id || null })}
                      >
                        <Plus className="size-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:hidden" />
                      </button>
                    ))}
                    {rows.map(({ item, start, end, lane }) => (
                      <div
                        key={item.id}
                        className={`z-[1] m-0.5 flex min-w-0 items-center rounded px-1.5 text-xs text-slate-900 ${selected === item.id ? 'outline-2 outline-primary' : ''}`}
                        style={{
                          gridColumn: `${plannerDayCount(from, start) + 1} / span ${plannerDayCount(start, end)}`,
                          gridRow: lane + 1,
                          backgroundColor: plannerColor(overrides[item.id]),
                        }}
                      >
                        <Link
                          href={href(item)}
                          title={`${item.identifier} ${item.title} · ${item.status} (${item.startDate ?? start} – ${item.dueDate ?? end})`}
                          className={`line-clamp-2 min-w-0 flex-1 break-words hover:underline ${item.completed ? 'line-through' : ''}`}
                        >
                          {start !== (item.startDate ?? item.dueDate) ? '‹ ' : ''}
                          {item.identifier} {item.title} · {item.status}
                          {end !== (item.dueDate ?? item.startDate) ? ' ›' : ''}
                        </Link>
                        <PlannerColor
                          color={overrides[item.id]}
                          issue={item.identifier}
                          onChange={(color) => saveColor(item.id, color)}
                        />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {draft && canCreate && (
        <PlannerCreate
          projects={createProjects}
          projectId={project ? Number(project) : undefined}
          defaults={{
            startDate: draft.day,
            dueDate: draft.day,
            assigneeUserId: draft.assigneeUserId,
          }}
          onClose={() => setDraft(null)}
          onCreated={() => {
            setDraft(null);
            void query.refetch();
          }}
        />
      )}
    </section>
  );

  async function exportIssues() {
    if (exportPending.current) return;
    exportPending.current = true;
    setExporting(true);
    try {
      const blob = await downloadPlanner(workspaceId, {
        from,
        to,
        projectId: project || undefined,
        assignee: canViewAll ? assignee || undefined : undefined,
        q: term || undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `planner-${from}-${to}.xlsx`;
      link.hidden = true;
      try {
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      toast.error(t('exportFailed'));
    } finally {
      exportPending.current = false;
      setExporting(false);
    }
  }

  function goToToday() {
    setRange(
      preset,
      today,
      preset === 'custom' && valid ? shiftPlannerDay(today, count - 1) : today,
    );
  }
  function issueLine(item: PlannerIssue) {
    return (
      <div
        key={item.id}
        className="my-1 flex items-center gap-1 rounded px-1 text-xs text-slate-900"
        style={{ backgroundColor: plannerColor(overrides[item.id]) }}
      >
        <button
          type="button"
          aria-label={t('highlight', { issue: item.identifier })}
          aria-pressed={selected === item.id}
          onClick={() => setSelected(item.id)}
          className="shrink-0 font-semibold"
        >
          {item.identifier}
        </button>
        <Link
          className={`min-w-0 flex-1 truncate hover:underline ${item.completed ? 'line-through' : ''}`}
          href={href(item)}
          title={item.title}
        >
          {item.title}
        </Link>
        <PlannerColor
          color={overrides[item.id]}
          issue={item.identifier}
          onChange={(color) => saveColor(item.id, color)}
        />
      </div>
    );
  }
}
