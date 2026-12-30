import { db, team, teamMember, user } from '@repo/db';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { isAccountDeactivated } from '@repo/auth';
import { teamAccesses } from '#shared/access';
import { HttpError } from '#shared/lib';

export async function plannerTeams(workspaceId: number, userId: string, teamId?: number) {
  const rows = await db
    .select({ id: team.id })
    .from(team)
    .where(
      and(
        eq(team.workspaceId, workspaceId),
        teamId === undefined ? undefined : eq(team.id, teamId),
      ),
    );
  const access = await teamAccesses(
    rows.map((row) => row.id),
    userId,
  );
  const ids = [...access.keys()];
  if (teamId !== undefined && !ids.includes(teamId))
    throw new HttpError(403, 'Team access required');
  return ids;
}

export async function plannerRoster(teamIds: number[], ids?: string[]) {
  const people = await db
    .select({
      teamId: teamMember.teamId,
      id: user.id,
      name: user.name,
      image: user.image,
      active: user.active,
    })
    .from(teamMember)
    .innerJoin(user, eq(user.id, teamMember.userId))
    .where(
      and(
        inArray(teamMember.teamId, teamIds),
        ne(teamMember.role, 'agent'),
        ids?.length ? inArray(user.id, ids) : undefined,
      ),
    );
  return people.filter((person) => !isAccountDeactivated(person));
}

export async function plannerPeople(workspaceId: number, userId: string) {
  const people = await plannerRoster(await plannerTeams(workspaceId, userId));
  return [...new Map(people.map(({ id, name }) => [id, { id, name }])).values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}
