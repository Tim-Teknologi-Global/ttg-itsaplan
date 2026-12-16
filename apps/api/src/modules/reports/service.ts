import { db, issue, issueWorklog, project, team, user } from '@repo/db';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { isMcpRequest, boundProjectIds } from '#shared/mcp-request';
import { paginate } from '#shared/pagination';
import { projectRefSql } from '#modules/teams/ref';
import { listProjects } from '#modules/projects/service';

type TimesheetItem = {
  userId: string;
  userName: string;
  issueId: number;
  projectRef: string;
  sequenceNumber: number;
  title: string;
  days: Record<string, number>;
  totalMinutes: number;
};
type AuthorTotal = {
  userId: string;
  userName: string;
  days: Record<string, number>;
  totalMinutes: number;
};

export function validateRange(from: string, to: string) {
  const valid = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const timestamp = Date.parse(`${value}T00:00:00Z`);
    return !Number.isNaN(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
  };
  if (!valid(from) || !valid(to) || from > to) throw new HttpError(400, 'Invalid date range');
}

export async function scopedProjects(workspaceId: number, headers: Headers, selfUserId?: string) {
  const bound = boundProjectIds(headers);
  if (selfUserId) {
    const projects = await listProjects(selfUserId, {
      workspaceId,
      mcpOnly: isMcpRequest(headers),
      ids: bound ?? undefined,
      withPermissions: true,
    });
    return projects.filter(({ permissions }) => permissions?.work_items.read).map(({ id }) => id);
  }
  const conditions = [eq(team.workspaceId, workspaceId)];
  if (isMcpRequest(headers))
    conditions.push(eq(team.mcpEnabled, true), eq(project.mcpEnabled, true));
  if (bound) conditions.push(inArray(project.id, bound));
  const projects = await db
    .select({ id: project.id })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(...conditions));
  return projects.map(({ id }) => id);
}

