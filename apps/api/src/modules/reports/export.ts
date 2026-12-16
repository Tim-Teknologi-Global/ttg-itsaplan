import ExcelJS from 'exceljs';
import { db, issue, issueWorklog, project, user } from '@repo/db';
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { scopedProjects, validateRange } from './service';

const maxRows = 1_048_576;
const periodDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const excelDate = (day: string) => new Date(`${day}T00:00:00Z`);

export async function exportTimesheet(
  workspaceId: number,
  headers: Headers,
  query: { from: string; to: string; userId?: string },
  selfUserId?: string,
) {
  validateRange(query.from, query.to);
  const ids = await scopedProjects(workspaceId, headers, selfUserId);
  const userId = selfUserId ?? query.userId;
  const entries = ids.length
    ? await db
        .select({
          userId: issueWorklog.userId,
          userName: user.name,
          projectName: project.name,
          projectKey: project.key,
          sequenceNumber: issue.sequenceNumber,
          title: issue.title,
          minutes: issueWorklog.minutes,
          spentOn: issueWorklog.spentOn,
          note: issueWorklog.note,
        })
        .from(issueWorklog)
        .innerJoin(issue, eq(issue.id, issueWorklog.issueId))
        .innerJoin(project, eq(project.id, issue.projectId))
        .innerJoin(user, eq(user.id, issueWorklog.userId))
        .where(
          and(
            inArray(issue.projectId, ids),
            gte(issueWorklog.spentOn, query.from),
            lte(issueWorklog.spentOn, query.to),
            userId ? eq(issueWorklog.userId, userId) : undefined,
          ),
        )
        .orderBy(asc(user.name), asc(user.id), asc(issueWorklog.spentOn), asc(issueWorklog.id))
        // A nonempty export also needs at least one user subtotal row.
        .limit(maxRows - 4)
    : [];
  const groups = new Map<string, typeof entries>();
  for (const entry of entries) {
    const group = groups.get(entry.userId);
    if (group) group.push(entry);
    else groups.set(entry.userId, [entry]);
  }
  if (entries.length + groups.size + 4 > maxRows)
    throw new HttpError(400, 'Report exceeds Excel row limit');

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Timesheet', { views: [{ state: 'frozen', ySplit: 3 }] });
  sheet.columns = [24, 32, 54, 22, 14, 60].map((width) => ({ width }));
  sheet.getColumn(4).numFmt = '0.##';
  sheet.getColumn(5).numFmt = 'yyyy-mm-dd';
  for (const column of [2, 3, 6])
    sheet.getColumn(column).alignment = { wrapText: true, vertical: 'top' };
  sheet.mergeCells('A1:F1');
  sheet.getCell('A1').value = 'Detailed timesheets';
  sheet.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF17365D' } };
  sheet.getRow(1).height = 26;
  sheet.mergeCells('A2:F2');
  sheet.getCell('A2').value =
    `Period: ${periodDate.format(excelDate(query.from))} – ${periodDate.format(excelDate(query.to))}`;
  sheet.getCell('A2').font = { color: { argb: 'FF52677A' } };

  const band = (row: ExcelJS.Row, argb: string) => {
    for (let col = 1; col <= 6; col++) {
      const cell = row.getCell(col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    }
  };
  const heading = sheet.addRow([
    'User',
    'Project',
    'Issue',
    'Time Spent, Hours',
    'Date',
    'Comment',
  ]);
  heading.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  band(heading, 'FF52677A');
  heading.height = 22;
  for (let col = 1; col <= 6; col++) heading.getCell(col).border = { bottom: { style: 'thin' } };

  let totalMinutes = 0;
  for (const group of groups.values()) {
    const minutes = group.reduce((sum, entry) => sum + entry.minutes, 0);
    totalMinutes += minutes;
    const subtotal = sheet.addRow([
      `${group[0]!.userName} (${group.length} ${group.length === 1 ? 'entry' : 'entries'})`,
      '',
      '',
      minutes / 60,
    ]);
    subtotal.font = { bold: true };
    subtotal.getCell(1).alignment = { wrapText: true };
    band(subtotal, 'FFE8EDF2');
    for (const [index, entry] of group.entries()) {
      const row = sheet.addRow([
        entry.userName,
        entry.projectName,
        `[${entry.projectKey}-${entry.sequenceNumber}] ${entry.title}`,
        entry.minutes / 60,
        excelDate(entry.spentOn),
        entry.note ?? undefined,
      ]);
      if (index % 2) band(row, 'FFF6F8FA');
    }
  }
  const total = sheet.addRow(['Total', '', '', totalMinutes / 60]);
  total.font = { bold: true };
  band(total, 'FFD5DEE7');
  for (let col = 1; col <= 6; col++) total.getCell(col).border = { top: { style: 'thin' } };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
