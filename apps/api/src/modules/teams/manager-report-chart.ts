import sharp from 'sharp';

const colors = ['#007e87', '#b56000', '#8751bf', '#2a793e', '#236abc', '#bd455a', '#6f6200'];
export const escapeXml = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex -- XML permits tab, newline and carriage return.
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
const label = (value: string) => escapeXml(value.length > 36 ? `${value.slice(0, 35)}…` : value);
const text = (x: number, y: number, value: string) =>
  `<text x="${x}" y="${y}" font-size="14" font-family="sans-serif" fill="#17212b">${label(value)}</text>`;
const rect = (x: number, y: number, width: number, height: number, color: string) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${color}"/>`;
const width = 740;

type Row = { name: string; values: number[] };
export async function reportChart(mode: 'pie' | 'bars' | 'stacked', rows: Row[], series: string[]) {
  if (!rows.length) return null;
  let height = 240;
  let body = '';
  if (mode === 'pie') {
    const total = rows.reduce((sum, row) => sum + row.values[0], 0);
    if (!total) return null;
    height = Math.max(height, 32 + rows.length * 18);
    const point = (percent: number) => {
      const angle = (percent / 50 - 0.5) * Math.PI;
      return `${131 + 103 * Math.cos(angle)} ${120 + 103 * Math.sin(angle)}`;
    };
    let offset = 0;
    rows.forEach((row, i) => {
      const color = colors[i % colors.length];
      const share = (100 * row.values[0]) / total;
      if (share === 100) body += `<circle cx="131" cy="120" r="103" fill="${color}"/>`;
      else if (share > 0)
        body += `<path d="M 131 120 L ${point(offset)} A 103 103 0 ${Number(share > 50)} 1 ${point(offset + share)} Z" fill="${color}"/>`;
      body +=
        rect(282, 16 + i * 18, 12, 12, color) +
        text(300, 27 + i * 18, `${row.name} (${share.toFixed(1)}%)`);
      offset += share;
    });
  } else {
    height =
      50 +
      rows.length * (mode === 'stacked' ? 30 : 15 + 11 * series.length) +
      21 * Math.ceil(series.length / 3);
    const min = Math.min(0, ...rows.flatMap(({ values }) => values));
    const max = Math.max(
      1,
      ...rows.flatMap(({ values }) =>
        mode === 'stacked' ? [values.reduce((sum, n) => sum + n, 0)] : values,
      ),
    );
    const position = (n: number) => 268 + (446 * (n - min)) / (max - min);
    const zero = position(0);
    const rowHeight = mode === 'stacked' ? 30 : 15 + 11 * series.length;
    body += rect(zero, 10, 1, rows.length * rowHeight + 7, '#657382');
    rows.forEach((row, i) => {
      const y = 12 + i * rowHeight;
      body += text(10, y + 13, row.name);
      let offset = 0;
      row.values.forEach((value, j) => {
        const start = mode === 'stacked' ? position(offset) : zero;
        if (mode === 'stacked') offset += value;
        const end = position(mode === 'stacked' ? offset : value);
        body += rect(
          Math.min(start, end),
          y + (mode === 'stacked' ? 0 : j * 11),
          Math.abs(end - start),
          mode === 'stacked' ? 14 : 9,
          colors[j % colors.length],
        );
      });
    });
    const y = 24 + rows.length * rowHeight;
    body += text(268, y, `${(min / 60).toFixed(1)} h`) + text(658, y, `${(max / 60).toFixed(1)} h`);
    series.forEach((name, i) => {
      const x = 10 + (i % 3) * 242;
      const line = y + 23 + 21 * Math.floor(i / 3);
      body += rect(x, line - 10, 12, 12, colors[i % colors.length]) + text(x + 17, line, name);
    });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${rect(0, 0, width, height, '#ffffff')}${body}</svg>`;
  return { image: await sharp(Buffer.from(svg)).png().toBuffer(), width, height };
}
