import { accountOverrides, assigneeOverrides, jiraAccountsByEmail } from './jira-account-map.ts';
import {
  jiraProjectKeys,
  localMatch,
  localUsers,
  migrationJql,
  normalizeEmail,
  plannerRows,
  verifyJiraAccount,
} from './jira-migration-common.ts';
import {
  jira,
  jiraRows,
  search,
  type JiraChange,
  type JiraComment,
  type JiraPerson,
  type JiraWorklog,
} from './jira-poc.ts';

const projectKeys = new Set(jiraProjectKeys);

interface RoleActor {
  type: string;
  displayName: string;
  actorUser?: { accountId: string };
  actorGroup?: { groupId: string };
}

async function main() {
  await verifyJiraAccount();
  const users = await localUsers();
  const teamMemberIds = new Set<string>();
  let localTeams = 0;
  for await (const team of plannerRows<{ id: number; name: string }>('/god/teams')) {
    localTeams++;
    const label = `${team.name} (#${team.id})`;
    console.log(`It's a Plan team: ${label}`);
    for await (const member of plannerRows<{ userId: string }>(`/god/teams/${team.id}/members`)) {
      teamMemberIds.add(member.userId);
    }
  }
  const people = new Map<string, JiraPerson & { projects: Set<string> }>();
  const seen = new Set<string>();
  const unverified = new Set<string>();
  const projects = new Set<string>();
  const usersById = new Map<string, JiraPerson>();

  function record(person: JiraPerson | null | undefined, project?: string) {
    if (!person || (person.accountType && person.accountType !== 'atlassian')) return;
    const id = person.accountId ?? normalizeEmail(person.emailAddress) ?? person.displayName;
    if (!id) return;
    const previous = people.get(id);
    const keys = previous?.projects ?? new Set<string>();
    if (project) keys.add(project);
    people.set(id, {
      ...previous,
      ...person,
      displayName: person.displayName?.trim() || previous?.displayName,
      emailAddress: person.emailAddress?.trim() || previous?.emailAddress,
      projects: keys,
    });
  }

  for await (const { key, name } of jiraRows<{ key: string; name: string }>(
    'project/search',
    'values',
    3,
  )) {
    if (!projectKeys.has(key)) continue;
    projects.add(key);
    console.log(`Jira project ${key}: ${name}`);
    try {
      const roles = (await (
        await jira(`project/${encodeURIComponent(key)}/role`, undefined, 3)
      ).json()) as Record<string, string>;
      for (const [name, url] of Object.entries(roles)) {
        const roleId = /\/role\/(\d+)$/.exec(new URL(url).pathname)?.[1];
        if (!roleId) {
          unverified.add(`${key}: role ${name}`);
          continue;
        }
        const { actors } = (await (
          await jira(`project/${encodeURIComponent(key)}/role/${roleId}`, undefined, 3)
        ).json()) as { actors: RoleActor[] };
        for (const actor of actors) {
          const id = actor.actorUser?.accountId;
          if (id) {
            let person = usersById.get(id);
            if (!person) {
              try {
                person = (await (
                  await jira(`user?${new URLSearchParams({ accountId: id })}`, undefined, 3)
                ).json()) as JiraPerson;
              } catch {
                person = { accountId: id, displayName: actor.displayName };
                unverified.add(`${key}: profile ${id}`);
              }
              usersById.set(id, person);
            }
            record(person, key);
          } else if (actor.actorGroup?.groupId) {
            const groupId = encodeURIComponent(actor.actorGroup.groupId);
            try {
              for await (const person of jiraRows<JiraPerson>(
                'group/member',
                'values',
                3,
                `groupId=${groupId}&includeInactiveUsers=true`,
              ))
                record(person, key);
            } catch {
              unverified.add(`${key}: group ${actor.displayName}`);
            }
          } else {
            unverified.add(`${key}: role actor ${actor.displayName}`);
          }
        }
      }
    } catch (error) {
      unverified.add(`${key}: project roles (${String(error)})`);
    }
    try {
      for (let startAt = 0; ; startAt += 50) {
        const query = new URLSearchParams({
          project: key,
          startAt: String(startAt),
          maxResults: '50',
        });
        const rows = (await (
          await jira(`user/assignable/search?${query}`, undefined, 3)
        ).json()) as JiraPerson[];
        for (const person of rows) record(person, key);
        if (rows.length < 50) break;
      }
    } catch (error) {
      unverified.add(`${key}: assignable users (${String(error)})`);
    }
  }

  for (const key of projectKeys) {
    if (!projects.has(key)) unverified.add(`${key}: project not visible to Jira token`);
  }
  const query = `project IN (${[...projects].join(', ')}) AND ${migrationJql}`;
  const issues = projects.size ? await search(undefined, query) : [];
  for (const { id, key, fields } of issues) {
    const project = fields.project.key;
    record(fields.assignee, project);
    record(fields.reporter, project);
    try {
      for await (const row of jiraRows<JiraComment>(`issue/${id}/comment`, 'comments'))
        record(row.author, project);
      for await (const row of jiraRows<JiraWorklog>(`issue/${id}/worklog`, 'worklogs'))
        record(row.author, project);
      for await (const row of jiraRows<JiraChange>(`issue/${id}/changelog`, 'values', 3))
        record(row.author, project);
    } catch (error) {
      unverified.add(`${key}: issue authors (${String(error)})`);
    }
  }

  for (const person of people.values()) {
    const id = person.accountId;
    if (!id || (person.displayName && normalizeEmail(person.emailAddress))) continue;
    try {
      const profile = (await (
        await jira(`user?${new URLSearchParams({ accountId: id })}`, undefined, 3)
      ).json()) as JiraPerson;
      record({ ...profile, accountId: id });
    } catch (error) {
      unverified.add(`Jira profile ${id} (${String(error)})`);
    }
  }

  console.log('\nJira users found in selected projects:');
  const overrides = accountOverrides(jiraAccountsByEmail);
  const assignees = assigneeOverrides();
  for (const person of people.values()) {
    const user = localMatch(person, users, overrides);
    const status = [];
    if (person.accountId && assignees[person.accountId] !== overrides[person.accountId]) {
      status.push(`assignment only: ${assignees[person.accountId]}`);
    }
    if (person.active === false) status.push('inactive in Jira');
    if (!normalizeEmail(person.emailAddress)) status.push('Jira email unavailable');
    else if (!user) status.push("no unique It's a Plan match");
    if (user) {
      seen.add(user.id);
      status.push(`matched ${user.email}`);
      if (!user.active) status.push("inactive in It's a Plan");
      if (!teamMemberIds.has(user.id)) status.push("not on any It's a Plan team");
    }
    console.log(
      `${person.displayName || '(name unavailable)'} | ${person.accountId ?? 'no account ID'} | ${person.emailAddress ?? 'no email'} | projects: ${[...person.projects].join(', ') || 'none observed'} | ${status.join('; ')}`,
    );
  }
  for (const user of users) {
    if (!user.isAgent && !seen.has(user.id))
      console.log(
        `No verified Jira match in selected projects: ${user.email}${user.active ? '' : ' (inactive)'}`,
      );
  }
  for (const warning of unverified) console.log(`Unverified: ${warning}`);
  console.log(
    `Checked ${projects.size} Jira projects, ${people.size} Jira people and ${users.filter((user) => !user.isAgent).length} local people across ${localTeams} local teams`,
  );
}

if (import.meta.main) await main();
