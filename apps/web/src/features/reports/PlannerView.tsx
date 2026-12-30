'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getISOWeek } from 'date-fns';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Download, Plus, RefreshCw, PanelLeft, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncSubscribe } from '@/context/syncContext';
import { useSession } from '@/lib/auth-client';
import {
  downloadPlanner,
  getPlanner,
  getPlannerDiscovery,
  getPlannerPeople,
  type PlannerIssue,
  type PlannerEvent,
  type PlannerEventInput,
} from '@/lib/api/endpoints/reports';
import { useUpdateIssue } from '@/services/issues.service';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { usePaging } from '@/hooks/usePaging';
import ListPager from '@/components/common/ListPager';
import { revScope } from '@/utils/revScopes';
import Avatar from '@/components/common/Avatar';
import ResizeGrip from '@/components/common/ResizeGrip';
import { inlineSign } from '@/utils/inlineSign';
import { Button } from '@/components/ui/button';
import { usePlannerEvents } from '@/services/plannerEvents.service';
import { useTeamsQuery } from '@/services/teams.service';
import { Input } from '@/components/ui/input';
import { localDateKey, validReportRange } from './utils/reportDates';
import { usePlannerCardHeights } from './hooks/usePlannerCardHeights';
import {
  plannerDayCount,
  plannerPresets,
  presetRange,
  shiftPlannerDay,
  stackPlannerItems,
  type PlannerPreset,
} from './utils/planner';
import PlannerCard from './components/PlannerCard';
import TimesheetPicker from './components/TimesheetPicker';
import PlannerScheduleDialog from './components/PlannerScheduleDialog';
import { usePlannerDrag } from './usePlannerDrag';
import type { Schedule } from './utils/plannerSchedule';

import PlannerCreate from './components/PlannerCreate';
import PlannerEventDialog from './components/PlannerEventDialog';
import PlannerEventCard from './components/PlannerEventCard';

const unscheduled = (item: PlannerIssue) =>
  (!item.startDate && !item.dueDate) ||
  (!!item.startDate && !!item.dueDate && item.startDate > item.dueDate);
