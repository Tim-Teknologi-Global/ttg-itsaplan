import { isAccountDeactivated } from '@repo/auth';
import { db, issue, issueType, project, projectColumn, projectMember, team, user } from '@repo/db';
import { and, asc, count, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import { listProjects } from '#modules/projects/service';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { projectRefSql } from '#modules/teams/ref';
import { getIssues } from '#modules/issues/service';
import { issuesWorkbook } from '#modules/issues/export';
import { plannerRoster, plannerTeams } from './planner-access';
import { HttpError } from '#shared/lib';
import { validateRange } from './service';

function plannerRows() {
  return db
    .select({
      id: issue.id,
      projectId: issue.projectId,
      projectRef: projectRefSql,
      projectName: project.name,
      identifier: sql<string>`${project.key} || '-' || ${issue.sequenceNumber}::text`,
      sequenceNumber: issue.sequenceNumber,
      title: issue.title,
      assigneeId: issue.assigneeUserId,
      assigneeName: user.name,
      status: projectColumn.name,
      stateType: projectColumn.stateType,
      stateColor: projectColumn.color,
      typeColor: issueType.color,
      typeName: issueType.name,
      priority: issue.priority,
      typeIcon: issueType.icon,
      completed: sql<boolean>`${projectColumn.stateType} = 'completed'`,
      startDate: sql<string | null>`${issue.startDate}::text`,
      dueDate: sql<string | null>`${issue.dueDate}::text`,
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(issueType, eq(issueType.id, issue.typeId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId));
}

async function plannerScope(
  workspaceId: number,
  userId: string,
  headers: Headers,
  query: { teamId?: number; assigneeIds?: string },
) {
  const restricted = isMcpRequest(headers) || !!boundProjectIds(headers);
  const { teamId } = query;
  const ids = query.assigneeIds?.split(',').filter(Boolean);
  const across = teamId === undefined && !!ids?.length;
  const expanded = !restricted && (teamId !== undefined || across);
  const teams = expanded ? await plannerTeams(workspaceId, userId, teamId) : [];
  const roster = expanded ? await plannerRoster(teams, across ? ids : undefined) : [];
  if (
    across &&
    expanded &&
    ids.some((id) => id !== '__unassigned' && !roster.some((person) => person.id === id))
  )
    throw new HttpError(403, 'Assignee team access required');
  const projects = await listProjects(userId, {
    workspaceId,
    teamId,
    withPermissions: true,
    mcpOnly: isMcpRequest(headers),
    ids: boundProjectIds(headers) ?? undefined,
  });
  return { projects, roster, expanded, teams };
}

export async function plannerDiscovery(
  workspaceId: number,
  userId: string,
  headers: Headers,
  query: {
    teamId?: number;
    q?: string;
    projectIds?: string;
    assigneeIds?: string;
    schedule?: 'scheduled' | 'unscheduled';
    page?: number;
    pageSize?: number;
  },
  selfUserId?: string,
) {
  const { projects, expanded } = await plannerScope(workspaceId, userId, headers, query);
  const readableIds = projects.filter((p) => p.permissions?.work_items.read).map((p) => p.id);
  const selected = query.projectIds?.split(',');
  const projectIds = selected
    ? readableIds.filter((id) => selected.includes(String(id)))
    : readableIds;
  const assigneeIds = query.assigneeIds?.split(',').filter(Boolean);
  const assigned = assigneeIds?.filter((id) => id !== '__unassigned') ?? [];
  const pattern = query.q ? `%${query.q.replace(/[\\%_]/g, '\\$&')}%` : undefined;
  const invalidDates = sql`${issue.dueDate} < ${issue.startDate}`;
  const where = and(
    inArray(issue.projectId, projectIds.length ? projectIds : [-1]),
    isNull(issue.archivedAt),
    selfUserId && !expanded ? eq(issue.assigneeUserId, selfUserId) : undefined,
    assigneeIds?.length
      ? or(
          assigned.length ? inArray(issue.assigneeUserId, assigned) : undefined,
          assigneeIds.includes('__unassigned') ? isNull(issue.assigneeUserId) : undefined,
        )
      : undefined,
    query.schedule === 'scheduled'
      ? and(
          or(sql`${issue.startDate} is not null`, sql`${issue.dueDate} is not null`),
          sql`not coalesce(${invalidDates}, false)`,
        )
      : undefined,
    query.schedule === 'unscheduled'
      ? or(and(isNull(issue.startDate), isNull(issue.dueDate)), invalidDates)
      : undefined,
    pattern
      ? sql`(${issue.title} ilike ${pattern} or (${project.key} || '-' || ${issue.sequenceNumber}::text) ilike ${pattern})`
      : undefined,
  );
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 50;
  const [total] = await db
    .select({ value: count() })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(where);
  const items = await plannerRows()
    .where(where)
    .orderBy(asc(project.name), asc(project.id), asc(issue.sequenceNumber))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items, total: total?.value ?? 0, page, pageSize };
}

export async function plannerExport(
  workspaceId: number,
  userId: string,
  headers: Headers,
  query: {
    from: string;
    to: string;
    projectId?: number;
    assignee?: string;
    teamId?: number;
    q?: string;
    projectIds?: string;
    assigneeIds?: string;
  },
  selfUserId?: string,
) {
  const { items } = await plannerIssues(workspaceId, userId, headers, query, selfUserId, false);
  const term = query.q?.trim().toLowerCase() ?? '';
  const projects = query.projectIds?.split(',');
  const assignees = query.assigneeIds?.split(',');
  const matched = items.filter(
    (item) =>
      (query.projectId === undefined || query.projectId === item.projectId) &&
      (!projects || projects.includes(String(item.projectId))) &&
      (!assignees || assignees.includes(item.assigneeId ?? '__unassigned')) &&
      (!query.assignee || query.assignee === (item.assigneeId ?? '__unassigned')) &&
      `${item.identifier} ${item.title}`.toLowerCase().includes(term),
  );
  const rows = [] as Awaited<ReturnType<typeof getIssues>>;
  for (let i = 0; i < matched.length; i += 100) {
    const batch = matched.slice(i, i + 100);
    const byId = new Map((await getIssues(batch.map(({ id }) => id))).map((row) => [row.id, row]));
    for (const item of batch) {
      const row = byId.get(item.id);
      if (row && row.projectId === item.projectId && row.assigneeUserId === item.assigneeId)
        rows.push(row);
    }
  }
  return issuesWorkbook(rows);
}

export async function plannerIssues(
  workspaceId: number,
  userId: string,
  headers: Headers,
  query: { from: string; to: string; teamId?: number; assigneeIds?: string },
  selfUserId?: string,
  includeAssignees = true,
) {
  const { from, to } = query;
  validateRange(from, to);
  const { projects, roster, expanded, teams } = await plannerScope(
    workspaceId,
    userId,
    headers,
    query,
  );
  const selected = query.assigneeIds?.split(',').filter(Boolean);
  const readable = projects.filter((p) => p.permissions?.work_items.read);
  const projectIds = readable.map((p) => p.id);
  const items = projectIds.length
    ? await plannerRows()
        .where(
          and(
            inArray(issue.projectId, projectIds),
            isNull(issue.archivedAt),
            selfUserId && !expanded ? eq(issue.assigneeUserId, selfUserId) : undefined,
            selected?.length
              ? or(
                  inArray(issue.assigneeUserId, selected),
                  selected.includes('__unassigned') ? isNull(issue.assigneeUserId) : undefined,
                )
              : undefined,
            or(
              and(isNull(issue.startDate), isNull(issue.dueDate)),
              sql`${issue.dueDate} < ${issue.startDate}`,
              and(
                sql`coalesce(${issue.startDate}, ${issue.dueDate}) <= ${to}::date`,
                sql`coalesce(${issue.dueDate}, ${issue.startDate}) >= ${from}::date`,
              ),
            ),
          ),
        )
        .orderBy(asc(project.name), asc(project.id), asc(issue.sequenceNumber))
    : [];
  const people = new Map<
    string,
    {
      id: string;
      name: string;
      image: string | null;
      projectIds: number[];
      assignableProjectIds: number[];
    }
  >();
  if (includeAssignees)
    for (const { id, name, image } of roster)
      people.set(id, { id, name, image, projectIds: [], assignableProjectIds: [] });
  if (includeAssignees && projectIds.length) {
    const memberships = await db
      .select({
        id: user.id,
        name: user.name,
        active: user.active,
        image: user.image,
        projectId: projectMember.projectId,
      })
      .from(projectMember)
      .innerJoin(user, eq(user.id, projectMember.userId))
      .where(
        and(
          inArray(projectMember.projectId, projectIds),
          expanded
            ? inArray(user.id, [...people.keys()])
            : selfUserId
              ? eq(user.id, selfUserId)
              : undefined,
        ),
      );
    for (const member of memberships) {
      if (isAccountDeactivated(member)) continue;
      const person = people.get(member.id) ?? {
        id: member.id,
        name: member.name,
        image: member.image,
        projectIds: [],
        assignableProjectIds: [],
      };
      person.projectIds.push(member.projectId);
      person.assignableProjectIds.push(member.projectId);
      people.set(person.id, person);
    }
    for (const item of items) {
      if (!item.assigneeId || !item.assigneeName) continue;
      const person = people.get(item.assigneeId) ?? {
        id: item.assigneeId,
        name: item.assigneeName,
        image: null,
        projectIds: [],
        assignableProjectIds: [],
      };
      if (!person.projectIds.includes(item.projectId)) person.projectIds.push(item.projectId);
      people.set(person.id, person);
    }
  }
  const busy =
    includeAssignees && expanded && roster.length
      ? await db
          .selectDistinct({
            assigneeId: sql<string>`${issue.assigneeUserId}`,
            startDate: sql<string>`greatest(coalesce(${issue.startDate},${issue.dueDate}),${from}::date)::text`,
            dueDate: sql<string>`least(coalesce(${issue.dueDate},${issue.startDate}),${to}::date)::text`,
          })
          .from(issue)
          .innerJoin(project, eq(project.id, issue.projectId))
          .where(
            and(
              inArray(project.teamId, teams),
              notInArray(issue.projectId, projectIds),
              isNull(project.archivedAt),
              isNull(issue.archivedAt),
              inArray(
                issue.assigneeUserId,
                roster.map((p) => p.id),
              ),
              sql`not coalesce(${issue.dueDate} < ${issue.startDate},false)`,
              sql`coalesce(${issue.startDate},${issue.dueDate}) <= ${to}::date`,
              sql`coalesce(${issue.dueDate},${issue.startDate}) >= ${from}::date`,
            ),
          )
      : [];
  return {
    items,
    busy,
    projectIds,
    projects: projects
      .filter(({ permissions }) => permissions?.work_items.read || permissions?.work_items.create)
      .map(({ id, ref, name, permissions }) => ({
        id,
        ref,
        name,
        canRead: !!permissions?.work_items.read,
        canEdit: !!permissions?.work_items.edit,
        canCreate: !!permissions?.work_items.create,
      })),
    assignees: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
