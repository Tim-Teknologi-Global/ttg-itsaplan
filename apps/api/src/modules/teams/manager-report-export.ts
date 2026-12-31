import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { escapeXml, reportChart } from './manager-report-chart';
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
const relationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relationships = (body: string) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${body}</Relationships>`;
const paragraph = (text: string, size?: number) =>
  `<w:p><w:r>${size ? `<w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr>` : ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
const title = (text: string) => paragraph(text, 28);
const hours = (minutes: number) => (minutes / 60).toFixed(2);
const percent = (part: number, total: number) =>
  total ? `${((100 * part) / total).toFixed(2)}%` : '—';
const wordTable = (headers: string[], rows: string[][]) =>
  `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:bottom w:val="single"/><w:insideH w:val="single"/></w:tblBorders></w:tblPr><w:tblGrid>${headers.map(() => '<w:gridCol/>').join('')}</w:tblGrid>${[headers, ...rows].map((row, i) => `<w:tr>${i === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${row.map((cell) => `<w:tc>${paragraph(cell, i === 0 ? 20 : undefined)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;

export async function weeklyDocx(report: Awaited<ReturnType<typeof weeklyReport>>) {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${wordType}.main+xml"/></Types>`,
  );
  zip.file(
    '_rels/.rels',
    relationships(
      `<Relationship Id="rId1" Type="${relationship}/officeDocument" Target="word/document.xml"/>`,
    ),
  );
  const images: string[] = [];
  async function chart(
    mode: Parameters<typeof reportChart>[0],
    rows: Parameters<typeof reportChart>[1],
    series: string[],
  ) {
    const rendered = await reportChart(mode, rows.slice(0, 12), series);
    if (!rendered) return '';
    const id = images.length + 1;
    const path = `media/chart${id}.png`;
    images.push(`<Relationship Id="rId${id}" Type="${relationship}/image" Target="${path}"/>`);
    zip.file(`word/${path}`, rendered.image);
    const x = 5_750_000;
    const y = Math.round((x * rendered.height) / rendered.width);
    return `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${x}" cy="${y}"/><wp:docPr id="${id}" name="Chart ${id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Chart ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${x}" cy="${y}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }
  const body = [
    paragraph('Weekly PM Report', 40),
    paragraph(report.teamName),
    paragraph(`Reporting period: ${report.from} – ${report.to}`),
    paragraph(`Prepared by: ${report.preparedBy}`),
    paragraph(`Total logged hours: ${hours(report.totalMinutes)}`),
  ];
  if (report.notes.trim())
    body.push(title('PM notes'), ...report.notes.split(/\r?\n/).map((line) => paragraph(line)));
  for (const [label, rows] of [
    ['Project', report.byProject],
    ['Person', report.byPerson],
  ] as const) {
    const visual = rows.slice(0, 11).map(({ name, minutes }) => ({ name, values: [minutes] }));
    if (rows.length > 11)
      visual.push({
        name: 'Other',
        values: [rows.slice(11).reduce((sum, row) => sum + row.minutes, 0)],
      });
    body.push(
      title(`Work logged by ${label.toLowerCase()}`),
      await chart('pie', visual, ['Logged hours']),
      wordTable(
        [label, 'Logged h', 'Share'],
        [...rows, { name: 'Total', minutes: report.totalMinutes }].map((row) => [
          row.name,
          hours(row.minutes),
          percent(row.minutes, report.totalMinutes),
        ]),
      ),
    );
  }
  const total = report.utilization.reduce(
    (sum, row) => ({
      name: 'Total',
      loggedMinutes: sum.loggedMinutes + row.loggedMinutes,
      standupMinutes: sum.standupMinutes + row.standupMinutes,
      meetingMinutes: sum.meetingMinutes + row.meetingMinutes,
      capacityMinutes: sum.capacityMinutes + row.capacityMinutes,
    }),
    { name: 'Total', loggedMinutes: 0, standupMinutes: 0, meetingMinutes: 0, capacityMinutes: 0 },
  );
  body.push(
    title('Utilization'),
    paragraph(`Target: ${report.targetPercent}%`),
    ...(report.projectFiltered
      ? [
          paragraph(
            'The project filter limits logged and planned project hours. Capacity and meeting allowances are team-wide.',
          ),
        ]
      : []),
    wordTable(
      ['Person', 'Logged h', 'Standup h', 'Meeting h', 'Accounted h', 'Capacity h', 'Utilization'],
      [...report.utilization, total].map((row) => {
        const accounted = row.loggedMinutes + row.standupMinutes + row.meetingMinutes;
        return [
          row.name,
          hours(row.loggedMinutes),
          hours(row.standupMinutes),
          hours(row.meetingMinutes),
          hours(accounted),
          hours(row.capacityMinutes),
          percent(accounted, row.capacityMinutes),
        ];
      }),
    ),
  );
  const people = report.availability[0]?.people ?? [];
  const top = people.slice(0, 11);
  const rest = people.length > top.length;
  body.push(
    title('Weekly availability (team-wide)'),
    paragraph(`Scheduled issues without estimates: ${report.unestimatedIssues}`),
    await chart(
      'stacked',
      report.availability.map((week) => ({
        name: week.from,
        values: [
          ...week.people.slice(0, top.length).map((row) => row.availableMinutes),
          ...(rest
            ? [week.people.slice(top.length).reduce((sum, row) => sum + row.availableMinutes, 0)]
            : []),
        ],
      })),
      [...top.map(({ name }) => name), ...(rest ? ['Other people'] : [])],
    ),
  );
  const totals = people.map(({ name }, index) => ({
    name,
    values: [
      report.availability.reduce((sum, week) => sum + week.people[index].availableMinutes, 0),
    ],
  }));
  body.push(
    title('Total availability over four weeks'),
    await chart('bars', totals, ['Available hours']),
    wordTable(
      ['Person', 'Available h'],
      totals.map((row) => [row.name, hours(row.values[0])]),
    ),
  );
  for (const week of report.availability) {
    body.push(
      title(`${week.from} – ${week.to}`),
      wordTable(
        ['Person', 'Capacity h', 'Committed h', 'Available h', 'Overbooked h', 'Available %'],
        week.people.map((row) => [
          row.name,
          hours(row.capacityMinutes),
          hours(row.committedMinutes),
          hours(row.availableMinutes),
          hours(row.overbookedMinutes),
          percent(row.availableMinutes, row.capacityMinutes),
        ]),
      ),
    );
  }
  body.push(title('Forecast vs actual'));
  if (report.comparison) {
    body.push(
      paragraph(
        `Baseline saved ${report.comparison.savedAt}. Comparison charts show up to 12 rows.`,
      ),
    );
    for (const [label, rows, planned, actual] of [
      [
        'Capacity vs accounted time by person',
        report.comparison.byPerson,
        'Capacity h',
        'Accounted h',
      ],
      [
        'Planned vs logged by person and project',
        report.comparison.byPersonProject,
        'Planned h',
        'Logged h',
      ],
      ['Planned vs logged by project', report.comparison.byProject, 'Planned h', 'Logged h'],
    ] as const) {
      const series = [planned, actual, 'Actual minus plan (h)'];
      body.push(
        title(label),
        await chart(
          'bars',
          rows.map((row) => ({
            name: row.name,
            values: [row.plannedMinutes, row.actualMinutes, row.actualMinutes - row.plannedMinutes],
          })),
          series,
        ),
        wordTable(
          ['Name', ...series],
          rows.map((row) => [
            row.name,
            hours(row.plannedMinutes),
            hours(row.actualMinutes),
            hours(row.actualMinutes - row.plannedMinutes),
          ]),
        ),
      );
    }
  } else body.push(paragraph('No saved forecast for this range.'));
  zip.file('word/_rels/document.xml.rels', relationships(images.join('')));
  zip.file(
    'word/document.xml',
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${relationship}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body.join('')}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
