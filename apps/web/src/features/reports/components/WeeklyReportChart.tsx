import { useFormatter } from 'next-intl';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';

const colors = ['#007e87', '#b56000', '#8751bf', '#2a793e', '#236abc', '#bd455a', '#6f6200'];

export default function WeeklyReportChart({
  rows,
  series,
  mode = 'columns',
}: {
  rows: { name: string; values: number[] }[];
  series: string[];
  mode?: 'columns' | 'horizontal' | 'stacked' | 'pie';
}) {
  const format = useFormatter();
  if (!rows.length || !series.length) return null;
  const shown = mode === 'stacked' ? rows : rows.slice(0, 12);
  const config = Object.fromEntries(
    series.map((label, index) => [`v${index}`, { label, color: colors[index % colors.length] }]),
  );
  const data = shown.map(({ name, values }, index) => ({
    name,
    fill: colors[index % colors.length],
    ...Object.fromEntries(values.map((value, i) => [`v${i}`, value / 60])),
  }));
  const horizontal = mode === 'horizontal';
  return (
    <div dir="ltr" aria-hidden="true">
      <ChartContainer
        config={config}
        className="aspect-auto w-full"
        style={{ height: horizontal ? Math.max(200, 48 * data.length) : 260 }}
      >
        {mode === 'pie' ? (
          <PieChart>
            <Pie
              data={data}
              dataKey="v0"
              nameKey="name"
              outerRadius="75%"
              isAnimationActive={false}
              label={({ percent: share }) =>
                share && share >= 0.05
                  ? format.number(share, { style: 'percent', maximumFractionDigits: 1 })
                  : ''
              }
            >
              {data.map((row, i) => (
                <Cell key={i} fill={row.fill} />
              ))}
            </Pie>
            <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
          </PieChart>
        ) : (
          <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              type={horizontal ? 'number' : 'category'}
              dataKey={horizontal ? undefined : 'name'}
            />
            <YAxis
              type={horizontal ? 'category' : 'number'}
              dataKey={horizontal ? 'name' : undefined}
              width={horizontal ? 145 : 45}
              tickFormatter={
                horizontal
                  ? (name: string) => (name.length > 21 ? `${name.slice(0, 20)}…` : name)
                  : undefined
              }
            />
            {horizontal ? <ReferenceLine x={0} /> : <ReferenceLine y={0} />}
            <ChartTooltip content={<ChartTooltipContent />} />
            {series.map((label, index) => (
              <Bar
                key={index}
                name={label}
                dataKey={`v${index}`}
                fill={`var(--color-v${index})`}
                stackId={mode === 'stacked' ? 'total' : undefined}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        )}
      </ChartContainer>
      {mode !== 'pie' && series.length > 1 && (
        <div className="flex flex-wrap justify-center gap-3 text-xs">
          {series.map((label, i) => (
            <span key={i} className="flex items-center gap-1">
              <span
                className="size-2 rounded-sm"
                style={{ background: colors[i % colors.length] }}
              />
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
