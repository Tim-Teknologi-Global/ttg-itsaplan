import { pinnedFetch } from '../packages/net/src/index.ts';

const jql = 'assignee = currentUser() AND updated >= -7d ORDER BY updated DESC, key ASC';
const priorities = new Map([
  ['Highest', 'urgent'],
  ['High', 'high'],
  ['Medium', 'medium'],
  ['Low', 'low'],
  ['Lowest', 'low'],
]);

export interface JiraPerson {
  accountId?: string;
  displayName?: string;
  emailAddress?: string;
  active?: boolean;
  accountType?: string;
}

export interface JiraIssue {
  key: string;
  id: string;
  fields: {
    project: { key: string; name: string };
    summary: string;
    description: string | null;
    duedate?: string | null;
    security?: { id: string } | null;
    [field: `customfield_${number}`]: unknown;
    status: { name: string; statusCategory: { key: string } };
    priority?: { name: string } | null;
    reporter?: JiraPerson | null;
    assignee?: JiraPerson | null;
    attachment: { id: string; filename: string; size: number; mimeType?: string }[];
  };
}

export interface JiraComment {
  author?: JiraPerson;
  created: string;
  body: string;
  updated?: string;
  visibility?: unknown;
}

export interface JiraWorklog {
  author?: JiraPerson;
  started: string;
  timeSpentSeconds: number;
  created?: string;
  visibility?: unknown;
  comment?: string;
}

export interface JiraChange {
  author?: JiraPerson;
  created: string;
  items: { field: string; fieldId?: string; fromString: string | null; toString: string | null }[];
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

export function env(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name}`);
  return value;
}

let jiraPausedUntil = 0;

export function retryDelay(retryAfter: string | null, attempt: number, now = Date.now()) {
  if (retryAfter?.trim()) {
    const seconds = Number(retryAfter);
    const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - now;
    if (Number.isFinite(ms)) return Math.max(1000, ms);
  }
  return 1000 * 2 ** attempt;
}

// Jira v2 returns description and comment text instead of Atlassian document trees.
export async function jira(
  path: string,
  maxBytes = 16 * 1024 * 1024,
  version = 2,
  baseUrl = env('JIRA_BASE_URL'),
) {
  const site = baseUrl.replace(/\/$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.atlassian\.net$/i.test(site)) {
    throw new Error('Expected https://your-site.atlassian.net');
  }
  const credentials = Buffer.from(`${env('JIRA_EMAIL')}:${env('JIRA_API_TOKEN')}`);
  for (let attempt = 0; ; attempt++) {
    while (jiraPausedUntil > Date.now()) {
      await Bun.sleep(Math.min(60_000, jiraPausedUntil - Date.now()));
    }
    const response = await pinnedFetch(`${site}/rest/api/${version}/${path}`, {
      publicOnly: true,
      headers: { Authorization: `Basic ${credentials.toString('base64')}` },
      timeoutMs: 60000,
      maxBytes,
    });
    if (response.status === 200) return response;
    if (response.status === 429 && attempt < 4) {
      const delay = retryDelay(response.headers.get('Retry-After'), attempt);
      const until = Date.now() + delay;
      if (until > jiraPausedUntil) {
        jiraPausedUntil = until;
        console.warn(`Jira rate limit: pausing requests for ${Math.ceil(delay / 1000)}s`);
      }
      continue;
    }
    throw new Error(`Jira ${path.split('?')[0]}: HTTP ${response.status}`);
  }
}

export async function findStartField(site?: string) {
  const fields = (await (await jira('field', undefined, 2, site)).json()) as {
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

export async function search(startField?: `customfield_${number}`, queryText = jql, site?: string) {
  const issues: JiraIssue[] = [];
  const query = new URLSearchParams({
    jql: queryText,
    fields: `project,summary,description,status,priority,reporter,assignee,attachment,duedate,security${startField ? `,${startField}` : ''}`,
    maxResults: '50',
  });
  for (;;) {
    const response = await jira(`search/jql?${query}`, undefined, 2, site);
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

export function readApiOrigin(value: string) {
  const url = new URL(value);
  if (url.username || url.password) throw new Error('Do not put credentials in API_URL');
  return url.protocol === 'https:' ? url.origin : localApiOrigin(value);
}

export function plannerRead<T>(path: string) {
  return plannerRequest<T>(readApiOrigin(env('API_URL')), path, 'GET');
}

export function planner<T>(path: string, data?: object, method = data ? 'POST' : 'GET') {
  return plannerRequest<T>(localApiOrigin(env('API_URL')), path, method, data);
}

export class PlannerHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let plannerPausedUntil = 0;

export async function plannerRequest<T>(
  origin: string,
  path: string,
  method: string,
  data?: object,
  timeoutMs = 60_000,
): Promise<T> {
  const headers = new Headers({ 'x-api-key': env('ITSAPLAN_API_KEY') });
  if (data && !(data instanceof FormData)) headers.set('Content-Type', 'application/json');
  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error('Request must stay on API_URL origin');
  for (let attempt = 0; ; attempt++) {
    while (plannerPausedUntil > Date.now()) {
      await Bun.sleep(Math.min(60_000, plannerPausedUntil - Date.now()));
    }
    const response = await fetch(url, {
      method,
      headers,
      body: data instanceof FormData ? data : JSON.stringify(data),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const retryAfter = response.headers.get('Retry-After');
    if (response.status === 429 && attempt < 4) {
      const delay = retryDelay(retryAfter, attempt);
      const until = Date.now() + delay;
      if (until > plannerPausedUntil) {
        plannerPausedUntil = until;
        console.warn(`It's a Plan rate limit: pausing requests for ${Math.ceil(delay / 1000)}s`);
      }
      await response.body?.cancel();
      continue;
    }
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
      const detail = typeof body?.error === 'string' ? `: ${body.error.slice(0, 500)}` : '';
      throw new PlannerHttpError(
        response.status,
        `It's a Plan ${path}: HTTP ${response.status}${detail}`,
      );
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }
}

