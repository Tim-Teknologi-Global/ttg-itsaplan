import { mkdir, open } from 'node:fs/promises';
import { accountOverrides, assigneeOverrides, jiraAccountsByEmail } from './jira-account-map.ts';
import {
  destination,
  migrationSites,
  type MigrationSite,
  localMatch,
  migrationDays,
  migrationJql,
  verifyJiraAccount,
  type LocalUser,
} from './jira-migration-common.ts';
import {
  createImportProject,
  env,
  findStartField,
  groupIssues,
  jiraRows,
  inlineImages,
  issueInput,
  localApiOrigin,
  plannerRequest,
  projectsToReplace,
  search,
  uploadIssueFiles,
  type JiraFile,
  type JiraIssue,
  type JiraPerson,
} from './jira-poc.ts';
import { writeIssueDetails } from './jira-migration-db.ts';
import { stagedDetails, stagedFile, stageIssue, withJiraStage } from './jira-stage.ts';

export function migrationOrigin(value: string) {
  const url = new URL(value);
  if (url.href === 'https://api-itsaplan.backstage.my.id/') return url.origin;
  if (url.href === `${url.origin}/`) {
    try {
      return localApiOrigin(value);
    } catch {
      // Only the known hosted API and a loopback API are migration targets.
    }
  }
  throw new Error('Set API_URL to a loopback origin or https://api-itsaplan.backstage.my.id');
}

export function projectMembers(
  issues: { key: string }[],
  matches: ReadonlyMap<string, LocalUser | null>,
) {
  const members = new Map<string, LocalUser>();
  for (const issue of issues) {
    const user = matches.get(issue.key);
    if (user) members.set(user.id, user);
  }
  return [...members.values()];
}

export async function importBatch<T>(
  items: T[],
  concurrency: number,
  run: (item: T) => Promise<void>,
) {
  let next = 0;
  let stopped = false;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (!stopped && next < items.length) {
      try {
        await run(items[next++]);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  });
  const results = await Promise.allSettled(workers);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason as unknown;
}

export function migrationQuery(all: boolean, keys: string[]) {
  if (!keys.length || keys.some((key) => !/^[A-Z][A-Z0-9]{0,9}$/.test(key)))
    throw new Error('Expected a non-empty list of valid Jira project keys');
  const scope = `project IN (${keys.map((key) => `"${key}"`).join(', ')})`;
  return all ? `${scope} ORDER BY updated DESC, key ASC` : `${scope} AND ${migrationJql}`;
}

export function invalidDueDate(startDate?: string, dueDate?: string) {
  return Boolean(startDate && dueDate && dueDate < startDate);
}

export function destinationKey(target: MigrationSite, key: string) {
  // Bitzania already has a native UFI project.
  return target.teamName === 'Bitzania' && key === 'UFI' ? 'BZUFI' : key;
}

export function replacementTargets<T extends { key: string; name: string }>(
  projects: ReadonlyMap<string, { name: string; issues: unknown[] }>,
  existing: T[],
  replace: boolean,
) {
  const targets = projectsToReplace(projects, existing, replace);
  for (const project of targets) {
    const source = projects.get(project.key);
    if (source?.name !== project.name)
      throw new Error(`Refusing name-only replacement of ${project.key}`);
    if (!source.issues.length)
      throw new Error(`Refusing to replace ${project.key} with an empty Jira project`);
  }
  return targets;
}

async function main() {
  const [mode = '--check', ...flags] = Bun.argv.slice(2);
  if (
    !['--check', '--apply'].includes(mode) ||
    flags.some(
      (flag) =>
        !['--replace', '--all', '--skip-attachment-errors', '--skip-issue-errors'].includes(flag),
    ) ||
    new Set(flags).size !== flags.length
  ) {
    throw new Error(
      'Usage: bun run scripts/jira-migrate.ts [--check | --apply] [--all] [--replace] [--skip-attachment-errors] [--skip-issue-errors]',
    );
  }
  if (flags.includes('--replace') && !flags.includes('--all')) {
    throw new Error('Project replacement requires --all to preserve older issues');
  }
  if (mode === '--check') {
    for (const target of migrationSites) {
      try {
        await prepare(target, flags);
      } catch (error) {
        console.error(
          `${target.teamName}: ${error instanceof Error ? error.message : String(error)}`,
        );
        process.exitCode = 1;
      }
    }
    return;
  }
  await mkdir('.temp', { recursive: true, mode: 0o700 });
  const reportPath = `.temp/jira-migration-errors-${Date.now()}.jsonl`;
  const report = await open(reportPath, 'ax', 0o600);
  console.log(`Migration error report: ${reportPath}`);
  const { db } = await import('../packages/db/src/index.ts');
  let current: MigrationSite | undefined;
  try {
    await withJiraStage(async (root) => {
      const imports = new Map<MigrationSite, () => Promise<void>>();
      for (const target of migrationSites) {
        current = target;
        const dir = `${root}/${target.teamId}`;
        await mkdir(dir, { mode: 0o700 });
        const apply = await prepare(target, flags, { db, dir, report, reportPath });
        if (apply) imports.set(target, apply);
      }
      for (const [target, apply] of imports) {
        current = target;
        await apply();
      }
    });
  } catch (error) {
    await report.appendFile(
      `${JSON.stringify({ kind: 'fatal', site: current?.site, team: current?.teamName, error: error instanceof Error ? error.message : String(error) })}\n`,
    );
    throw error;
  } finally {
    await report.close();
    await db.$client.end();
  }
}

