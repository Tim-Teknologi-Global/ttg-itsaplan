import { db, initiative, issue, issueWorklog, project, team, user, cycle } from '@repo/db';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { SelectedFields } from 'drizzle-orm/pg-core';
import { HttpError } from '#shared/lib';
import { DEFAULT_PAGE_SIZE } from '#shared/pagination';
import { projectRefSql } from '#modules/teams/ref';
import { scopedProjects, validateRange } from './service';

export type WorklogFilters = {
  from: string;
  to: string;
  userId?: string;
  userIds?: string;
  teamIds?: string;
  projectIds?: string;
  initiativeIds?: string;
  issueIds?: string;
  cycleIds?: string;
  weekdaysOnly?: 'true';
};
const dimensions = {
  user: [user.id, user.name],
  team: [team.id, team.name],
  project: [project.id, project.name],
  initiative: [initiative.id, initiative.title],
  issue: [
    issue.id,
    sql<string>`${project.key} || '-' || ${issue.sequenceNumber} || ' · ' || ${issue.title}`,
  ],
} as const;
type Dimension = keyof typeof dimensions;
const strings = (value?: string) => (value ? [...new Set(value.split(','))] : []);
function numbers(value?: string) {
  return strings(value).map((id) => {
    const number = Number(id);
    if (!/^\d+$/.test(id) || number < 1 || number > 2_147_483_647)
      throw new HttpError(400, 'Invalid report filter');
    return number;
  });
}

async function scope(
  workspaceId: number,
  headers: Headers,
  filters: WorklogFilters,
  self?: string,
) {
  validateRange(filters.from, filters.to);
  const projectIds = await scopedProjects(workspaceId, headers, self);
  const projects = numbers(filters.projectIds);
  const teams = numbers(filters.teamIds);
  const issues = numbers(filters.issueIds);
  const initiativeValues = strings(filters.initiativeIds);
  const initiatives = numbers(initiativeValues.filter((id) => id !== 'none').join(','));
  const cycleValues = strings(filters.cycleIds);
  const cycles = numbers(cycleValues.filter((id) => id !== 'none').join(','));
  const users = self ? [self] : filters.userId ? [filters.userId] : strings(filters.userIds);
  const where = and(
    projectIds.length ? inArray(issue.projectId, projectIds) : sql`false`,
    gte(issueWorklog.spentOn, filters.from),
    lte(issueWorklog.spentOn, filters.to),
    projects.length ? inArray(project.id, projects) : undefined,
    teams.length ? inArray(team.id, teams) : undefined,
    issues.length ? inArray(issue.id, issues) : undefined,
    or(
      cycles.length ? inArray(issue.cycleId, cycles) : undefined,
      cycleValues.includes('none') ? isNull(issue.cycleId) : undefined,
    ),
    users.length ? inArray(issueWorklog.userId, users) : undefined,
    or(
      initiatives.length ? inArray(issue.initiativeId, initiatives) : undefined,
      initiativeValues.includes('none') ? isNull(issue.initiativeId) : undefined,
    ),
    filters.weekdaysOnly === 'true'
      ? sql`extract(isodow from ${issueWorklog.spentOn}) < 6`
      : undefined,
  );
  return { where, projectIds };
}

function worklogs<T extends SelectedFields>(columns: T) {
  return db
    .select({ ...columns, reportMarker: sql<number>`1`.as('report_marker') })
    .from(issueWorklog)
    .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(user, eq(user.id, issueWorklog.userId))
    .leftJoin(initiative, eq(initiative.id, issue.initiativeId));
}

const entry = {
  id: issueWorklog.id,
  userId: user.id,
  userName: user.name,
  teamId: team.id,
  teamName: team.name,
  projectId: project.id,
  projectName: project.name,
  projectKey: project.key,
  initiativeId: initiative.id,
  initiativeName: initiative.title,
  issueId: issue.id,
  projectRef: projectRefSql,
  sequenceNumber: issue.sequenceNumber,
  title: issue.title,
  spentOn: issueWorklog.spentOn,
  minutes: issueWorklog.minutes,
  note: issueWorklog.note,
};
const sum = sql<number>`coalesce(sum(${issueWorklog.minutes}), 0)`.mapWith(Number);
const count = sql<number>`count(*)`.mapWith(Number);
const sorts = {
  date: issueWorklog.spentOn,
  hours: issueWorklog.minutes,
  user: user.name,
  project: project.name,
  issue: issue.title,
};

