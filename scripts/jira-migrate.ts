import {
  destination,
  localMatch,
  migrationJql,
  verifyJiraAccount,
} from './jira-migration-common.ts';
import {
  copyDetails,
  createImportProject,
  findStartField,
  groupIssues,
  issueInput,
  planner,
  projectsToReplace,
  search,
} from './jira-poc.ts';

export function migrationProjectKey(jiraKey: string) {
  if (!/^[A-Z][A-Z0-9]*$/.test(jiraKey))
    throw new Error(`Unsupported Jira project key: ${jiraKey}`);
  return `J26${jiraKey}`.slice(0, 10);
}

async function main() {
  const [mode = '--check', flag, ...extra] = Bun.argv.slice(2);
  if (!['--check', '--apply'].includes(mode) || (flag && flag !== '--replace') || extra.length) {
    throw new Error('Usage: bun run scripts/jira-migrate.ts [--check | --apply] [--replace]');
  }
  await verifyJiraAccount();
  const { team, users, teamMemberIds } = await destination();
  const startField = await findStartField();
  if (!startField) console.log('No Jira Start date field found; start dates will be omitted');
  const issues = await search(startField, migrationJql);
  const projects = new Map<string, { name: string; issues: typeof issues }>();
  for (const [jiraKey, group] of groupIssues(issues)) {
    const key = migrationProjectKey(jiraKey);
    if (projects.has(key)) throw new Error(`Migration project key collision: ${key} (${jiraKey})`);
    projects.set(key, { ...group, name: `[2026] ${group.name}` });
  }
  const overrides: unknown = JSON.parse(process.env.JIRA_ASSIGNEE_OVERRIDES || '{}');
  if (
    !overrides ||
    typeof overrides !== 'object' ||
    Array.isArray(overrides) ||
    Object.values(overrides).some((email) => typeof email !== 'string' || !email.trim())
  ) {
    throw new Error(
      'JIRA_ASSIGNEE_OVERRIDES must be a JSON object of Jira account IDs to local emails',
    );
  }
  const teamProjects = `/teams/${team.id}/projects`;
  const existing = await planner<{ id: number; key: string; name: string }[]>(
    `${teamProjects}/options`,
  );
  const targets = projectsToReplace(projects, existing, flag === '--replace');
  if (targets.length && team.role !== 'owner')
    throw new Error('Only a team owner can replace projects');
  const matches = new Map(
    issues.map((issue) => {
      const person = issue.fields.assignee;
      const user = person && localMatch(person, users, overrides as Record<string, string>);
      const eligible = user && user.active && teamMemberIds.has(user.id) ? user : null;
      if (person)
        console.log(
          `${issue.key}: ${person.displayName ?? person.accountId ?? 'Unknown'} -> ${eligible?.email ?? 'unassigned'}`,
        );
      return [issue.key, eligible];
    }),
  );
  for (const project of targets)
    console.log(`Permanently delete ${team.ref}.${project.key} (${project.name})`);
  for (const [key, group] of projects)
    console.log(`Create ${team.ref}.${key} (${group.name}): ${group.issues.length} issues`);
  console.log(
    `${issues.length} issues updated in the last 14 days across ${projects.size} Jira projects`,
  );
  if (mode !== '--apply') return;

  for (const project of targets)
    await planner<void>(`${teamProjects}/${project.id}`, undefined, 'DELETE');
  for (const [key, group] of projects) {
    const { path, columns, assignees } = await createImportProject(teamProjects, key, group.name);
    const assignable = new Set(
      assignees
        .filter((person) => person.canAssign && person.kind === 'member')
        .map((person) => person.userId),
    );
    for (const issue of group.issues) {
      const user = matches.get(issue.key);
      const assignee = user && assignable.has(user.id) ? user.id : null;
      if (user && !assignee) console.log(`${issue.key}: ${user.email} is not assignable in ${key}`);
      const input = issueInput(issue, columns, assignee, startField);
      const person = issue.fields.assignee;
      if (person)
        input.description = `Jira assignee: ${person.displayName ?? person.accountId ?? 'Unknown'}\n${input.description}`;
      const created = await planner<{ id: number }>(`${path}/issues`, input);
      await copyDetails(issue, created.id, input.description);
    }
  }
  console.log(`Imported ${issues.length} issues across ${projects.size} projects`);
}

if (import.meta.main) await main();