export async function listTimesheet(
  workspaceId: number,
  headers: Headers,
  query: { from: string; to: string; userId?: string; page?: number; pageSize?: number },
  selfUserId?: string,
) {
  validateRange(query.from, query.to);
  const ids = await scopedProjects(workspaceId, headers, selfUserId);
  const predicates = [gte(issueWorklog.spentOn, query.from), lte(issueWorklog.spentOn, query.to)];
  const userId = selfUserId ?? query.userId;
  if (userId) predicates.push(eq(issueWorklog.userId, userId));
  predicates.push(ids.length ? inArray(issue.projectId, ids) : sql`false`);
  const base = and(...predicates);
  const groupByIssue = db
    .select({
      userId: user.id,
      userName: user.name,
      issueId: issue.id,
      projectRef: projectRefSql,
      sequenceNumber: issue.sequenceNumber,
      title: issue.title,
    })
    .from(issueWorklog)
    .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(user, eq(user.id, issueWorklog.userId))
    .where(base)
    .groupBy(
      user.id,
      user.name,
      issue.id,
      project.key,
      team.id,
      team.slug,
      issue.sequenceNumber,
      issue.title,
    );
  const page = await paginate(query, async ({ limit, offset }) => {
    const [groups, count] = await Promise.all([
      groupByIssue
        .orderBy(
          asc(user.name),
          asc(user.id),
          asc(project.key),
          asc(issue.sequenceNumber),
          asc(issue.id),
        )
        .limit(limit)
        .offset(offset),
      db
        .select({ total: sql<number>`count(DISTINCT (${issueWorklog.userId}, ${issue.id}))::int` })
        .from(issueWorklog)
        .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
        .where(base),
    ]);
    const dailyRows = groups.length
      ? await db
          .select({
            userId: user.id,
            userName: user.name,
            issueId: issue.id,
            projectRef: projectRefSql,
            sequenceNumber: issue.sequenceNumber,
            title: issue.title,
            day: issueWorklog.spentOn,
            minutes: sql<string>`sum(${issueWorklog.minutes}::bigint)::text`,
          })
          .from(issueWorklog)
          .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
          .innerJoin(project, eq(project.id, issue.projectId))
          .innerJoin(team, eq(team.id, project.teamId))
          .innerJoin(user, eq(user.id, issueWorklog.userId))
          .where(
            and(
              base,
              inArray(
                issue.id,
                groups.map(({ issueId }) => issueId),
              ),
            ),
          )
          .groupBy(
            user.id,
            user.name,
            issue.id,
            project.key,
            team.id,
            team.slug,
            issue.sequenceNumber,
            issue.title,
            issueWorklog.spentOn,
          )
          .orderBy(
            asc(user.name),
            asc(user.id),
            asc(project.key),
            asc(issue.sequenceNumber),
            asc(issue.id),
            asc(issueWorklog.spentOn),
          )
      : [];
    const records = new Map<string, TimesheetItem>();
    for (const row of dailyRows) {
      const key = `${row.userId}:${row.issueId}`;
      const item = records.get(key) ?? {
        userId: row.userId,
        userName: row.userName,
        issueId: row.issueId,
        projectRef: row.projectRef,
        sequenceNumber: row.sequenceNumber,
        title: row.title,
        days: {},
        totalMinutes: 0,
      };
      const minutes = Number(row.minutes);
      const dayTotal = item.days[row.day] ?? 0;
      if (
        !Number.isSafeInteger(minutes) ||
        !Number.isSafeInteger(dayTotal + minutes) ||
        !Number.isSafeInteger(item.totalMinutes + minutes)
      )
        throw new HttpError(500, 'Timesheet total exceeds safe integer range');
      item.days[row.day] = dayTotal + minutes;
      item.totalMinutes += minutes;
      records.set(key, item);
    }
    return {
      items: groups.map((group) => records.get(`${group.userId}:${group.issueId}`)!),
      total: count[0]?.total ?? 0,
    };
  });

  const allRows = await db
    .select({
      userId: user.id,
      userName: user.name,
      day: issueWorklog.spentOn,
      minutes: sql<string>`sum(${issueWorklog.minutes}::bigint)::text`,
    })
    .from(issueWorklog)
    .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
    .innerJoin(user, eq(user.id, issueWorklog.userId))
    .where(base)
    .groupBy(user.id, user.name, issueWorklog.spentOn);
  const authors = new Map<string, AuthorTotal>();
  const days: Record<string, number> = {};
  let totalMinutes = 0;
  for (const row of allRows) {
    const minutes = Number(row.minutes);
    const author = authors.get(row.userId) ?? {
      userId: row.userId,
      userName: row.userName,
      days: {},
      totalMinutes: 0,
    };
    const authorDay = author.days[row.day] ?? 0;
    const dayTotal = days[row.day] ?? 0;
    if (
      !Number.isSafeInteger(minutes) ||
      !Number.isSafeInteger(authorDay + minutes) ||
      !Number.isSafeInteger(dayTotal + minutes) ||
      !Number.isSafeInteger(totalMinutes + minutes) ||
      !Number.isSafeInteger(author.totalMinutes + minutes)
    )
      throw new HttpError(500, 'Timesheet total exceeds safe integer range');
    author.days[row.day] = authorDay + minutes;
    author.totalMinutes += minutes;
    days[row.day] = dayTotal + minutes;
    totalMinutes += minutes;
    authors.set(row.userId, author);
  }
  return {
    ...page,
    from: query.from,
    to: query.to,
    projectIds: ids,
    authors: [...authors.values()],
    days,
    totalMinutes,
  };
}

export async function listAuthors(
  workspaceId: number,
  headers: Headers,
  range: { from: string; to: string },
  selfUserId?: string,
) {
  validateRange(range.from, range.to);
  const ids = await scopedProjects(workspaceId, headers, selfUserId);
  if (!ids.length) return [];
  return db
    .selectDistinct({ userId: user.id, userName: user.name })
    .from(issueWorklog)
    .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(user, eq(user.id, issueWorklog.userId))
    .where(
      and(
        inArray(issue.projectId, ids),
        gte(issueWorklog.spentOn, range.from),
        lte(issueWorklog.spentOn, range.to),
        selfUserId ? eq(issueWorklog.userId, selfUserId) : undefined,
      ),
    )
    .orderBy(asc(user.name), asc(user.id));
}
