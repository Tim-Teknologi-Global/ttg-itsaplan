import { pinnedFetch } from '../packages/net/src/index.ts';

const jql = 'assignee = currentUser() AND updated >= -7d ORDER BY updated DESC, key ASC';
const priorities = new Map([
  ['Highest', 'urgent'],
  ['High', 'high'],
  ['Medium', 'medium'],
  ['Low', 'low'],
  ['Lowest', 'low'],
]);

interface JiraIssue {
  key: string;
  id: string;
  fields: {
    project: { key: string; name: string };
    summary: string;
    description: string | null;
    duedate?: string | null;
    [field: `customfield_${number}`]: unknown;
    status: { name: string; statusCategory: { key: string } };
    priority?: { name: string } | null;
    reporter?: { displayName: string } | null;
    attachment: { id: string; filename: string; size: number }[];
  };
}

interface JiraComment {
  author?: { displayName: string };
  created: string;
  body: string;
}

interface JiraWorklog {
  author?: { displayName: string };
  started: string;
  timeSpentSeconds: number;
  comment?: string;
}

interface JiraChange {
  author?: { displayName: string };
  created: string;
  items: { field: string; fromString: string | null; toString: string | null }[];
}

interface Team {
  id: number;
  ref: string;
  role: string;
}

type Column = { id: number; stateType: string };

export function selectTeam(teams: Team[], ref?: string) {
  const candidates = teams.filter(
    (team) => (team.role === 'owner' || team.role === 'manager') && (!ref || team.ref === ref),
  );
  if (candidates.length === 1) return candidates[0];
  if (!candidates.length) throw new Error('Choose a local team you own or manage');
  throw new Error(`Set JIRA_POC_TEAM to one of: ${candidates.map((team) => team.ref).join(', ')}`);
}

export function groupIssues(issues: JiraIssue[]) {
  const groups = new Map<string, { name: string; issues: JiraIssue[] }>();
  for (const issue of issues) {
    const { key, name } = issue.fields.project;
    const group = groups.get(key);
    if (group) group.issues.push(issue);
    else groups.set(key, { name, issues: [issue] });
  }
  return groups;
}

function env(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

// Jira v2 returns description and comment text instead of Atlassian document trees.
async function jira(path: string, maxBytes = 16 * 1024 * 1024, version = 2) {
  const site = env('JIRA_BASE_URL').replace(/\/$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.atlassian\.net$/i.test(site)) {
    throw new Error('Expected https://your-site.atlassian.net');
  }
  const credentials = Buffer.from(`${env('JIRA_EMAIL')}:${env('JIRA_API_TOKEN')}`);
  const response = await pinnedFetch(`${site}/rest/api/${version}/${path}`, {
    publicOnly: true,
    headers: { Authorization: `Basic ${credentials.toString('base64')}` },
    timeoutMs: 60000,
    maxBytes,
  });
  if (response.status !== 200)
    throw new Error(`Jira ${path.split('?')[0]}: HTTP ${response.status}`);
  return response;
}

async function findStartField() {
  const fields = (await (await jira('field')).json()) as {
    id: string;
    name: string;
    schema?: { type: string };
  }[];
  const configured = process.env.JIRA_START_DATE_FIELD?.trim();
  const candidates = fields.filter(
    ({ id, name, schema }) =>
      /^customfield_\d+$/.test(id) &&
      (configured ? id === configured : name.toLowerCase() === 'start date') &&
      schema?.type === 'date',
  );
  if (candidates.length > 1 || (configured && !candidates.length)) {
    throw new Error('Set JIRA_START_DATE_FIELD to the ID of a Jira Start date field');
  }
  return candidates[0]?.id as `customfield_${number}` | undefined;
}

async function search(startField?: `customfield_${number}`) {
  const issues: JiraIssue[] = [];
  const query = new URLSearchParams({
    jql,
    fields: `project,summary,description,status,priority,reporter,attachment,duedate${startField ? `,${startField}` : ''}`,
    maxResults: '50',
  });
  for (;;) {
    const response = await jira(`search/jql?${query}`);
    const page = (await response.json()) as { issues: JiraIssue[]; nextPageToken?: string };
    issues.push(...page.issues);
    if (!page.nextPageToken) return issues;
    query.set('nextPageToken', page.nextPageToken);
  }
}

export function localApiOrigin(value: string) {
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  ) {
    throw new Error('Use a loopback API_URL for this PoC');
  }
  return url.origin;
}

export function verifyEmail(actual: string | undefined, expected: string, setting: string) {
  if (actual?.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(`Account does not match ${setting}`);
  }
}

