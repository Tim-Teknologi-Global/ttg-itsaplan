import { db, issue, issueWorklog, project, projectReportMultiplier, team, user } from '@repo/db';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { validateRange } from '#modules/reports/service';
import { HttpError } from '#shared/lib';
import { reportCapacity } from './manager-report-capacity';

const maxRows = 10_000;
const sqlState = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;

export async function reportProjects(teamId: number) {
  const projects = await db
    .select({ id: project.id, name: project.name })
    .from(project)
    .where(eq(project.teamId, teamId))
    .orderBy(asc(project.name), asc(project.id));
  return { projects };
}

async function reportRows(teamId: number, from: string, to: string, projectIds?: number[]) {
  validateRange(from, to);
  if (from.startsWith('0000') || Date.parse(to) - Date.parse(from) >= 366 * 86_400_000)
    throw new HttpError(400, 'Select a date range of up to 366 days');
  const rows = await db
    .transaction(async (tx) => {
      await tx.execute(sql`set local statement_timeout = '5s'`);
      return tx
        .select({
          id: issueWorklog.id,
          spentOn: issueWorklog.spentOn,
          userId: user.id,
          userName: user.name,
          title: issue.title,
          sequence: issue.sequenceNumber,
          projectKey: project.key,
          projectId: project.id,
          projectName: project.name,
          minutes: issueWorklog.minutes,
        })
        .from(issueWorklog)
        .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
        .innerJoin(project, eq(project.id, issue.projectId))
        .innerJoin(user, eq(user.id, issueWorklog.userId))
        .where(
          and(
            eq(project.teamId, teamId),
            projectIds?.length ? inArray(project.id, projectIds) : undefined,
            gte(issueWorklog.spentOn, from),
            lte(issueWorklog.spentOn, to),
          ),
        )
        .orderBy(asc(issueWorklog.spentOn), asc(issueWorklog.id))
        .limit(maxRows + 1);
    })
    .catch((error: unknown) => {
      if (
        sqlState(error) === '57014' ||
        (error instanceof Error && sqlState(error.cause) === '57014')
      )
        throw new HttpError(400, 'Report query timed out. Select a shorter date range.');
      throw error;
    });
  if (rows.length > maxRows)
    throw new HttpError(400, 'Select a shorter range: report exceeds 10,000 worklogs');
  return rows;
}

type Range = { from: string; to: string };
export async function developmentReport(
  teamId: number,
  { projectId, from, to }: Range & { projectId: number },
) {
  const [selected] = await db
    .select({ name: project.name })
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.teamId, teamId)));
  if (!selected) throw new HttpError(404, 'Project not found');
  const rows = await reportRows(teamId, from, to, [projectId]);
  const values = await db
    .select({
      userId: projectReportMultiplier.userId,
      multiplier: projectReportMultiplier.multiplier,
    })
    .from(projectReportMultiplier)
    .innerJoin(project, eq(project.id, projectReportMultiplier.projectId))
    .where(and(eq(project.id, projectId), eq(project.teamId, teamId)));
  const factors = new Map(
    values.map(({ userId, multiplier }) => [userId, Math.round(Number(multiplier) * 100)]),
  );
  const output = rows.map(
    ({ id, spentOn, userId, userName, title, projectKey, sequence, minutes }) => {
      const factor = factors.get(userId) ?? 100;
      const jiraTitle = title.replace(/^\[2026\]\s+(?=\[[A-Z][A-Z0-9]*-\d+\])/, '');
      const task = /^\[[A-Z][A-Z0-9]*-\d+\]/.test(jiraTitle)
        ? jiraTitle
        : `[${projectKey}-${sequence}] ${title}`;
      return {
        id,
        spentOn,
        userId,
        userName,
        task,
        minutes,
        multiplier: factor / 100,
        adjustedMinutes: Math.ceil((minutes * factor) / 1500) * 15,
      };
    },
  );
  return {
    projectName: selected.name,
    rows: output,
    totalMinutes: output.reduce((sum, row) => sum + row.minutes, 0),
    adjustedMinutes: output.reduce((sum, row) => sum + row.adjustedMinutes, 0),
  };
}

export async function saveMultipliers(
  teamId: number,
  projectId: number,
  values: { userId: string; multiplier: number }[],
) {
  const ids = values.map((value) => value.userId);
  if (
    new Set(ids).size !== ids.length ||
    values.some(({ multiplier }) => Number(multiplier.toFixed(2)) !== multiplier)
  )
    throw new HttpError(400, 'Use one multiplier per author with up to two decimal places');
  await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: project.id })
      .from(project)
      .where(and(eq(project.id, projectId), eq(project.teamId, teamId)))
      .for('update');
    if (!owned) throw new HttpError(404, 'Project not found');
    const authors = await tx
      .selectDistinct({ id: issueWorklog.userId })
      .from(issueWorklog)
      .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
      .where(and(eq(issue.projectId, projectId), inArray(issueWorklog.userId, ids)));
    if (authors.length !== ids.length)
      throw new HttpError(400, 'Multiplier author has no worklogs in this project');
    await tx
      .insert(projectReportMultiplier)
      .values(
        values.map(({ userId, multiplier }) => ({
          projectId,
          userId,
          multiplier: multiplier.toFixed(2),
        })),
      )
      .onConflictDoUpdate({
        target: [projectReportMultiplier.projectId, projectReportMultiplier.userId],
        set: { multiplier: sql`excluded.multiplier` },
      });
  });
}

