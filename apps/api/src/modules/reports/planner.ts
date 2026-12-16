import { db, issue, project, projectColumn, team, user } from '@repo/db';
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { listProjects } from '#modules/projects/service';
import { boundProjectIds, isMcpRequest } from '#shared/mcp-request';
import { projectRefSql } from '#modules/teams/ref';
import { validateRange } from './service';

export async function plannerIssues(
  workspaceId: number,
  userId: string,
  headers: Headers,
  { from, to }: { from: string; to: string },
  selfUserId?: string,
) {
  validateRange(from, to);
  const projects = await listProjects(userId, {
    workspaceId,
    withPermissions: true,
    mcpOnly: isMcpRequest(headers),
    ids: boundProjectIds(headers) ?? undefined,
  });
  const projectIds = projects.filter((p) => p.permissions?.work_items.read).map((p) => p.id);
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
  return { items, projectIds };
}