const maxDays = 366;
const holidaysLane = '__workspace_holidays';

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
  const [assignee, setAssignee] = useState('');
  const reportKey = ['reports', workspaceId, 'planner'] as const;
  const peopleQuery = useQuery({
    queryKey: [...reportKey, 'people', session?.user.id],
    queryFn: () => getPlannerPeople(workspaceId),
    enabled: active && !!session,
  });
  const teamsQuery = useTeamsQuery();
  const teams = (teamsQuery.data ?? []).filter((team) => team.workspaceId === workspaceId);
  const [teamId, setTeamId] = useState<number>();
  const selectedTeamId = teamId ?? teams[0]?.id;
  const key = [
    ...reportKey,
    session?.user.id,
    canViewAll,
    selectedTeamId,
    assignee,
    from,
    to,
  ] as const;
  const plannerScope = assignee ? { assigneeIds: assignee } : { teamId: selectedTeamId };
  const query = useQuery({
    queryKey: key,
    queryFn: () => getPlanner(workspaceId, from, to, plannerScope),
    enabled: active && valid && !!session && teamsQuery.isSuccess,
    retry: false,
  });
  const plannerEvents = usePlannerEvents(
    workspaceId,
    session?.user.id,
    canViewAll,
    from,
    to,
    active && valid && teamsQuery.isSuccess,
    assignee ? { userIds: assignee } : { teamId: selectedTeamId },
  );
  const [eventDraft, setEventDraft] = useState<{
    day: string;
    userId: string;
    event?: PlannerEvent;
    initialType?: PlannerEventInput['type'];
  }>();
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
  const [sidebar, setSidebar] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(288);
  const [schedule, setSchedule] = useState<'' | 'scheduled' | 'unscheduled'>('');
  const [editing, setEditing] = useState<PlannerIssue>();
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const calendar = useRef<HTMLDivElement>(null);
  const { heights, measureCard } = usePlannerCardHeights();
  const qc = useQueryClient();
  const mutation = useUpdateIssue(null);
  const paging = usePaging(25);
  const term = useDebouncedValue(search.trim().slice(0, 200), 250);
  const filters = {
    projectIds: project || undefined,
    ...plannerScope,
  };
  const discoveryFilters = {
    ...filters,
    ...paging.params,
    schedule: schedule || undefined,
    q: term || undefined,
  };
  const discovery = useQuery({
    queryKey: [...reportKey, 'discovery', session?.user.id, canViewAll, discoveryFilters],
    queryFn: () => getPlannerDiscovery(workspaceId, discoveryFilters),
    enabled: active && sidebar && !!session && teamsQuery.isSuccess,
  });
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
  function navigate(direction: number, byPeriod = true) {
    if (!valid) return;
    if (!byPeriod && (preset === 'twoWeeks' || preset === 'threeWeeks')) {
      setRange(preset, shiftPlannerDay(from, direction * 7));
    } else if (preset === 'custom')
      setRange(
        preset,
        shiftPlannerDay(from, direction * count),
        shiftPlannerDay(to, direction * count),
      );
    else setRange(preset, presetRange(from, preset, direction).from);
  }
  const all = query.data?.items ?? [];
  const choices = query.data?.projects ?? [];
  const projects = choices.filter((choice) => choice.canRead);
  const selectedProjects = project ? project.split(',') : [];
  const selectedAssignees = assignee ? assignee.split(',') : [];
  const createProjects = choices.filter(
    (choice) => choice.canCreate && (!project || selectedProjects.includes(String(choice.id))),
  );
  const assignees = query.data?.assignees ?? [];
  const busy = query.data?.busy ?? [];
  const avatars = new Map(assignees.map(({ id, image }) => [id, image]));
  function projectsForCreation(id?: string | null) {
    if (!id) return createProjects;
    const eligible = assignees.find((person) => person.id === id)?.assignableProjectIds ?? [];
    return createProjects.filter((project) => eligible.includes(project.id));
  }
  const people = new Map(
    assignees
      .filter(
        (person) =>
          !project || person.projectIds.some((id) => selectedProjects.includes(String(id))),
      )
      .map(({ id, name }) => [id, name]),
  );
  if (!assignee) people.set('', t('unassigned'));
  const items = all.filter(
    (item) =>
      (!project || selectedProjects.includes(String(item.projectId))) &&
      (!assignee || selectedAssignees.includes(item.assigneeId ?? '__unassigned')),
  );
  function canEdit(item: PlannerIssue) {
    return !!choices.find(({ id }) => id === item.projectId)?.canEdit;
  }
  function targetAllowed(item: PlannerIssue, target: string | null) {
    if (target === item.assigneeId) return true;
    if (!canViewAll) return target === session?.user.id;
    return (
      target === null ||
      assignees.some(
        (person) => person.id === target && person.assignableProjectIds.includes(item.projectId),
      )
    );
  }
  async function save(item: PlannerIssue, next: Schedule) {
    if (saving.current || !canEdit(item) || !targetAllowed(item, next.assigneeUserId)) return;
    const patch = {
      ...(item.startDate !== next.startDate ? { startDate: next.startDate } : {}),
      ...(item.dueDate !== next.dueDate ? { dueDate: next.dueDate } : {}),
      ...(item.assigneeId !== next.assigneeUserId ? { assigneeUserId: next.assigneeUserId } : {}),
    };
    if (!Object.keys(patch).length) return;
    saving.current = true;
    setPending(true);
    try {
      await mutation.mutateAsync({ id: item.id, projectKey: item.projectRef, patch });
      toast.success(t('scheduleSaved', { issue: item.identifier }));
    } catch (error) {
      toast.error(t('scheduleFailed'));
      throw error;
    } finally {
      await qc.invalidateQueries({ queryKey: reportKey });
      saving.current = false;
      setPending(false);
    }
  }
  const { begin, preview } = usePlannerDrag({
    calendar,
    targetAllowed,
    onSave: (item, next) => {
      void save(item, next).catch(() => {});
    },
  });
  const dragTarget = typeof preview?.target === 'object' ? preview.target : undefined;
  const days = valid
    ? Array.from({ length: count }, (_, offset) => shiftPlannerDay(from, offset))
    : [];
  const format = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const weekendFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' });
  const dayColumns = days.map((day) => {
    const date = new Date(day);
    const weekday = date.getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    return { day, date, weekend, width: weekend ? 3.5 : 6 };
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
  const buckets = new Map<number, PlannerIssue[]>();
  for (const item of discovery.data?.items ?? []) {
    if (!buckets.has(item.projectId)) buckets.set(item.projectId, []);
    buckets.get(item.projectId)!.push(item);
  }
  const lanes = new Map<
    string,
    (
      | PlannerIssue
      | (PlannerEvent & { dueDate: string })
      | { busy: true; id: number; startDate: string; dueDate: string }
    )[]
  >();
  for (const event of plannerEvents.data?.events ?? []) {
    if (event.userId === null) {
      people.set(holidaysLane, t('events.holidays'));
      const group = lanes.get(holidaysLane) ?? [];
      group.push({ ...event, dueDate: event.endDate });
      lanes.set(holidaysLane, group);
    }
  }
  for (const id of people.keys()) {
    if (!lanes.has(id) && (!assignee || selectedAssignees.includes(id))) lanes.set(id, []);
  }
  for (const item of items) {
    if (unscheduled(item)) continue;
    const id = item.assigneeId ?? '';
    if (!lanes.has(id)) lanes.set(id, []);
    people.set(id, item.assigneeName ?? people.get(id) ?? t('unassigned'));
    lanes.get(id)!.push(item);
  }
  for (const event of plannerEvents.data?.events ?? []) {
    const id = event.userId;
    if (!id || (project && !people.has(id)) || (assignee && !selectedAssignees.includes(id)))
      continue;
    if (!people.has(id)) people.set(id, event.userName ?? '');
    const group = lanes.get(id) ?? [];
    group.push({ ...event, dueDate: event.endDate });
    lanes.set(id, group);
  }
  if (!project)
    busy.forEach((block, index) =>
      lanes.get(block.assigneeId)?.push({ ...block, id: -index - 1, busy: true }),
    );
  const selectClass = 'h-9 max-w-52 rounded-md border bg-background px-2 text-sm';
  return (
    <section className="space-y-3" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label={t('toggleSidebar')}
          aria-expanded={sidebar}
          onClick={() => setSidebar(!sidebar)}
        >
          <PanelLeft className="size-4" />
        </Button>
        <select
          aria-label={t('team')}
          className={selectClass}
          value={assignee ? '' : (selectedTeamId ?? '')}
          onChange={(event) => {
            setTeamId(Number(event.target.value));
            setProject('');
            setAssignee('');
            paging.reset();
          }}
        >
          {assignee && (
            <option value="" disabled>
              {t('acrossTeams')}
            </option>
          )}
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
        <TimesheetPicker
          label={t('project')}
          value={project}
          options={projects.map(({ id, name }) => ({ id: String(id), label: name }))}
          onChange={(value) => {
            setProject(value);
            paging.reset();
          }}
        />
        <TimesheetPicker
          label={t('acrossTeams')}
          value={assignee}
          options={(peopleQuery.data ?? []).map(({ id, name }) => ({ id, label: name }))}
          onChange={(value) => {
            setAssignee(value);
            setProject('');
            paging.reset();
          }}
        />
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
        {(preset === 'twoWeeks' || preset === 'threeWeeks') && (
          <Button
            variant="outline"
            size="icon"
            aria-label={t('previousPeriod')}
            onClick={() => navigate(-1)}
            disabled={!valid}
          >
            <ChevronsLeft className="size-4 rtl:rotate-180" />
          </Button>
        )}
        <Button variant="outline" onClick={() => navigate(-1, false)} disabled={!valid}>
          {t('previous')}
        </Button>
        <Button variant="outline" onClick={goToToday}>
          {t('today')}
        </Button>
        <Button variant="outline" onClick={() => navigate(1, false)} disabled={!valid}>
          {t('next')}
        </Button>
        {(preset === 'twoWeeks' || preset === 'threeWeeks') && (
          <Button
            variant="outline"
            size="icon"
            aria-label={t('nextPeriod')}
            onClick={() => navigate(1)}
            disabled={!valid}
          >
            <ChevronsRight className="size-4 rtl:rotate-180" />
          </Button>
        )}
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
          disabled={!session || !valid}
          onClick={() => {
            let assigneeUserId: string | null | undefined;
            if (assignee === '__unassigned') assigneeUserId = null;
            else if (
              selectedAssignees.length === 1 &&
              (projectsForCreation(assignee).length || canCreateLaneEvent(assignee))
            )
              assigneeUserId = assignee;
            setDraft({ day: today < from || today > to ? from : today, assigneeUserId });
          }}
        >
          <Plus className="size-4" /> {t('events.newItem')}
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
          onClick={() => void qc.invalidateQueries({ queryKey: reportKey })}
          disabled={!valid || query.isFetching}
        >
          <RefreshCw className="size-4" /> {t('refresh')}
        </Button>
      </div>
      {plannerEvents.isError && (
        <p role="alert" className="text-sm">
          {t('events.loadError')}
        </p>
      )}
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
        <div
          className={`grid min-w-0 gap-2 ${sidebar ? 'lg:grid-cols-[var(--planner-sidebar)_minmax(0,1fr)]' : ''}`}
          style={{ '--planner-sidebar': `${sidebarWidth}px` } as CSSProperties}
        >
          {sidebar && (
            <aside className="relative flex max-h-64 min-w-0 flex-col rounded-md border lg:max-h-[max(26rem,calc(100dvh-14rem))]">
              <div className="space-y-2 border-b p-2">
                <p className="text-sm font-semibold">
                  {t('issues', { count: discovery.data?.total ?? 0 })}
                </p>
                <Input
                  aria-label={t('search')}
                  placeholder={t('search')}
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    paging.reset();
                  }}
                />
                <select
                  aria-label={t('scheduleFilter')}
                  className={selectClass}
                  value={schedule}
                  onChange={(event) => {
                    setSchedule(event.target.value as typeof schedule);
                    paging.reset();
                  }}
                >
                  <option value="">{t('allIssues')}</option>
                  <option value="unscheduled">{t('unscheduled')}</option>
                  <option value="scheduled">{t('scheduled')}</option>
                </select>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2">
                {discovery.isError ? (
                  <p role="alert" className="text-sm">
                    {t('error')}{' '}
                    <Button variant="outline" onClick={() => void discovery.refetch()}>
                      {t('retry')}
                    </Button>
                  </p>
                ) : discovery.isPending ? (
                  <p className="text-sm">{t('loading')}</p>
                ) : !discovery.data?.total ? (
                  <p className="text-sm text-muted-foreground">{t('noIssues')}</p>
                ) : (
                  [...buckets].map(([id, group]) => (
                    <details key={id} className="mb-2" open>
                      <summary className="cursor-pointer text-sm font-medium">
                        {group[0]?.projectName}
                      </summary>
                      {group.map((item) => (
                        <div key={item.id} className="mt-1 h-10">
                          {card(item, true)}
                        </div>
                      ))}
                    </details>
                  ))
                )}
              </div>
              {!!discovery.data?.total && (
                <div className="border-t px-2">
                  <ListPager paging={paging} total={discovery.data.total} />
                </div>
              )}
              <ResizeGrip
                label={t('resizeSidebar')}
                className="absolute inset-y-0 end-0 hidden lg:block"
                onDrag={(delta) =>
                  setSidebarWidth(
                    Math.max(
                      240,
                      Math.min(440, sidebarWidth + delta * inlineSign(document.documentElement)),
                    ),
                  )
                }
                onReset={() => setSidebarWidth(288)}
              />
            </aside>
          )}
          <div
            ref={calendar}
            className="h-[max(26rem,calc(100dvh-14rem))] min-w-0 overflow-auto rounded-md border"
          >
            <div
              className="grid w-full"
              style={{
                minWidth: `${dayColumns.reduce((total, { width }) => total + width, 10)}rem`,
                gridTemplateColumns: `10rem ${dayColumns.map(({ width }) => `minmax(0, ${width}fr)`).join(' ')}`,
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
              {dayColumns.map(({ day, date, weekend }) => (
                <div
                  key={day}
                  data-planner-day={day}
                  className={`sticky top-7 z-20 truncate border-e border-b p-2 text-xs ${weekend ? 'text-center' : ''} ${day === today ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
                  title={format.format(date)}
                  aria-current={day === today ? 'date' : undefined}
                >
                  {weekend ? (
                    <>
                      <span className="sr-only">{format.format(date)}</span>
                      <span aria-hidden>{weekendFormat.format(date)}</span>
                    </>
                  ) : (
                    format.format(date)
                  )}
                </div>
              ))}
              {[...lanes].map(([id, group]) => {
                const cardKey = (item: (typeof group)[number]) =>
                  'endDate' in item ? `event-${item.id}-${item.startDate}` : `issue-${item.id}`;
                const heightOf = (item: (typeof group)[number]) => heights.get(cardKey(item)) ?? 40;
                const rows = stackPlannerItems(group, from, to, heightOf);
                const contentHeight = rows.reduce(
                  (max, { item, top }) => Math.max(max, top + heightOf(item)),
                  0,
                );
                return (
                  <div
                    key={id}
                    data-planner-lane={id === holidaysLane ? undefined : id}
                    className="relative col-span-full grid grid-cols-subgrid border-b"
                    style={{ minHeight: `calc(${contentHeight}px + 2.75rem)` }}
                  >
                    <div
                      data-planner-person
                      className="sticky start-0 z-10 truncate border-e bg-background p-2 text-sm font-medium"
                      style={{ gridColumn: 1, gridRow: 1 }}
                    >
                      <div className="flex items-center gap-2">
                        {id && id !== holidaysLane && (
                          <Avatar
                            name={people.get(id) ?? ''}
                            image={avatars.get(id)}
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate">{people.get(id)}</span>
                      </div>
                      {id !== holidaysLane && (
                        <span className="text-xs font-normal text-muted-foreground">
                          {t('issues', {
                            count: group.filter((item) => !('endDate' in item) && !('busy' in item))
                              .length,
                          })}
                        </span>
                      )}
                    </div>
                    {dayColumns.map(({ day, date, weekend }, index) => (
                      <button
                        key={day}
                        type="button"
                        disabled={
                          id === holidaysLane ||
                          (!projectsForCreation(id).length && !canCreateLaneEvent(id))
                        }
                        aria-label={t('createOnDay', {
                          person: people.get(id) ?? t('unassigned'),
                          day: format.format(date),
                        })}
                        className={`group flex items-end justify-center border-e p-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary enabled:hover:bg-accent ${dragTarget?.day === day && dragTarget.assignee === (id || null) ? 'bg-primary/20 ring-1 ring-primary ring-inset' : day === today ? 'bg-sky-100/70 dark:bg-sky-950/60' : weekend ? 'bg-muted/60' : ''}`}
                        style={{ gridColumn: index + 2, gridRow: 1 }}
                        onClick={() => setDraft({ day, assigneeUserId: id || null })}
                      >
                        <Plus className="size-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:hidden" />
                      </button>
                    ))}
                    {rows.map(({ item, start, end, top }) => (
                      <div
                        key={cardKey(item)}
                        data-planner-card={cardKey(item)}
                        ref={measureCard}
                        className="absolute inset-x-0.5 z-[1] min-w-0"
                        style={{
                          gridColumn: `${plannerDayCount(from, start) + 1} / span ${plannerDayCount(start, end)}`,
                          top: top + 2,
                        }}
                      >
                        {'busy' in item ? (
                          <div className="rounded border border-dashed bg-muted p-1 text-xs">
                            {t('busy')}
                          </div>
                        ) : 'endDate' in item ? (
                          <PlannerEventCard
                            event={item}
                            onEdit={
                              session && item.canEdit
                                ? () =>
                                    setEventDraft({
                                      day: item.startDate,
                                      userId: item.userId ?? session.user.id,
                                      event: item,
                                    })
                                : undefined
                            }
                          />
                        ) : (
                          card(
                            item,
                            false,
                            start !== (item.startDate ?? item.dueDate),
                            end !== (item.dueDate ?? item.startDate),
                          )
                        )}
                      </div>
                    ))}
                    {dragTarget?.assignee === (id || null) &&
                      preview?.schedule?.startDate &&
                      preview.schedule.dueDate &&
                      (() => {
                        const start =
                          preview.schedule.startDate < from ? from : preview.schedule.startDate;
                        const end = preview.schedule.dueDate > to ? to : preview.schedule.dueDate;
                        return (
                          start <= end && (
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0.5 bottom-0.5 z-[2] h-10 rounded border-2 border-dashed border-primary bg-primary/15"
                              style={{
                                gridColumn: `${plannerDayCount(from, start) + 1} / span ${plannerDayCount(start, end)}`,
                              }}
                            />
                          )
                        );
                      })()}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {preview && (
        <div className="pointer-events-none fixed inset-x-3 bottom-3 z-40 mx-auto flex w-fit flex-wrap items-center gap-2 rounded-md border bg-popover p-2 text-sm shadow-md sm:start-4 sm:end-auto">
          <span className="pointer-events-none" role="status">
            {preview.schedule
              ? `${preview.issue.identifier} · ${preview.schedule.assigneeUserId ? (people.get(preview.schedule.assigneeUserId) ?? preview.issue.assigneeName ?? '') : t('unassigned')}${preview.schedule.startDate ? ` · ${preview.schedule.startDate} → ${preview.schedule.dueDate}` : ''}`
              : t('chooseDrop')}
          </span>
          {(preview.issue.startDate || preview.issue.dueDate || preview.issue.assigneeId) && (
            <>
              {(preview.issue.startDate || preview.issue.dueDate) && (
                <span
                  data-planner-zone="unschedule"
                  className={`pointer-events-auto rounded-md border border-dashed p-2 ${preview.target === 'unschedule' ? 'border-primary bg-primary/15' : ''}`}
                >
                  {t('unschedule')}
                </span>
              )}
              {canViewAll && (
                <span
                  data-planner-zone="clear"
                  className={`pointer-events-auto rounded-md border border-dashed p-2 ${preview.target === 'clear' ? 'border-primary bg-primary/15' : ''}`}
                >
                  {t('clearSchedule')}
                </span>
              )}
            </>
          )}
        </div>
      )}
      {editing && (
        <PlannerScheduleDialog
          item={editing}
          people={assignees.filter((person) => targetAllowed(editing, person.id))}
          canUnassign={canViewAll}
          onClose={() => setEditing(undefined)}
          onSave={(next) => save(editing, next)}
        />
      )}
      {eventDraft && session && (
        <PlannerEventDialog
          workspaceId={workspaceId}
          teams={teams}
          teamId={assignee ? undefined : selectedTeamId}
          {...eventDraft}
          people={canViewAll ? plannerEvents.data?.people : undefined}
          onClose={() => setEventDraft(undefined)}
        />
      )}
      {draft && session && (
        <PlannerCreate
          projects={projectsForCreation(draft.assigneeUserId)}
          defaults={{
            startDate: draft.day,
            dueDate: draft.day,
            assigneeUserId: draft.assigneeUserId,
          }}
          onNewEvent={(type) => openNewEvent(type, draft.day, draft.assigneeUserId)}
          onClose={() => setDraft(null)}
          onCreated={() => {
            setDraft(null);
            void qc.invalidateQueries({ queryKey: reportKey });
          }}
        />
      )}
    </section>
  );

  function canCreateLaneEvent(id: string) {
    return (
      !!id &&
      (id === session?.user.id ||
        (canViewAll && !!plannerEvents.data?.people.some(({ userId }) => userId === id)))
    );
  }

  function openNewEvent(
    initialType: PlannerEventInput['type'],
    day: string,
    assigneeId?: string | null,
  ) {
    if (!session) return;
    setDraft(null);
    setEventDraft({
      day,
      initialType,
      userId: assigneeId && canCreateLaneEvent(assigneeId) ? assigneeId : session.user.id,
    });
  }

  async function exportIssues() {
    if (exportPending.current) return;
    exportPending.current = true;
    setExporting(true);
    try {
      const blob = await downloadPlanner(workspaceId, {
        from,
        to,
        ...filters,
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
  function card(
    item: PlannerIssue,
    fromSidebar: boolean,
    clippedStart?: boolean,
    clippedEnd?: boolean,
  ) {
    const editable = canEdit(item) && !pending;
    return (
      <PlannerCard
        item={item}
        workspaceSlug={workspaceSlug}
        compact={fromSidebar}
        color={overrides[item.id]}
        onColor={(color) => saveColor(item.id, color)}
        clippedStart={clippedStart}
        clippedEnd={clippedEnd}
        selected={selected === item.id}
        onSelect={() => setSelected(item.id)}
        dragging={preview?.issue.id === item.id}
        onEdit={editable ? () => setEditing(item) : undefined}
        onPointer={editable ? (event, mode) => begin(event, item, mode, fromSidebar) : undefined}
      />
    );
  }
}
