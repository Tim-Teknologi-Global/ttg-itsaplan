import ExcelJS from 'exceljs';
import { db, project, projectColumn, issueType, user } from '@repo/db';
import { eq } from 'drizzle-orm';
import { listAttachments } from '#modules/attachments/service';
import { HttpError } from '#shared/lib';
import { listIssueWatchers } from './watchers';
import { listWorklogs } from './worklogs';
import { listFeed, type FeedCursor } from './activity';
import { getIssueFieldValues, type IssueRow } from './service';

const maxDataRows = 1_048_575;
type Cell = string | number | boolean | Date | null | undefined;

async function issueSheets(issue: IssueRow) {
  const [
    [projectInfo],
    status,
    type,
    creator,
    assignee,
    watchers,
    worklogs,
    comments,
    fields,
    attachments,
  ] = await Promise.all([
    db
      .select({ name: project.name, key: project.key })
      .from(project)
      .where(eq(project.id, issue.projectId)),
    db
      .select({ name: projectColumn.name })
      .from(projectColumn)
      .where(eq(projectColumn.id, issue.columnId)),
    issue.typeId === null
      ? []
      : db.select({ name: issueType.name }).from(issueType).where(eq(issueType.id, issue.typeId)),
    personName(issue.createdByUserId),
    personName(issue.assigneeUserId),
    listIssueWatchers(issue.projectId, issue.id),
    listWorklogs(issue.id),
    allComments(issue.id),
    getIssueFieldValues(issue.id),
    listAttachments(issue.id),
  ]);
  const overview: [string, Cell][] = [
    ['Issue key', issue.identifier],
    ['Issue ID', issue.id],
    ['Summary', issue.title],
    ['Project', projectInfo?.name],
    ['Project key', projectInfo?.key],
    ['Issue type', type[0]?.name],
    ['Status', status[0]?.name],
    ['Priority', issue.priority],
    ['Creator', creator],
    ['Creator ID', issue.createdByUserId],
    ['Assignee', assignee],
    ['Assignee ID', issue.assigneeUserId],
    ['Created (UTC)', new Date(issue.createdAt)],
    ['Updated (UTC)', new Date(issue.updatedAt)],
    ['Start date', date(issue.startDate)],
    ['Due date', date(issue.dueDate)],
    ['Description', issue.description],
    ['Estimate points', issue.estimatePoints],
    ['Estimate minutes', issue.estimateMinutes],
    ['Time spent (hours)', issue.loggedMinutes / 60],
  ];
  return {
    overview,
    details: [
      sheetData(
        'Watchers',
        ['Name', 'User ID'],
        [28, 38],
        watchers.map((w) => [w.name, w.userId]),
      ),
      sheetData(
        'Comments',
        ['Author', 'Author ID', 'Posted (UTC)', 'Comment', 'Comment ID', 'Reply to'],
        [28, 38, 24, 80, 15, 15],
        comments.map((c) => [
          c.actorName,
          c.actorUserId,
          new Date(c.createdAt),
          c.body,
          c.id,
          c.replyToId,
        ]),
      ),
      sheetData(
        'Worklogs',
        ['Author', 'Author ID', 'Date', 'Hours', 'Note'],
        [28, 38, 16, 12, 80],
        worklogs.map((w) => [w.userName, w.userId, date(w.spentOn), w.minutes / 60, w.note]),
      ),
      sheetData(
        'Custom Fields',
        ['Field', 'Value', 'End', 'Option IDs', 'Member IDs'],
        [30, 48, 26, 25, 40],
        fields.map((f) => [
          f.name,
          f.value,
          f.valueEnd,
          f.optionIds.join(', '),
          f.userIds?.join(', '),
        ]),
      ),
      sheetData(
        'Attachments',
        ['Filename', 'Content type', 'Size (bytes)', 'Uploaded (UTC)'],
        [48, 32, 16, 24],
        attachments.map((a) => [a.filename, a.contentType, a.sizeBytes, new Date(a.createdAt)]),
      ),
    ],
  };
}

function sheetData(name: string, headers: string[], widths: number[], rows: Cell[][]) {
  return { name, headers, widths, rows };
}

export async function issueWorkbook(issue: IssueRow) {
  const { overview, details } = await issueSheets(issue);
  const workbook = new ExcelJS.Workbook();
  table(workbook, 'Overview', ['Field', 'Value'], [24, 86], overview).getColumn(1).font = {
    bold: true,
  };
  for (const sheet of details) table(workbook, sheet.name, sheet.headers, sheet.widths, sheet.rows);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function issuesWorkbook(issues: IssueRow[]) {
  const workbook = new ExcelJS.Workbook();
  const overviews: Cell[][] = [];
  let headers: string[] = ['Issue key', 'Issue ID'];
  const sheets = new Map<string, ReturnType<typeof sheetData>>();
  for (const issue of issues) {
    const { overview, details } = await issueSheets(issue);
    headers = overview.map(([label]) => label);
    overviews.push(overview.map(([, value]) => value));
    for (const { name, headers, widths, rows } of details) {
      const sheet =
        sheets.get(name) ??
        sheetData(name, ['Issue key', 'Issue ID', ...headers], [20, 12, ...widths], []);
      if (sheet.rows.length + rows.length > maxDataRows)
        throw new HttpError(400, 'Issue export exceeds Excel row limit');
      for (const row of rows) sheet.rows.push([issue.identifier, issue.id, ...row]);
      sheets.set(name, sheet);
    }
  }
  table(
    workbook,
    'Issues',
    headers,
    headers.map((header) => (['Summary', 'Description'].includes(header) ? 56 : 22)),
    overviews,
  );
  for (const sheet of sheets.values())
    table(workbook, sheet.name, sheet.headers, sheet.widths, sheet.rows);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function personName(id: string | null) {
  if (!id) return null;
  const [person] = await db.select({ name: user.name }).from(user).where(eq(user.id, id));
  return person?.name;
}

async function allComments(issueId: number) {
  const comments: Awaited<ReturnType<typeof listFeed>>['items'] = [];
  let cursor: FeedCursor | null = null;
  do {
    const page = await listFeed(issueId, { filter: 'comments', order: 'asc', limit: 100, cursor });
    for (const item of page.items) if (item.kind === 'comment') comments.push(item);
    if (comments.length > maxDataRows) throw new HttpError(400, 'Issue exceeds Excel row limit');
    cursor = page.nextCursor;
  } while (cursor);
  return comments;
}

function date(day: string | null) {
  return day ? new Date(`${day}T00:00:00Z`) : null;
}

function table(
  book: ExcelJS.Workbook,
  name: string,
  headers: string[],
  widths: number[],
  rows: Cell[][],
) {
  if (rows.length > maxDataRows) throw new HttpError(400, 'Issue exceeds Excel row limit');
  const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = widths.map((width) => ({
    width,
    style: { alignment: { wrapText: true, vertical: 'top' } },
  }));
  const heading = sheet.addRow(headers);
  heading.height = 22;
  heading.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  heading.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF52677A' } };
  for (const [index, values] of rows.entries()) {
    const row = sheet.addRow(
      values.map((value) => (typeof value === 'string' ? value.slice(0, 32_767) : value)),
    );
    row.eachCell((cell, col) => {
      if (values[col - 1] instanceof Date)
        cell.numFmt =
          headers[col - 1]?.includes('(UTC)') || String(values[0]).includes('(UTC)')
            ? 'yyyy-mm-dd hh:mm:ss'
            : 'yyyy-mm-dd';
      if (index % 2)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F8FA' } };
    });
  }
  return sheet;
}
