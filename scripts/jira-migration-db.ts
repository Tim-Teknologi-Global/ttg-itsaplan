import type { ActivityPayload, DbExecutor } from '../packages/db/src/index.ts';
import {
  inlineImages,
  type JiraChange,
  type JiraComment,
  type JiraPerson,
  type JiraWorklog,
} from './jira-poc.ts';

const actions = new Map([
  ['status', 'status'],
  ['assignee', 'assignee'],
  ['priority', 'priority'],
  ['summary', 'title'],
  ['description', 'description'],
  ['duedate', 'due_date'],
  ['due date', 'due_date'],
  ['start date', 'start_date'],
]);

export function historyAction(item: JiraChange['items'][number], startField?: string) {
  return startField && item.fieldId === startField
    ? 'start_date'
    : (actions.get((item.fieldId ?? item.field).toLowerCase()) ??
        actions.get(item.field.toLowerCase()));
}

export interface JiraDetails {
  comments: JiraComment[];
  worklogs: JiraWorklog[];
  changes: JiraChange[];
}

export async function writeIssueDetails(
  db: DbExecutor,
  issueId: number,
  details: JiraDetails,
  files: ReadonlyMap<string, string>,
  authorId: (person?: JiraPerson) => string | undefined,
  fallbackId: string,
  startField?: string,
) {
  const { issueActivity, issueWorklog } = await import('../packages/db/src/index.ts');
  const rows: (typeof issueActivity.$inferInsert)[] = [];
  let worklogs = 0;
  let fallbackWorklogs = 0;
  let history = 0;
  const unsupported = new Set<string>();
  const actor = (person?: JiraPerson) => ({
    actorUserId: authorId(person) ?? null,
    actorName: person?.displayName?.trim() || person?.accountId || 'Unknown Jira user',
  });
  for (const comment of details.comments) {
    if (comment.visibility) continue;
    rows.push({
      issueId,
      kind: 'comment',
      ...actor(comment.author),
      body: inlineImages(comment.body, files),
      createdAt: new Date(comment.created),
      editedAt:
        comment.updated && comment.updated !== comment.created ? new Date(comment.updated) : null,
    });
  }
  const comments = rows.length;
  for (const log of details.worklogs) {
    if (log.visibility) continue;
    const mapped = authorId(log.author);
    const userId = mapped ?? fallbackId;
    if (!mapped) fallbackWorklogs++;
    const createdAt = new Date(log.created ?? log.started);
    const minutes = Math.max(1, Math.round(log.timeSpentSeconds / 60));
    const spentOn = log.started.slice(0, 10);
    const note = [!mapped && `Jira author: ${actor(log.author).actorName}`, log.comment]
      .filter(Boolean)
      .join('\n\n');
    const [entry] = await db
      .insert(issueWorklog)
      .values({ issueId, userId, createdAt, minutes, spentOn, note: note || null })
      .returning({ id: issueWorklog.id });
    rows.push({
      issueId,
      kind: 'activity',
      action: 'worklog',
      actorUserId: userId,
      actorName: actor(log.author).actorName,
      createdAt,
      payload: { to: { id: entry.id, value: `${minutes}m`, date: spentOn } },
    });
    worklogs++;
  }
  for (const change of details.changes) {
    for (const item of change.items) {
      const action = historyAction(item, startField);
      if (!action) {
        unsupported.add(item.field);
        continue;
      }
      const payload: ActivityPayload = {
        from: { value: item.fromString },
        to: { value: item.toString },
      };
      rows.push({
        issueId,
        kind: 'activity',
        action,
        ...actor(change.author),
        createdAt: new Date(change.created),
        payload,
      });
      history++;
    }
  }
  for (let offset = 0; offset < rows.length; offset += 500) {
    await db.insert(issueActivity).values(rows.slice(offset, offset + 500));
  }
  return {
    comments,
    worklogs,
    fallbackWorklogs,
    history,
    restricted: details.comments.length + details.worklogs.length - comments - worklogs,
    unsupported: [...unsupported].sort(),
  };
}
