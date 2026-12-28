import { env, jira, planner, plannerRead, verifyEmail, type JiraPerson } from './jira-poc.ts';

export const jiraProjectKeys = ['AICHAT', 'GEN', 'IAP', 'INFO', 'IP2', 'IUPS', 'IWR', 'TUR', 'VI'];
export const migrationDays = 7;
export const migrationJql = `updated >= -${migrationDays}d ORDER BY updated DESC, key ASC`;

export interface LocalUser {
  id: string;
  email: string;
  active: boolean;
  isAgent: boolean;
}

export const normalizeEmail = (email?: string) => email?.trim().toLowerCase() || undefined;

export async function* plannerRows<T>(path: string, kind?: 'human', read = plannerRead) {
  for (let page = 1; ; page++) {
    const { items, total } = await read<{ items: T[]; total: number }>(
      `${path}?page=${page}&pageSize=50${kind ? `&kind=${kind}` : ''}`,
    );
    yield* items;
    if (page * 50 >= total) return;
    if (!items.length) throw new Error(`Incomplete page: ${path}`);
  }
}

export async function verifyJiraAccount(site?: string) {
  const myself = (await (await jira('myself', undefined, 2, site)).json()) as {
    emailAddress?: string;
  };
  verifyEmail(myself.emailAddress, env('JIRA_EMAIL'), 'JIRA_EMAIL');
}

export async function localUsers(read = plannerRead) {
  const { user } = await read<{ user?: { id: string; email: string } }>('/me');
  if (!user) throw new Error('Check ITSAPLAN_API_KEY');
  verifyEmail(user.email, env('ITSAPLAN_EMAIL'), 'ITSAPLAN_EMAIL');
  return Array.fromAsync(plannerRows<LocalUser>('/god/users', 'human', read));
}

export const migrationSites = [
  { site: 'https://timtekno.atlassian.net', teamId: 1, teamName: 'TTG' },
  { site: 'https://bitzania.atlassian.net', teamId: 2, teamName: 'Bitzania' },
] as const;
export type MigrationSite = (typeof migrationSites)[number];

export async function destination(request: typeof planner, target: MigrationSite) {
  const users = await localUsers(request);
  const teams = await request<{ id: number; name: string; ref: string; role: string }[]>('/teams');
  const team = teams.find(({ id, name }) => id === target.teamId && name === target.teamName);
  if (!team || !['owner', 'manager'].includes(team.role)) {
    throw new Error(`The API key owner must own or manage ${target.teamName} (#${target.teamId})`);
  }
  const members = await Array.fromAsync(
    plannerRows<{ userId: string }>(`/teams/${team.id}/members`, 'human', request),
  );
  return { team, users, teamMemberIds: new Set(members.map(({ userId }) => userId)) };
}

export function localMatch(
  person: JiraPerson,
  users: LocalUser[],
  overrides: Record<string, string> = {},
) {
  const override =
    person.accountId && Object.hasOwn(overrides, person.accountId)
      ? overrides[person.accountId]
      : undefined;
  const email = normalizeEmail(override ?? person.emailAddress);
  const matches =
    email && users.filter((user) => !user.isAgent && normalizeEmail(user.email) === email);
  return matches && matches.length === 1 ? matches[0] : undefined;
}
