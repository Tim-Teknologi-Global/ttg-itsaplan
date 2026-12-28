import { findStartField, jira, jiraRows, verifyEmail, env } from './jira-poc.ts';

interface Person {
  accountId: string;
  accountType: string;
  displayName: string;
  active: boolean;
}
interface Role {
  actors: { actorUser?: { accountId: string }; actorGroup?: { groupId: string } }[];
}
interface Project {
  key: string;
  name: string;
}
interface Task {
  key: string;
  fields: {
    summary: string;
    status: { name: string };
    assignee: Person | null;
    duedate: string | null;
    [key: `customfield_${number}`]: string | null;
  };
}

export function scheduleQuery(date: string, field: `customfield_${number}`) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date)
    throw new Error('Expected YYYY-MM-DD');
  const start = `cf[${field.slice('customfield_'.length)}]`;
  return `(${start} <= "${date}" AND due >= "${date}") OR ${start} = "${date}" OR due = "${date}" ORDER BY key`;
}

export function possibleLeave(title: string) {
  return /\b(day[ -]?off|sick(?: leave)?|leave|holiday|vacation|pto|ooo|out of office|cuti|sakit|libur|izin)\b/i.test(
    title,
  );
}

async function report(site: string, date: string) {
  async function get<T>(path: string): Promise<T> {
    return (await jira(path, undefined, 3, site)).json() as Promise<T>;
  }
  const me = await get<{ emailAddress: string }>('myself');
  verifyEmail(me.emailAddress, env('JIRA_EMAIL'), 'JIRA_EMAIL');
  const start = await findStartField(site);
  if (!start) throw new Error('No Jira Start date field found');
  const projects = await Array.fromAsync(
    jiraRows<Project>('project/search', 'values', 3, 'orderBy=key', site),
  );
  const people = new Map<string, Person>();
  const memberships = new Map<string, Set<string>>();
  const assignable = new Map<string, Set<string>>();
  const groups = new Map<string, Person[]>();
  const gaps = new Set<string>();
  function include(person: Person) {
    if (person.accountType === 'atlassian') people.set(person.accountId, person);
  }
  function add(map: Map<string, Set<string>>, id: string, key: string) {
    const keys = map.get(id) ?? new Set<string>();
    keys.add(key);
    map.set(id, keys);
  }
  async function users(path: string) {
    const result: Person[] = [];
    for (;;) {
      const page = await get<Person[]>(
        `${path}${path.includes('?') ? '&' : '?'}startAt=${result.length}&maxResults=100`,
      );
      if (!page.length) return result;
      if (result.length && page[0]?.accountId === result[0]?.accountId)
        throw new Error('Repeated user page');
      result.push(...page);
    }
  }
  for (const person of await users('users/search')) include(person);
  const tasks: Task[] = [];
  const query = new URLSearchParams({
    jql: scheduleQuery(date, start),
    fields: `summary,status,assignee,duedate,${start}`,
    maxResults: '100',
  });
  for (;;) {
    const page = await get<{ issues: Task[]; nextPageToken?: string }>(`search/jql?${query}`);
    tasks.push(...page.issues);
    if (!page.nextPageToken) break;
    query.set('nextPageToken', page.nextPageToken);
  }
  for (const task of tasks) if (task.fields.assignee) include(task.fields.assignee);
  for (const { key } of projects) {
    try {
      const candidates = await users(`user/assignable/search?project=${encodeURIComponent(key)}`);
      for (const person of candidates) {
        include(person);
        add(assignable, person.accountId, key);
      }
    } catch {
      gaps.add(`${key} assignable users`);
    }
    try {
      const roles = await get<{ id: number }[]>(
        `project/${key}/roledetails?excludeConnectAddons=true`,
      );
      for (const { id } of roles) {
        const role = await get<Role>(`project/${key}/role/${id}`);
        for (const { actorUser, actorGroup } of role.actors) {
          if (actorUser) add(memberships, actorUser.accountId, key);
          if (!actorGroup) continue;
          const group = actorGroup.groupId;
          if (!groups.has(group)) {
            groups.set(
              group,
              await Array.fromAsync(
                jiraRows<Person>(
                  'group/member',
                  'values',
                  3,
                  `groupId=${encodeURIComponent(group)}&includeInactiveUsers=true`,
                  site,
                ),
              ),
            );
          }
          for (const person of groups.get(group)!) {
            include(person);
            add(memberships, person.accountId, key);
          }
        }
      }
    } catch {
      gaps.add(`${key} project roles`);
    }
  }
  const lines = [`${site} | ${date}`, `Projects (${projects.length})`];
  for (const project of projects) lines.push(`${project.key}: ${project.name}`);
  lines.push(`\nPeople (${people.size}) | Project roles | Assignable | Scheduled issues`);
  for (const person of [...people.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  )) {
    const id = person.accountId;
    const keys = (map: Map<string, Set<string>>) => [...(map.get(id) ?? [])].join(', ') || '—';
    const assigned = tasks.filter((t) => t.fields.assignee?.accountId === id).map((t) => t.key);
    lines.push(
      `${person.displayName}${person.active ? '' : ' (inactive)'} | ${keys(memberships)} | ${keys(assignable)} | ${assigned.join(', ') || '—'}`,
    );
  }
  lines.push(`\nScheduled issues (${tasks.length}) | Assignee | Status | Dates | Summary`);
  for (const { key, fields } of tasks) {
    lines.push(
      `${key} | ${fields.assignee?.displayName ?? 'Unassigned'} | ${fields.status.name} | ${fields[start] ?? '—'} → ${fields.duedate ?? '—'} | ${fields.summary.replace(/[\r\n]/g, ' ')}`,
    );
  }
  const matches = tasks.filter((task) => possibleLeave(task.fields.summary));
  lines.push(
    `Possible leave (issue titles only): ${matches.map((t) => t.key).join(', ') || 'no matches'}`,
  );
  lines.push(
    'ActivityTimeline events: not checked. Absence cannot be inferred from an empty schedule.',
  );
  if (gaps.size) {
    lines.push(`Incomplete: ${[...gaps].join(', ')}`);
    process.exitCode = 1;
  }
  return lines.join('\n');
}

if (import.meta.main) {
  const date =
    Bun.argv[2] ??
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
  for (const site of ['https://timtekno.atlassian.net', 'https://bitzania.atlassian.net']) {
    try {
      console.log(await report(site, date), '\n');
    } catch (error) {
      console.error(site, error instanceof Error ? error.message : 'Report failed');
      process.exitCode = 1;
    }
  }
}
