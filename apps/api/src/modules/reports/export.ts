import ExcelJS from 'exceljs';
import { HttpError } from '#shared/lib';
import { listTimesheet } from './service';

type Report = Awaited<ReturnType<typeof listTimesheet>>;

export async function exportTimesheet(
  workspaceId: number,
  headers: Headers,
  query: { from: string; to: string; userId?: string },
  selfUserId?: string,
) {
  const items: Report['items'] = [];
  let report: Report | undefined;
  for (let page = 1; ; page++) {
    const result = await listTimesheet(
      workspaceId,
      headers,
      { ...query, page, pageSize: 100 },
      selfUserId,
    );
    const dayCount = (Date.parse(query.to) - Date.parse(query.from)) / 86400000 + 1;
    if (dayCount > 16381) throw new HttpError(400, 'Date range exceeds Excel column limit');
    if (result.total + result.authors.length * 3 + 2 > 1048576)
      throw new HttpError(400, 'Report exceeds Excel row limit');
    items.push(...result.items);
    report = result;
    if (!result.items.length || items.length >= result.total) break;
  }

  const dates: string[] = [];
  for (
    let day = new Date(`${query.from}T00:00:00Z`);
    day <= new Date(`${query.to}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    dates.push(day.toISOString().slice(0, 10));
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Its a Plan';
  const sheet = workbook.addWorksheet('Timesheet');
  sheet.getColumn(2).width = 40;
  const header = (row: ExcelJS.Row) => {
    row.font = { bold: true };
  };
  const hours = (row: ExcelJS.Row, firstColumn: number) => {
    for (let column = firstColumn; column <= dates.length + firstColumn; column++)
      row.getCell(column).numFmt = '0.##';
  };
  sheet.addRow(['Timesheet', report!.from, report!.to]);
  let authorId = '';
  for (const item of items) {
    if (item.userId !== authorId) {
      authorId = item.userId;
      const author = report!.authors.find(({ userId }) => userId === authorId)!;
      sheet.addRow(['Author', author.userName]);
      const headings = sheet.addRow(['Issue', 'Title', ...dates, 'Total (hours)']);
      header(headings);
    }
    const row = sheet.addRow([
      `${item.projectRef}-${item.sequenceNumber}`,
      item.title,
      ...dates.map((date) => (item.days[date] ?? 0) / 60),
      item.totalMinutes / 60,
    ]);
    hours(row, 3);
  }
  for (const author of report!.authors) {
    const row = sheet.addRow([
      'Author total',
      author.userName,
      ...dates.map((date) => (author.days[date] ?? 0) / 60),
      author.totalMinutes / 60,
    ]);
    header(row);
    hours(row, 3);
  }
  const total = sheet.addRow([
    'Report total',
    '',
    ...dates.map((date) => (report!.days[date] ?? 0) / 60),
    report!.totalMinutes / 60,
  ]);
  header(total);
  hours(total, 3);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
