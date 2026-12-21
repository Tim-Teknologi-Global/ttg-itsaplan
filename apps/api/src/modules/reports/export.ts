import ExcelJS from 'exceljs';
import { HttpError } from '#shared/lib';
import { exportEntries, reportTimeline, type WorklogFilters } from './worklog-report';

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
  query: WorklogFilters & { grouping?: string; bucket?: 'day' | 'week' | 'month' },
  selfUserId?: string,
) {
  const entries = await exportEntries(workspaceId, headers, query, maxRows - 4, selfUserId);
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
  if (query.bucket) {
    const timeline = await reportTimeline(workspaceId, headers, query, selfUserId, true);
    const periods = Object.keys(timeline.days).sort();
    if (periods.length + 2 > 16_384 || timeline.total + timeline.groups.length + 2 > maxRows)
      throw new HttpError(400, 'Timeline exceeds Excel limits');
    const grid = workbook.addWorksheet('Timeline', {
      views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }],
    });
    grid.columns = [{ width: 60 }, { width: 14 }, ...periods.map(() => ({ width: 14 }))];
    const heading = grid.addRow(['Group', 'Total hours', ...periods.map(excelDate)]);
    for (let index = 3; index <= periods.length + 2; index++)
      heading.getCell(index).numFmt = 'yyyy-mm-dd';
    band(heading, 'FF52677A');
    heading.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    const add = (label: string, totalMinutes: number, days: Record<string, number>) => {
      const row = grid.addRow([
        label,
        totalMinutes / 60,
        ...periods.map((period) => (days[period] ?? 0) / 60),
      ]);
      row.eachCell((cell, index) => {
        if (index > 1) cell.numFmt = '0.##';
      });
      return row;
    };
    const key = (groups: { id: string }[]) => JSON.stringify(groups.map(({ id }) => id));
    const subtotals = new Map(timeline.groups.map((row) => [key(row.groups), row]));
    const seen = new Set<string>();
    const label = (groups: { label: string }[]) =>
      groups.map(({ label }) => label || 'No initiative').join(' / ') || 'Summary';
    for (const row of timeline.items) {
      for (let depth = 1; depth < row.groups.length; depth++) {
        const prefix = key(row.groups.slice(0, depth));
        const subtotal = subtotals.get(prefix);
        if (!subtotal || seen.has(prefix)) continue;
        seen.add(prefix);
        band(add(label(subtotal.groups), subtotal.totalMinutes, subtotal.days), 'FFE8EDF2');
      }
      add(label(row.groups), row.totalMinutes, row.days);
    }
    const total = add('Total', timeline.totalMinutes, timeline.days);
    band(total, 'FFD5DEE7');
    total.font = { bold: true };
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
