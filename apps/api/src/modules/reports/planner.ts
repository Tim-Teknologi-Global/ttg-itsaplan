import { db, issue, project, projectColumn, team, user } from '@repo/db';
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { listProjects } from '#modules/projects/service';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { projectRefSql } from '#modules/teams/ref';
import { listAllMembers } from '#modules/members/service';
import { getIssues } from '#modules/issues/service';
import { issuesWorkbook } from '#modules/issues/export';
import { validateRange } from './service';

export async function plannerExport(
  workspaceId: number,
  userId: string,
  headers: Headers,
  query: { from: string; to: string; projectId?: number; assignee?: string; q?: string },
  selfUserId?: string,
) {
  const { items } = await plannerIssues(workspaceId, userId, headers, query, selfUserId, false);
  const term = query.q?.trim().toLowerCase() ?? '';
  const matched = items.filter(
    (item) =>
      (query.projectId === undefined || query.projectId === item.projectId) &&
      (!query.assignee || query.assignee === (item.assigneeId ?? '__unassigned')) &&
      `${item.identifier} ${item.title}`.toLowerCase().includes(term),
  );
  const rows = [] as Awaited<ReturnType<typeof getIssues>>;
  for (let i = 0; i < matched.length; i += 100) {
    const batch = matched.slice(i, i + 100);
    const byId = new Map((await getIssues(batch.map(({ id }) => id))).map((row) => [row.id, row]));
    for (const item of batch) {
      const row = byId.get(item.id);
      if (
        row &&
        row.projectId === item.projectId &&
        (!selfUserId || row.assigneeUserId === selfUserId)
      )
        rows.push(row);
    }
  }
  return issuesWorkbook(rows);
}

export async function plannerIssues(
  workspaceId: number,
  userId: string,
  headers: Headers,
  { from, to }: { from: string; to: string },
  selfUserId?: string,
  includeAssignees = true,
) {
  validateRange(from, to);
  const projects = await listProjects(userId, {
    workspaceId,
    withPermissions: true,
    mcpOnly: isMcpRequest(headers),
    ids: boundProjectIds(headers) ?? undefined,
  });
  const readable = projects.filter((p) => p.permissions?.work_items.read);
  const projectIds = readable.map((p) => p.id);
  const items = projectIds.length
    ? await db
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
          completed: sql<boolean>`${projectColumn.stateType} = 'completed'`,
          startDate: issue.startDate,
          dueDate: issue.dueDate,
        })
        .from(issue)
        .innerJoin(project, eq(project.id, issue.projectId))
        .innerJoin(team, eq(team.id, project.teamId))
        .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
        .leftJoin(user, eq(user.id, issue.assigneeUserId))
        .where(
          and(
            inArray(issue.projectId, projectIds),
            isNull(issue.archivedAt),
            selfUserId ? eq(issue.assigneeUserId, selfUserId) : undefined,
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
  const people = new Map<string, { id: string; name: string; projectIds: number[] }>();
  if (includeAssignees && selfUserId) {
    const [self] = await db.select({ name: user.name }).from(user).where(eq(user.id, selfUserId));
    if (self) people.set(selfUserId, { id: selfUserId, name: self.name, projectIds });
  } else if (includeAssignees) {
    for (const projectId of projectIds) {
      for (const member of await listAllMembers(projectId)) {
        if (member.isAgent) continue;
        const person = people.get(member.userId) ?? {
          id: member.userId,
          name: member.name,
          projectIds: [],
        };
        person.projectIds.push(projectId);
        people.set(person.id, person);
      }
    }
    for (const item of items) {
      if (!item.assigneeId || !item.assigneeName) continue;
      const person = people.get(item.assigneeId) ?? {
        id: item.assigneeId,
        name: item.assigneeName,
        projectIds: [],
      };
      if (!person.projectIds.includes(item.projectId)) person.projectIds.push(item.projectId);
      people.set(person.id, person);
    }
  }
  return {
    items,
    projectIds,
    projects: projects
      .filter(({ permissions }) => permissions?.work_items.read || permissions?.work_items.create)
      .map(({ id, ref, name, permissions }) => ({
        id,
        ref,
        name,
        canRead: !!permissions?.work_items.read,
        canCreate: !!permissions?.work_items.create,
      })),
    assignees: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