function groupsFor(value: string) {
  const keys = value ? value.split(',') : [];
  if (
    keys.length > 3 ||
    new Set(keys).size !== keys.length ||
    keys.some((key) => !Object.hasOwn(dimensions, key))
  )
    throw new HttpError(400, 'Invalid report grouping');
  return keys.map((key) => dimensions[key as Dimension]);
}

export async function exportEntries(
  workspaceId: number,
  headers: Headers,
  filters: WorklogFilters,
  limit: number,
  self?: string,
) {
  const { where } = await scope(workspaceId, headers, filters, self);
  return worklogs(entry)
    .where(where)
    .orderBy(asc(user.name), asc(user.id), asc(issueWorklog.spentOn), asc(issueWorklog.id))
    .limit(limit);
}

export async function reportEntries(
  workspaceId: number,
  headers: Headers,
  query: WorklogFilters & {
    page?: number;
    pageSize?: number;
    all?: 'true';
    sort?: keyof typeof sorts;
    direction?: 'asc' | 'desc';
    grouping?: string;
  },
  self?: string,
) {
  const { where, projectIds } = await scope(workspaceId, headers, query, self);
  const dimensions = groupsFor(query.grouping ?? '');
  const order = query.direction === 'desc' ? desc : asc;
  const [totals, groups] = await Promise.all([
    worklogs({ total: count, totalMinutes: sum }).where(where),
    dimensions.length ? aggregate(where, dimensions) : [],
  ]);
  const [total] = totals;
  const page = query.all ? 1 : (query.page ?? 1);
  const pageSize = query.all ? (total?.total ?? 0) : (query.pageSize ?? DEFAULT_PAGE_SIZE);
  const rows = worklogs(entry)
    .where(where)
    .orderBy(
      ...dimensions.flatMap(([id, label]) => [asc(label), asc(id)]),
      order(sorts[query.sort ?? 'date']),
      asc(issueWorklog.id),
    );
  const items = (await (query.all ? rows : rows.limit(pageSize).offset((page - 1) * pageSize))).map(
    ({ reportMarker: _marker, ...row }) => row,
  );
  return {
    items,
    page,
    pageSize,
    total: total?.total ?? 0,
    groups,
    totalMinutes: total?.totalMinutes ?? 0,
    projectIds,
  };
}

type Group = { id: string; label: string; projectRef?: string; sequenceNumber?: number };
const option = (id: SQL, name: SQL, extra = sql``) =>
  sql<Group>`jsonb_build_object('id', coalesce(${id}::text, 'none'), 'label', coalesce(${name}, '')${extra})`;
export async function reportOptions(
  workspaceId: number,
  headers: Headers,
  filters: WorklogFilters,
  self?: string,
) {
  const { where } = await scope(workspaceId, headers, filters, self);
  async function options([id, name]: (typeof dimensions)[Dimension]) {
    const rows = await worklogs({ value: option(sql`${id}`, sql`${name}`) })
      .where(where)
      .groupBy(id, name)
      .orderBy(asc(name), asc(id));
    return rows.map(({ value }) => value);
  }
  const [users, teams, projects, initiatives, issues, cycles] = await Promise.all([
    self ? [] : options(dimensions.user),
    options(dimensions.team),
    options(dimensions.project),
    options(dimensions.initiative),
    options(dimensions.issue),
    worklogs({
      id: sql<string>`${cycle.id}::text`,
      label: sql<string>`coalesce(case when ${cycle.teamId} is null then ${project.key} end, ${team.name}) || ' · ' || ${cycle.name}`,
      teamId: team.id,
      projectId: project.id,
    })
      .innerJoin(cycle, eq(cycle.id, issue.cycleId))
      .where(where)
      .groupBy(cycle.id, project.id, team.id)
      .orderBy(asc(project.key), asc(cycle.name), asc(cycle.id))
      .then((rows) => rows.map(({ reportMarker: _marker, ...row }) => row)),
  ]);
  return { users, teams, projects, initiatives, issues, cycles };
}

type Groups = ReturnType<typeof groupsFor>;
const groupPath = (groups: Groups) =>
  sql<Group[]>`jsonb_build_array(${sql.join(
    groups.map(([id, name]) =>
      option(
        sql`${id}`,
        sql`${name}`,
        id === issue.id
          ? sql`, 'projectRef', ${projectRefSql}, 'sequenceNumber', ${issue.sequenceNumber}`
          : undefined,
      ),
    ),
    sql`, `,
  )})`;
const groupColumns = (groups: Groups) =>
  groups.flatMap(([id, label]) =>
    id === issue.id
      ? [sql`${id}`, sql`${label}`, projectRefSql, sql`${issue.sequenceNumber}`]
      : [sql`${id}`, sql`${label}`],
  );
