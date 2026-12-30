import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import type { developmentReport, weeklyReport } from './manager-reports';

export async function developmentXlsx(
  report: Awaited<ReturnType<typeof developmentReport>>,
  from: string,
  to: string,
) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Development');
  sheet.addRow([`${report.projectName} Development Report`]);
  sheet.addRow([`${from} – ${to}`]);
  sheet.addRow(['Date', 'Author', 'Task', 'Actual hours', 'Multiplier', 'Adjusted hours']);
  sheet.getRow(3).font = { bold: true };
  [14, 26, 64, 16, 14, 16].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  for (const i of [4, 5, 6]) sheet.getColumn(i).numFmt = '0.00';
  for (const row of report.rows)
    sheet.addRow([
      row.spentOn,
      row.userName,
      row.task,
      row.minutes / 60,
      row.multiplier,
      row.adjustedMinutes / 60,
    ]);
  sheet.addRow(['Total', '', '', report.totalMinutes / 60, '', report.adjustedMinutes / 60]).font =
    { bold: true };
  return Buffer.from(await book.xlsx.writeBuffer());
}

const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const escapeXml = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex -- XML permits tab, newline and carriage return.
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const paragraph = (text: string, size?: number) =>
  `<w:p><w:r>${size ? `<w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
const hours = (minutes: number) => (minutes / 60).toFixed(2);
const table = (label: string, rows: { name: string; minutes: number }[]) =>
  `<w:tbl><w:tblPr><w:tblBorders><w:bottom w:val="single"/><w:insideH w:val="single"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="6500"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>${paragraph(label, 22)}</w:tc><w:tc>${paragraph('Logged hours', 22)}</w:tc></w:tr>${rows.map((row) => `<w:tr><w:tc>${paragraph(row.name)}</w:tc><w:tc>${paragraph(hours(row.minutes))}</w:tc></w:tr>`).join('')}</w:tbl>`;

export async function weeklyDocx(report: Awaited<ReturnType<typeof weeklyReport>>) {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${wordType}.main+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  const notes = report.notes.trim()
    ? paragraph('PM notes', 28) +
      report.notes
        .split(/\r?\n/)
        .map((line) => paragraph(line))
        .join('')
    : '';
  zip.file(
    'word/document.xml',
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph('Weekly PM Report', 40)}${paragraph(report.teamName)}${paragraph(`Reporting period: ${report.from} – ${report.to}`)}${paragraph(`Prepared by: ${report.preparedBy}`)}${paragraph(`Total logged hours: ${hours(report.totalMinutes)}`)}${notes}${paragraph('Work logged by project', 28)}${table('Project', report.byProject)}${paragraph('Work logged by person', 28)}${table('Person', report.byPerson)}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
