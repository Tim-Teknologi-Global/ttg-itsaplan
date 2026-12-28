import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JiraDetails } from './jira-migration-db.ts';
import { downloadJiraFile, jiraRows, type JiraFile, type JiraIssue } from './jira-poc.ts';

export async function stageIssue(
  dir: string,
  site: string,
  issue: JiraIssue,
  onDownloadError?: (file: JiraFile, error: unknown) => Promise<void>,
) {
  const details: JiraDetails = {
    comments: await Array.fromAsync(jiraRows(`issue/${issue.id}/comment`, 'comments', 2, '', site)),
    worklogs: await Array.fromAsync(jiraRows(`issue/${issue.id}/worklog`, 'worklogs', 2, '', site)),
    changes: await Array.fromAsync(jiraRows(`issue/${issue.id}/changelog`, 'values', 3, '', site)),
  };
  await Bun.write(join(dir, `${encodeURIComponent(issue.id)}.json`), JSON.stringify(details));
  for (const file of issue.fields.attachment) {
    let blob: Blob;
    try {
      blob = await downloadJiraFile(file, site);
    } catch (error) {
      if (!onDownloadError) throw error;
      await onDownloadError(file, error);
      continue;
    }
    await Bun.write(stagedFile(dir, issue, file.id), blob);
  }
}

export function stagedFile(dir: string, issue: JiraIssue, fileId: string) {
  return join(dir, `${encodeURIComponent(issue.id)}-${encodeURIComponent(fileId)}.bin`);
}

export async function withJiraStage<T>(run: (dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), 'jira-migration-'));
  try {
    await chmod(dir, 0o700);
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function stagedDetails(dir: string, issue: JiraIssue) {
  return (await Bun.file(join(dir, `${encodeURIComponent(issue.id)}.json`)).json()) as JiraDetails;
}