async function planner<T>(path: string, data?: object, method = data ? 'POST' : 'GET'): Promise<T> {
  const origin = localApiOrigin(env('API_URL'));
  const headers = new Headers({ 'x-api-key': env('ITSAPLAN_API_KEY') });
  if (data && !(data instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(new URL(path, origin), {
    method,
    headers,
    body: data instanceof FormData ? data : JSON.stringify(data),
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`It's a Plan ${path}: HTTP ${response.status}`);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function* jiraRows<T>(path: string, key: string, version = 2) {
  let startAt = 0;
  for (;;) {
    const response = await jira(`${path}?startAt=${startAt}&maxResults=50`, undefined, version);
    const page = (await response.json()) as { total: number } & Record<string, unknown>;
    const rows = page[key] as T[];
    yield* rows;
    startAt += rows.length;
    if (startAt >= page.total) return;
    if (!rows.length) throw new Error(`Incomplete Jira page: ${path}`);
  }
}

export function inlineImages(text: string, files: ReadonlyMap<string, string>) {
  return text.replace(/!([^!|\s][^!|\r\n]*)(?:\|[^!\r\n]*)?!/g, (markup: string, name: string) => {
    const url = files.get(name);
    if (!url) return markup;
    const label = name.replace(/[[\]\\]/g, '\\$&');
    return `![${label}](${url})`;
  });
}

export function worklogInput(log: JiraWorklog) {
  const author = log.author?.displayName ?? 'Jira user';
  return {
    spentOn: log.started.slice(0, 10),
    minutes: Math.max(1, Math.round(log.timeSpentSeconds / 60)),
    note: `Jira: ${author} | ${log.started} | ${log.timeSpentSeconds}s${log.comment ? ` | ${log.comment}` : ''}`
      .replace(/\s+/g, ' ')
      .slice(0, 500),
  };
}

async function copyDetails(issue: JiraIssue, targetId: number, description: string) {
  const path = `/issues/${targetId}`;
  const files = new Map<string, string>();
  for (const file of issue.fields.attachment) {
    const response = await jira(`attachment/content/${file.id}?redirect=false`, file.size);
    const blob = await response.blob();
    if (blob.size !== file.size) throw new Error(`Incomplete attachment ${file.id}`);
    const form = new FormData();
    form.append('file', blob, file.filename);
    const { url } = await planner<{ url: string }>(`${path}/attachments`, form);
    if (!files.has(file.filename)) files.set(file.filename, `/media${url}`);
  }
  const resolved = inlineImages(description, files);
  if (resolved !== description) await planner(path, { description: resolved }, 'PATCH');

  let comments = 0;
  let worklogs = 0;
  let changes = 0;
  for await (const comment of jiraRows<JiraComment>(`issue/${issue.id}/comment`, 'comments')) {
    await planner(`${path}/comments`, {
      body: `${comment.author?.displayName ?? 'Jira user'} (${comment.created})\n\n${inlineImages(comment.body, files)}`,
    });
    comments++;
  }
  for await (const log of jiraRows<JiraWorklog>(`issue/${issue.id}/worklog`, 'worklogs')) {
    await planner(`${path}/worklogs`, worklogInput(log));
    worklogs++;
  }
  for await (const change of jiraRows<JiraChange>(`issue/${issue.id}/changelog`, 'values', 3)) {
    const author = change.author?.displayName ?? 'Jira user';
    const details = change.items.map(
      ({ field, fromString, toString }) => `- ${field}: ${fromString ?? '—'} → ${toString ?? '—'}`,
    );
    const header = `Jira history: ${author} (${change.created})\n\n`;
    const text = details.join('\n');
    const chunkSize = 50_000 - header.length;
    for (let offset = 0; offset < Math.max(1, text.length); offset += chunkSize) {
      await planner(`${path}/comments`, { body: header + text.slice(offset, offset + chunkSize) });
    }
    changes++;
  }
  console.log(
    `${issue.key} -> #${targetId}: ${comments} comments, ${worklogs} worklogs, ${changes} history events, ${issue.fields.attachment.length} files`,
  );
}

export function issueInput(
  issue: JiraIssue,
  columns: Column[],
  assigneeUserId: string,
  startField?: `customfield_${number}`,
) {
  const { status, summary, description, priority, reporter, duedate } = issue.fields;
  const startDate = startField && issue.fields[startField];
  const category = status.statusCategory.key;
  const state =
    category === 'done' ? 'completed' : category === 'indeterminate' ? 'started' : 'unstarted';
  const column =
    columns.find((c) => c.stateType === state) ??
    (state === 'unstarted' && columns.find((c) => c.stateType === 'backlog'));
  if (!column) throw new Error(`Missing ${state} column for ${issue.key}`);
  return {
    title: `[${issue.key}] ${summary}`,
    description: `Jira status: ${status.name}${reporter ? `\nJira reporter: ${reporter.displayName}` : ''}\n\n${description ?? ''}`,
    columnId: column.id,
    assigneeUserId,
    priority: priority ? priorities.get(priority.name) : undefined,
    startDate: typeof startDate === 'string' ? startDate : undefined,
    dueDate: duedate ?? undefined,
  };
}

export function projectsToReplace<T extends { key: string; name: string }>(
  jiraProjects: ReadonlyMap<string, { name: string }>,
  existing: T[],
  replace: boolean,
) {
  const names = new Set([...jiraProjects.values()].map(({ name }) => name));
  const targets = replace ? existing.filter(({ name }) => names.has(name)) : [];
  const collision = existing.find(
    (project) => jiraProjects.has(project.key) && !targets.includes(project),
  );
  if (collision)
    throw new Error(`Project key already in use: ${collision.key} (${collision.name})`);
  return targets;
}

async function main() {
  const [mode, flag, ...extra] = Bun.argv.slice(2);
  if (
    (mode && mode !== '--check' && mode !== '--apply') ||
    (flag && flag !== '--replace') ||
    extra.length
  ) {
    throw new Error('Usage: bun run scripts/jira-poc.ts [--check | --apply] [--replace]');
  }
  const sourceEmail = env('JIRA_EMAIL');
  const myself = (await (await jira('myself')).json()) as { emailAddress?: string };
  verifyEmail(myself.emailAddress, sourceEmail, 'JIRA_EMAIL');
  const startField = await findStartField();
  if (!startField) console.log('No Jira Start date field found; start dates will be omitted');
  const issues = await search(startField);
  for (const { key, fields } of issues) {
    console.log(`${key}: ${fields.status.name}, ${fields.attachment.length} files`);
  }
  const projects = groupIssues(issues);
  const completed = issues.filter(({ fields }) => fields.status.statusCategory.key === 'done');
  const attachments = issues.flatMap(({ fields }) => fields.attachment);
  const bytes = attachments.reduce((sum, file) => sum + file.size, 0);
  console.log(
    `${issues.length} issues across ${projects.size} projects updated in the last 7 days`,
  );
  console.log(`${completed.length} completed; ${attachments.length} attachments (${bytes} bytes)`);
  if (!mode || !issues.length) return;

  const targetEmail = env('ITSAPLAN_EMAIL');
  const { user } = await planner<{ user?: { id: string; email: string } }>('/me');
  if (!user) throw new Error('Check ITSAPLAN_API_KEY');
  verifyEmail(user.email, targetEmail, 'ITSAPLAN_EMAIL');
  const team = selectTeam(await planner<Team[]>('/teams'), process.env.JIRA_POC_TEAM?.trim());
  const teamProjects = `/teams/${team.id}/projects`;
  const existing = await planner<{ id: number; key: string; name: string }[]>(
    `${teamProjects}/options`,
  );
  const targets = projectsToReplace(projects, existing, flag === '--replace');
  if (targets.length && team.role !== 'owner')
    throw new Error('Only a team owner can replace projects');
  for (const project of targets) {
    console.log(`Permanently delete ${team.ref}.${project.key} (${project.name})`);
  }
  for (const [key, group] of projects) {
    if (!/^[A-Z][A-Z0-9]{0,9}$/.test(key)) throw new Error(`Unsupported project key: ${key}`);
    console.log(`Create ${team.ref}.${key} (${group.name}): ${group.issues.length} issues`);
  }
  console.log(`Preflight passed: ${sourceEmail} -> ${targetEmail} in team ${team.ref}`);
  if (mode !== '--apply') return;

  for (const project of targets) {
    await planner<void>(`${teamProjects}/${project.id}`, undefined, 'DELETE');
  }
  for (const [key, group] of projects) {
    const project = await planner<{ ref: string }>(teamProjects, { key, name: group.name });
    const path = `/projects/${encodeURIComponent(project.ref)}`;
    const { columns, project: settings } = await planner<{
      columns: Column[];
      project: { pointsEstimateEnabled: boolean; timeEstimateEnabled: boolean };
    }>(path);
    await planner(
      `${path}/settings/estimates`,
      {
        points: settings.pointsEstimateEnabled,
        time: settings.timeEstimateEnabled,
        logging: true,
      },
      'PATCH',
    );
    for (const issue of group.issues) {
      console.log(`Importing ${issue.key} into ${project.ref}`);
      const input = issueInput(issue, columns, user.id, startField);
      const created = await planner<{ id: number }>(`${path}/issues`, input);
      await copyDetails(issue, created.id, input.description);
    }
  }
  console.log(`Imported ${projects.size} projects and ${issues.length} issues`);
}

if (import.meta.main) await main();