const ordered = (groups: Groups) => groups.flatMap(([id, name]) => [asc(name), asc(id)]);

async function aggregate(where: SQL | undefined, groups: Groups) {
  const rows = await worklogs({ groups: groupPath(groups), totalMinutes: sum, count })
    .where(where)
    .groupBy(...groupColumns(groups))
    .orderBy(...ordered(groups));
  return rows.map(({ reportMarker: _marker, ...row }) => row);
}

export async function reportTimeline(
  workspaceId: number,
  headers: Headers,
  query: WorklogFilters & {
    page?: number;
    pageSize?: number;
    grouping?: string;
    all?: 'true';
    bucket?: 'day' | 'week' | 'month';
  },
  self?: string,
  forExport = false,
) {
  const { where, projectIds } = await scope(workspaceId, headers, query, self);
  const groups = groupsFor(query.grouping ?? 'user,issue');
  const keys = groupColumns(groups);
  const unit = { day: sql`'day'`, week: sql`'week'`, month: sql`'month'` }[query.bucket ?? 'day'];
  const bucket = sql<string>`date_trunc(${unit}, ${issueWorklog.spentOn}::timestamp)::date::text`;
  const rows = worklogs({
    groups: groupPath(groups).as('groups'),
    day: bucket.as('day'),
    minutes: sum.as('minutes'),
  }).where(where);
  const daily = db.$with('report_daily').as(rows.groupBy(...keys, bucket));
  const byDay = async (prefix: Groups) => {
    const columns = groupColumns(prefix);
    const data = await worklogs({ groups: groupPath(prefix), day: bucket, minutes: sum })
      .where(where)
      .groupBy(...columns, bucket);
    return data;
  };
  const pageNo = query.all ? 1 : (query.page ?? 1);
  const size = forExport ? 1_048_576 : (query.pageSize ?? 25);
  const paths = worklogs({ path: groupPath(groups).as('path') }).where(where);
  const selected = db.$with('report_page').as(
    keys.length
      ? paths
          .groupBy(...keys)
          .orderBy(...ordered(groups))
          .limit(size)
          .offset((pageNo - 1) * size)
      : paths.limit(pageNo === 1 ? 1 : 0),
  );
  const groupCount = keys.length
    ? db.select({ total: count }).from(
        worklogs({ path: groupPath(groups).as('path') })
          .where(where)
          .groupBy(...keys)
          .as('report_groups'),
      )
    : worklogs({ total: sql<number>`least(count(*), 1)`.mapWith(Number) }).where(where);
  const [leaves, totals, counts] = await Promise.all([
    query.all
      ? byDay(groups)
      : db
          .with(daily, selected)
          .select({ groups: daily.groups, day: daily.day, minutes: daily.minutes })
          .from(daily)
          .innerJoin(selected, eq(daily.groups, selected.path)),
    byDay([]),
    query.all ? [] : groupCount,
  ]);
  const items = fold(leaves).sort((a, b) => {
    for (const [index, group] of a.groups.entries()) {
      const other = b.groups[index]!;
      const order = group.label.localeCompare(other.label) || group.id.localeCompare(other.id);
      if (order) return order;
    }
    return 0;
  });
  const subtotals = (
    await Promise.all(
      groups.slice(1).map(async (_, index) => {
        const length = index + 1;
        const visible = new Set(items.map(({ groups }) => pathKey(groups.slice(0, length))));
        return fold(await byDay(groups.slice(0, length))).filter((row) =>
          visible.has(pathKey(row.groups)),
        );
      }),
    )
  ).flat();
  const total = fold(totals)[0];
  return {
    items,
    total: counts[0]?.total ?? items.length,
    page: pageNo,
    pageSize: query.all ? items.length : size,
    projectIds,
    groups: subtotals,
    totalMinutes: total?.totalMinutes ?? 0,
    days: total?.days ?? {},
  };
}

const pathKey = (groups: Group[]) => JSON.stringify(groups.map(({ id }) => id));

function fold(rows: { groups: Group[]; day: string; minutes: number }[]) {
  const items = new Map<
    string,
    { groups: (typeof rows)[number]['groups']; days: Record<string, number>; totalMinutes: number }
  >();
  for (const { groups, day, minutes } of rows) {
    const key = pathKey(groups);
    const item = items.get(key) ?? { groups, days: {}, totalMinutes: 0 };
    item.days[day] = minutes;
    item.totalMinutes += minutes;
    items.set(key, item);
  }
  return [...items.values()];
}