export async function* jiraRows<T>(
  path: string,
  key: string,
  version = 2,
  extra = '',
  baseUrl?: string,
) {
  let startAt = 0;
  for (;;) {
    const response = await jira(
      `${path}?startAt=${startAt}&maxResults=50${extra ? `&${extra}` : ''}`,
      undefined,
      version,
      baseUrl,
    );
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

export async function downloadJiraFile(
  file: JiraIssue['fields']['attachment'][number],
  site?: string,
) {
  const response = await jira(`attachment/content/${file.id}?redirect=false`, file.size, 2, site);
  const blob = await response.blob();
  if (blob.size !== file.size) throw new Error(`Incomplete attachment ${file.id}`);
  return blob;
}

export type JiraFile = JiraIssue['fields']['attachment'][number];

export async function uploadIssueFiles(
  issue: JiraIssue,
  path: string,
  request = planner,
  read: (file: JiraFile) => Promise<Blob> = downloadJiraFile,
  onError?: (file: JiraFile, error: unknown) => Promise<void>,
) {
  const files = new Map<string, string>();
  for (const file of issue.fields.attachment) {
    try {
      const form = new FormData();
      const blob = await read(file);
      form.append('file', blob, file.filename);
      const { url } = await request<{ url: string }>(`${path}/attachments`, form);
      if (!files.has(file.filename)) files.set(file.filename, `/media${url}`);
    } catch (error) {
      if (onError) {
        await onError(file, error);
        continue;
      }
      throw new Error(
        `${issue.key}: attachment ${JSON.stringify(file.filename)} (${file.mimeType || 'application/octet-stream'}, ${file.size} bytes): ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }
  return files;
}

export async function copyDetails(
  issue: JiraIssue,
  targetId: number,
  description: string,
  request = planner,
) {
  const path = `/issues/${targetId}`;
  const files = await uploadIssueFiles(issue, path, request);
  const resolved = inlineImages(description, files);
  if (resolved !== description) await request(path, { description: resolved }, 'PATCH');

  let comments = 0;
  let worklogs = 0;
  let changes = 0;
  for await (const comment of jiraRows<JiraComment>(`issue/${issue.id}/comment`, 'comments')) {
    await request(`${path}/comments`, {
      body: `${comment.author?.displayName ?? 'Jira user'} (${comment.created})\n\n${inlineImages(comment.body, files)}`,
    });
    comments++;
  }
  for await (const log of jiraRows<JiraWorklog>(`issue/${issue.id}/worklog`, 'worklogs')) {
    await request(`${path}/worklogs`, worklogInput(log));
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
      await request(`${path}/comments`, { body: header + text.slice(offset, offset + chunkSize) });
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
  assigneeUserId: string | null,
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
    const { path, columns, ref } = await createImportProject(teamProjects, key, group.name);
    for (const issue of group.issues) {
      console.log(`Importing ${issue.key} into ${ref}`);
      const input = issueInput(issue, columns, user.id, startField);
      const created = await planner<{ id: number }>(`${path}/issues`, input);
      await copyDetails(issue, created.id, input.description);
    }
  }
  console.log(`Imported ${projects.size} projects and ${issues.length} issues`);
}

export async function createImportProject(
  teamProjects: string,
  key: string,
  name: string,
  request = planner,
) {
  const { id, ref } = await request<{ id: number; ref: string }>(teamProjects, { key, name });
  const result = await loadImportProject({ id, ref }, request);
  const { path, project } = result;
  await request(
    `${path}/settings/estimates`,
    { points: project.pointsEstimateEnabled, time: project.timeEstimateEnabled, logging: true },
    'PATCH',
  );
  return result;
}

export async function loadImportProject(
  { id, ref }: { id: number; ref: string },
  request = planner,
) {
  const path = `/projects/${encodeURIComponent(ref)}`;
  const { columns, assignees, project } = await request<{
    columns: Column[];
    assignees: { userId: string; canAssign: boolean; kind: string }[];
    project: { id: number; pointsEstimateEnabled: boolean; timeEstimateEnabled: boolean };
  }>(path);
  if (project.id !== id) throw new Error(`Unexpected project for ${ref}`);
  return { id, path, ref, columns, assignees, project };
}

if (import.meta.main) await main();