async function prepare(
  target: MigrationSite,
  flags: string[],
  run?: {
    db: (typeof import('../packages/db/src/index.ts'))['db'];
    dir: string;
    report: Awaited<ReturnType<typeof open>>;
    reportPath: string;
  },
) {
  const { site } = target;
  console.log(`${site} -> ${target.teamName} (#${target.teamId})`);
  const all = flags.includes('--all');
  const skipAttachments = flags.includes('--skip-attachment-errors');
  const skipIssues = flags.includes('--skip-issue-errors');
  const blocked = new Map<JiraFile, string>();
  const concurrency = Number(process.env.JIRA_MIGRATION_CONCURRENCY?.trim() || '5');
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) {
    throw new Error('JIRA_MIGRATION_CONCURRENCY must be an integer from 1 to 20');
  }
  const origin = migrationOrigin(env('API_URL'));
  const uploadUrl = process.env.JIRA_UPLOAD_API_URL?.trim();
  const uploadOrigin = uploadUrl ? localApiOrigin(uploadUrl) : origin;
  const uploadRequest = <T>(path: string, data?: object) => {
    if (!run) throw new Error('Preflight is read-only');
    return plannerRequest<T>(uploadOrigin, path, 'POST', data, 30 * 60_000);
  };
  const request = <T>(path: string, data?: object, method = data ? 'POST' : 'GET') => {
    if (!run && method !== 'GET') throw new Error('Preflight is read-only');
    return plannerRequest<T>(origin, path, method, data);
  };
  const overrides = accountOverrides(jiraAccountsByEmail);
  const assignees = assigneeOverrides();
  await verifyJiraAccount(site);
  const { team, users, teamMemberIds } = await destination(request, target);
  const teamProjects = `/teams/${team.id}/projects`;
  type ProjectOption = { id: number; key: string; name: string };
  const existing = await request<ProjectOption[]>(`${teamProjects}/options`);
  if (uploadOrigin !== origin) {
    const me = '/me';
    type Account = { user?: { id: string; email: string } };
    const hosted = await request<Account>(me);
    const local = await plannerRequest<Account>(uploadOrigin, me, 'GET');
    if (
      !hosted.user ||
      hosted.user.id !== local.user?.id ||
      hosted.user.email !== local.user.email
    ) {
      throw new Error('Local upload API does not recognize the same account as API_URL');
    }
    const localProjects = await plannerRequest<ProjectOption[]>(
      uploadOrigin,
      `${teamProjects}/options`,
      'GET',
    );
    const localById = new Map(localProjects.map((project) => [project.id, project]));
    if (
      localProjects.length !== existing.length ||
      existing.some(({ id, key, name }) => {
        const project = localById.get(id);
        return project?.key !== key || project.name !== name;
      })
    ) {
      throw new Error(`Local upload API does not match the ${team.name} project list from API_URL`);
    }
  }
  console.log(`Migration API: ${origin}; attachments: ${uploadOrigin}`);
  const sourceProjects = await Array.fromAsync(
    jiraRows<{ key: string; name: string }>('project/search', 'values', 3, 'orderBy=key', site),
  );
  const keys = sourceProjects.map(({ key }) => key);
  const startField = await findStartField(site);
  if (!startField) console.log('No Jira Start date field found; start dates will be omitted');
  const issues = await search(startField, migrationQuery(all, keys), site);
  const secured = issues.filter((issue) => issue.fields.security);
  if (secured.length) {
    throw new Error(
      `Cannot preserve Jira issue security for: ${secured.map(({ key }) => key).join(', ')}`,
    );
  }
  if (issues.length) {
    const storage = await request<{ maxAttachmentMb: number; attachmentMimeTypes: string[] }>(
      '/god/storage-settings',
    );
    const allowedTypes = storage.attachmentMimeTypes;
    const problems: string[] = [];
    const missingTypes = new Set<string>();
    let largestBytes = 0;
    for (const issue of issues) {
      for (const file of issue.fields.attachment) {
        const type = (file.mimeType || 'application/octet-stream')
          .split(';')[0]
          .trim()
          .toLowerCase();
        const allowed =
          /^[\w.+-]+\/[\w.+-]+$/.test(type) &&
          (!allowedTypes.length ||
            allowedTypes.some((pattern) =>
              pattern.endsWith('/*') ? type.startsWith(pattern.slice(0, -1)) : type === pattern,
            ));
        largestBytes = Math.max(largestBytes, file.size);
        const reasons: string[] = [];
        if (!file.size) reasons.push('empty file');
        if (file.size > storage.maxAttachmentMb * 1024 ** 2) {
          reasons.push(
            `${(file.size / 1024 ** 2).toFixed(2)} MiB exceeds ${storage.maxAttachmentMb} MB`,
          );
        }
        if (!allowed) {
          missingTypes.add(type);
          reasons.push(`disallowed type ${type}`);
        }
        if (reasons.length) {
          blocked.set(file, reasons.join('; '));
          problems.push(`${issue.key}: ${JSON.stringify(file.filename)} (${reasons.join('; ')})`);
        }
      }
    }
    if (problems.length) {
      for (const problem of problems) console.error(problem);
      if (missingTypes.size)
        console.error(`Disallowed MIME types: ${[...missingTypes].sort().join(', ')}`);
      const requiredMb = Math.ceil(largestBytes / 1024 ** 2);
      if (requiredMb > storage.maxAttachmentMb) {
        console.error(
          `Set the hosted attachment size limit to at least ${requiredMb} MB to fit the largest file.`,
        );
      }
      if (!skipAttachments) {
        throw new Error(
          `${problems.length} attachments would fail hosted storage validation. No projects were changed.`,
        );
      }
      console.warn(`${problems.length} attachments will be skipped.`);
    }
  }
  const projects = new Map<string, { name: string; issues: typeof issues }>();
  const grouped = groupIssues(issues);
  for (const { key, name } of sourceProjects) {
    const group = grouped.get(key);
    if (!group && !all) continue;
    const mappedKey = destinationKey(target, key);
    if (projects.has(mappedKey)) throw new Error(`Duplicate destination project ${mappedKey}`);
    projects.set(mappedKey, { issues: group?.issues ?? [], name: `[2026] ${name}` });
  }
  if (issues.some((issue) => !keys.includes(issue.fields.project.key)))
    throw new Error('Jira returned an issue outside the selected site projects');
  const targets = replacementTargets(projects, existing, flags.includes('--replace'));
  if (targets.length && team.role !== 'owner')
    throw new Error('Only a team owner can replace projects');
  const unavailable = new Set<string>();
  const matches = new Map(
    issues.map((issue) => {
      const person = issue.fields.assignee;
      const user = person && localMatch(person, users, assignees);
      const eligible = user && user.active && teamMemberIds.has(user.id) ? user : null;
      if (person && !eligible) {
        const mappedEmail = person.accountId && assignees[person.accountId];
        if (mappedEmail) unavailable.add(mappedEmail);
        else console.warn(`${team.name}.${issue.key}: no mapped assignee, leaving unassigned`);
      }
      return [issue.key, eligible];
    }),
  );
  if (unavailable.size) {
    const message = `Missing active ${team.name} memberships: ${[...unavailable].join(', ')}`;
    if (run) throw new Error(message);
    console.error(message);
    process.exitCode = 1;
  }
  for (const project of targets)
    console.log(
      `Permanently delete ${team.ref}.${project.key} (${project.name}, ID ${project.id})`,
    );
  for (const [key, group] of projects) {
    console.log(`Create ${team.ref}.${key} (${group.name}): ${group.issues.length} issues`);
    for (const member of projectMembers(group.issues, matches)) {
      console.log(`  Ensure project membership for ${member.email}`);
    }
  }
  console.log(
    `${issues.length} issues (${all ? 'all history' : `updated in the last ${migrationDays} days`}) across ${projects.size} Jira projects -> ${origin}, ${team.name} (#${team.id})`,
  );
  const adjustedIssues = issues.filter(({ fields }) => {
    const start = startField && fields[startField];
    return invalidDueDate(
      typeof start === 'string' ? start : undefined,
      fields.duedate ?? undefined,
    );
  });
  if (adjustedIssues.length) {
    console.log(
      `${adjustedIssues.length} issues will keep their start date and omit an earlier due date`,
    );
  }
  console.log(`Import concurrency: ${concurrency} issues per project`);
  if (!run || !projects.size) return;

  const { user: keyOwner } = await request<{ user: { id: string; email: string } }>('/me');
  const { db, dir, report, reportPath } = run;
  let skipped = 0;
  let failedIssues = 0;
  async function logFailure(data: object, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await report.appendFile(
      `${JSON.stringify({ site, team: team.name, ...data, error: message })}\n`,
    );
  }
  const write = await stage(
    db,
    async (issueKey, file, stage, error, issueId) => {
      await logFailure(
        {
          kind: 'attachment',
          issueKey,
          issueId,
          id: file.id,
          filename: file.filename,
          mimeType: file.mimeType,
          size: file.size,
          stage,
        },
        error,
      );
      skipped++;
    },
    async (issue, stage, error, issueId) => {
      const startDate = startField && issue.fields[startField];
      await logFailure(
        {
          kind: 'issue',
          issueKey: issue.key,
          jiraId: issue.id,
          issueId,
          stage,
          startDate,
          dueDate: issue.fields.duedate,
        },
        error,
      );
      if (!skipIssues) throw error;
      failedIssues++;
      console.warn(`${issue.key}: failed ${stage}; see ${reportPath}`);
    },
    (issue, startDate, dueDate) =>
      logFailure(
        { kind: 'date-adjustment', issueKey: issue.key, jiraId: issue.id, startDate, dueDate },
        'Omitted due date earlier than start date',
      ),
  );
  return async () => {
    await write();
    console.log(
      `${team.name}: Imported ${issues.length - failedIssues}/${issues.length} issues across ${projects.size} projects; ${failedIssues} issues failed or partial, ${skipped} attachments skipped`,
    );
  };

  async function stage(
    db: (typeof import('../packages/db/src/index.ts'))['db'],
    recordFailure: (
      issueKey: string,
      file: JiraFile,
      stage: string,
      error: unknown,
      issueId?: number,
    ) => Promise<void>,
    recordIssueFailure: (
      issue: JiraIssue,
      stage: string,
      error: unknown,
      issueId?: number,
    ) => Promise<void>,
    recordDateAdjustment: (issue: JiraIssue, startDate?: string, dueDate?: string) => Promise<void>,
  ) {
    const dbOwner = await db.query.user.findFirst({
      where: (row, { eq }) => eq(row.id, keyOwner.id),
    });
    const dbTeam = await db.query.team.findFirst({ where: (row, { eq }) => eq(row.id, team.id) });
    const dbProjects = await db.query.project.findMany({
      where: (row, { eq }) => eq(row.teamId, team.id),
    });
    if (
      dbOwner?.email !== keyOwner.email ||
      dbTeam?.name !== team.name ||
      dbProjects.length !== existing.length ||
      existing.some(
        (project) =>
          !dbProjects.some(
            (row) => row.id === project.id && row.key === project.key && row.name === project.name,
          ),
      )
    ) {
      throw new Error('DATABASE_URL does not match the account, team and projects from API_URL');
    }
    const authorId = (person?: JiraPerson) =>
      person ? localMatch(person, users, overrides)?.id : undefined;
    console.log(`Staging ${issues.length} Jira issues before any project deletion`);
    let staged = 0;
    const stagingFailures = new Set<string>();
    await importBatch(issues, concurrency, async (issue) => {
      for (const file of issue.fields.attachment) {
        const reason = blocked.get(file);
        if (reason) await recordFailure(issue.key, file, 'preflight', reason);
      }
      issue.fields.attachment = issue.fields.attachment.filter((file) => !blocked.has(file));
      const failed = new Set<JiraFile>();
      try {
        await stageIssue(
          dir,
          site,
          issue,
          skipAttachments
            ? async (file, error) => {
                await recordFailure(issue.key, file, 'download', error);
                failed.add(file);
              }
            : undefined,
        );
      } catch (error) {
        await recordIssueFailure(issue, 'stage', error);
        stagingFailures.add(issue.id);
        return;
      }
      issue.fields.attachment = issue.fields.attachment.filter((file) => !failed.has(file));
      if (++staged % 25 === 0) console.log(`Staged ${staged}/${issues.length} issues`);
    });
    console.log(`Staged ${staged}/${issues.length} Jira issues and their attachments`);
    for (const [key, group] of projects) {
      if (group.issues.length && group.issues.every((issue) => stagingFailures.has(issue.id))) {
        throw new Error(`No issues staged for ${key}; no projects were replaced`);
      }
    }
    return async () => {
      for (const [key, group] of projects) {
        const previous = targets.find((project) => project.key === key);
        if (previous) {
          const current = await db.query.project.findFirst({
            where: (row, { eq }) => eq(row.id, previous.id),
          });
          if (
            !current ||
            current.teamId !== team.id ||
            current.key !== key ||
            current.name !== group.name
          )
            throw new Error(`Project changed after preflight: ${team.name}.${key}`);
          await request<void>(`${teamProjects}/${previous.id}`, undefined, 'DELETE');
        }
        const {
          id: projectId,
          path,
          columns,
          assignees,
        } = await createImportProject(teamProjects, key, group.name, request);
        const currentMembers = new Set(
          assignees.filter((person) => person.kind === 'member').map((person) => person.userId),
        );
        for (const member of projectMembers(group.issues, matches)) {
          if (currentMembers.has(member.id)) continue;
          await request<void>(`${path}/members`, { userId: member.id, role: 'member' });
          console.log(`Added ${member.email} as a member of ${key}`);
        }
        await importBatch(group.issues, concurrency, async (issue) => {
          if (stagingFailures.has(issue.id)) return;
          let input: ReturnType<typeof issueInput>;
          try {
            input = issueInput(issue, columns, matches.get(issue.key)?.id ?? null, startField);
          } catch (error) {
            await recordIssueFailure(issue, 'transform', error);
            return;
          }
          if (invalidDueDate(input.startDate, input.dueDate)) {
            await recordDateAdjustment(issue, input.startDate, input.dueDate);
            input.dueDate = undefined;
          }
          const person = issue.fields.assignee;
          if (person)
            input.description = `Jira assignee: ${person.displayName ?? person.accountId ?? 'Unknown'}\n${input.description}`;
          let created: { id: number };
          try {
            created = await request<{ id: number }>(`${path}/issues`, input);
          } catch (error) {
            await recordIssueFailure(issue, 'create', error);
            return;
          }
          const stored = await db.query.issue.findFirst({
            where: (row, { eq }) => eq(row.id, created.id),
          });
          if (stored?.title !== input.title || stored.projectId !== projectId) {
            throw new Error(
              `Created issue ${created.id} does not match ${issue.key} in DATABASE_URL`,
            );
          }
          const issuePath = `/issues/${created.id}`;
          if (uploadOrigin !== origin && issue.fields.attachment.length) {
            const localIssue = await plannerRequest<{
              id: number;
              projectId: number;
              title: string;
            }>(uploadOrigin, issuePath, 'GET');
            if (
              localIssue.id !== created.id ||
              localIssue.projectId !== projectId ||
              localIssue.title !== input.title
            ) {
              throw new Error(`Local upload API does not match destination issue #${created.id}`);
            }
          }
          const files = await uploadIssueFiles(
            issue,
            issuePath,
            uploadRequest,
            async (file) => Bun.file(stagedFile(dir, issue, file.id), { type: file.mimeType }),
            skipAttachments
              ? (file, error) => recordFailure(issue.key, file, 'upload', error, created.id)
              : undefined,
          );
          const description = inlineImages(input.description, files);
          if (description !== input.description) {
            try {
              await request(issuePath, { description }, 'PATCH');
            } catch (error) {
              await recordIssueFailure(issue, 'description', error, created.id);
              return;
            }
          }
          let result: Awaited<ReturnType<typeof writeIssueDetails>>;
          try {
            const details = await stagedDetails(dir, issue);
            result = await db.transaction((tx) =>
              writeIssueDetails(tx, created.id, details, files, authorId, keyOwner.id, startField),
            );
          } catch (error) {
            await recordIssueFailure(issue, 'details', error, created.id);
            return;
          }
          console.log(
            `${issue.key} -> #${created.id}: ${result.comments} comments, ${result.worklogs} worklogs, ${result.history} history entries, ${files.size} attachment names`,
          );
          if (result.fallbackWorklogs)
            console.log(
              `${issue.key}: ${result.fallbackWorklogs} unmapped worklogs credited to ${keyOwner.email}`,
            );
          if (result.restricted)
            console.log(`${issue.key}: skipped ${result.restricted} restricted comments/worklogs`);
          if (result.unsupported.length)
            console.log(`${issue.key}: skipped history fields: ${result.unsupported.join(', ')}`);
          try {
            await request(issuePath);
            await request(`${issuePath}/feed`);
            await request(`${issuePath}/worklogs`);
          } catch (error) {
            await recordIssueFailure(issue, 'verify', error, created.id);
          }
        });
      }
    };
  }
}

if (import.meta.main) await main();