export async function weeklyReport(
  teamId: number,
  preparedBy: string,
  { from, to, projectIds, notes = '' }: Range & { projectIds?: number[]; notes?: string },
) {
  const [selected] = await db.select({ name: team.name }).from(team).where(eq(team.id, teamId));
  if (!selected) throw new HttpError(404, 'Team not found');
  const includedProjects = new Set((await reportProjects(teamId)).projects.map(({ id }) => id));
  if (projectIds?.length) {
    if (projectIds.some((id) => !includedProjects.has(id)))
      throw new HttpError(404, 'Project not found');
  }
  const rows = await reportRows(teamId, from, to, projectIds);
  const capacity = await reportCapacity(teamId, from, to);
  const { utilization, settings, baseline } = capacity;
  const projects = new Map<number, { id: number; name: string; minutes: number }>();
  const people = new Map<string, { id: string; name: string; minutes: number }>();
  const personProjects = new Map<
    string,
    {
      userId: string;
      projectId: number;
      projectName: string;
      plannedMinutes: number;
      actualMinutes: number;
    }
  >();
  const collect = (
    row: { userId: string; projectId: number; projectName: string },
    plannedMinutes: number,
    actualMinutes: number,
  ) => {
    const key = JSON.stringify([row.userId, row.projectId]);
    const total = personProjects.get(key);
    if (total) {
      total.plannedMinutes += plannedMinutes;
      total.actualMinutes += actualMinutes;
    } else
      personProjects.set(key, {
        userId: row.userId,
        projectId: row.projectId,
        projectName: row.projectName,
        plannedMinutes,
        actualMinutes,
      });
  };
  const excluded = new Set(settings.excludedIds);
  let totalMinutes = 0;
  for (const row of rows) {
    if (excluded.has(row.userId)) continue;
    const person = utilization.get(row.userId);
    if (person) person.loggedMinutes += row.minutes;
    else
      utilization.set(row.userId, {
        id: row.userId,
        name: row.userName,
        loggedMinutes: row.minutes,
        capacityMinutes: 0,
        standupMinutes: 0,
        meetingMinutes: 0,
      });
    if (baseline) collect(row, 0, row.minutes);
    projects.set(row.projectId, {
      id: row.projectId,
      name: row.projectName,
      minutes: (projects.get(row.projectId)?.minutes ?? 0) + row.minutes,
    });
    people.set(row.userId, {
      id: row.userId,
      name: row.userName,
      minutes: (people.get(row.userId)?.minutes ?? 0) + row.minutes,
    });
    totalMinutes += row.minutes;
  }
  for (const row of baseline?.allocations ?? []) {
    if (includedProjects.has(row.projectId) && (!projectIds || projectIds.includes(row.projectId)))
      collect(row, row.minutes, 0);
  }
  const comparisonProjects = new Map<
    number,
    { name: string; plannedMinutes: number; actualMinutes: number }
  >();
  const byPersonProject = [...personProjects.values()].map((row) => {
    const { userId, projectId, projectName, plannedMinutes, actualMinutes } = row;
    const total = comparisonProjects.get(projectId);
    if (total) {
      total.plannedMinutes += plannedMinutes;
      total.actualMinutes += actualMinutes;
    } else comparisonProjects.set(projectId, { name: projectName, plannedMinutes, actualMinutes });
    return {
      name: `${utilization.get(userId)?.name ?? userId} · ${projectName}`,
      plannedMinutes,
      actualMinutes,
    };
  });
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const utilizationRows = [...utilization.values()].sort(byName);
  return {
    from,
    to,
    teamName: selected.name,
    projectFiltered: !!projectIds?.length,
    targetPercent: settings.targetPercent,
    utilization: utilizationRows,
    availability: capacity.availability,
    unestimatedIssues: capacity.unestimatedIssues,
    comparison: baseline && {
      savedAt: baseline.savedAt,
      byPerson: utilizationRows.map((row) => ({
        name: row.name,
        plannedMinutes: row.capacityMinutes,
        actualMinutes: row.loggedMinutes + row.standupMinutes + row.meetingMinutes,
      })),
      byProject: [...comparisonProjects.values()].sort(byName),
      byPersonProject: byPersonProject.sort(byName),
    },
    preparedBy,
    notes,
    totalMinutes,
    byProject: [...projects.values()].sort(
      (a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name),
    ),
    byPerson: [...people.values()].sort(
      (a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name),
    ),
  };
}
