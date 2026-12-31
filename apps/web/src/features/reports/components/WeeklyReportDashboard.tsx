import { useFormatter, useTranslations } from 'next-intl';
import type { WeeklyReport } from '@/lib/api/endpoints/manager-reports';
import WeeklyReportAvailability from './WeeklyReportAvailability';
import WeeklyReportChart from './WeeklyReportChart';
import WeeklyReportTable from './WeeklyReportTable';

export default function WeeklyReportDashboard({
  report,
  hasProjectFilter,
}: {
  report: WeeklyReport;
  hasProjectFilter: boolean;
}) {
  const t = useTranslations('reports.manager');
  const f = useFormatter();
  const hours = (minutes: number) =>
    f.number(minutes / 60, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const percent = (value: number, total: number) =>
    total ? f.number(value / total, { style: 'percent', maximumFractionDigits: 2 }) : '—';
  const total = report.utilization.reduce(
    (sum, row) => ({
      name: t('total'),
      loggedMinutes: sum.loggedMinutes + row.loggedMinutes,
      standupMinutes: sum.standupMinutes + row.standupMinutes,
      meetingMinutes: sum.meetingMinutes + row.meetingMinutes,
      capacityMinutes: sum.capacityMinutes + row.capacityMinutes,
    }),
    {
      name: t('total'),
      loggedMinutes: 0,
      standupMinutes: 0,
      meetingMinutes: 0,
      capacityMinutes: 0,
    },
  );
  const comparison = report.comparison;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 xl:grid-cols-2">
        {(['byProject', 'byPerson'] as const).map((group) => {
          const rows = report[group];
          const rest = rows.slice(11).reduce((sum, row) => sum + row.minutes, 0);
          const visual =
            rows.length > 12 ? [...rows.slice(0, 11), { name: t('other'), minutes: rest }] : rows;
          return (
            <section key={group} className="min-w-0">
              <h3 className="font-semibold">{t(group)}</h3>
              {rows.length ? (
                <>
                  <WeeklyReportChart
                    mode="pie"
                    series={[t('hours')]}
                    rows={visual.map(({ name, minutes }) => ({ name, values: [minutes] }))}
                  />
                  <WeeklyReportTable
                    headers={[
                      t(group === 'byProject' ? 'project' : 'author'),
                      t('hours'),
                      t('share'),
                    ]}
                    rows={[...rows, { name: t('total'), minutes: report.totalMinutes }].map(
                      ({ name, minutes }) => [
                        name,
                        hours(minutes),
                        percent(minutes, report.totalMinutes),
                      ],
                    )}
                  />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t('empty')}</p>
              )}
            </section>
          );
        })}
      </div>
      <section>
        <h3 className="font-semibold">{t('utilization')}</h3>
        <p className="text-sm text-muted-foreground">
          {t('utilizationDescription', { target: report.targetPercent })}{' '}
          {hasProjectFilter && t('projectScopeNote')}
        </p>
        <WeeklyReportTable
          headers={[
            t('person'),
            t('hours'),
            t('standup'),
            t('meeting'),
            t('accounted'),
            t('capacity'),
            t('utilization'),
          ]}
          rows={[...report.utilization, total].map((row) => {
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
          })}
        />
      </section>
      <WeeklyReportAvailability report={report} />
      <section className="space-y-4">
        <h3 className="font-semibold">{t('comparisonTitle')}</h3>
        {comparison ? (
          <>
            <p className="text-sm text-muted-foreground">
              {t('comparison', {
                savedAt: f.dateTime(new Date(comparison.savedAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }),
              })}{' '}
              {t('comparisonChartLimit')}
            </p>
            {(
              [
                ['byPerson', 'comparePerson', 'capacity', 'accounted'],
                ['byPersonProject', 'comparePersonProject', 'planned', 'actual'],
                ['byProject', 'compareProject', 'planned', 'actual'],
              ] as const
            ).map(([group, title, planned, actual]) => {
              const series = [t(planned), t(actual), t('variance')];
              return (
                <div key={group} className="space-y-2">
                  <h4 className="font-medium">{t(title)}</h4>
                  <WeeklyReportChart
                    mode={group === 'byPerson' ? 'columns' : 'horizontal'}
                    series={series}
                    rows={comparison[group].map((r) => ({
                      name: r.name,
                      values: [
                        r.plannedMinutes,
                        r.actualMinutes,
                        r.actualMinutes - r.plannedMinutes,
                      ],
                    }))}
                  />
                  <WeeklyReportTable
                    headers={[t('name'), ...series]}
                    rows={comparison[group].map((r) => [
                      r.name,
                      hours(r.plannedMinutes),
                      hours(r.actualMinutes),
                      hours(r.actualMinutes - r.plannedMinutes),
                    ])}
                  />
                </div>
              );
            })}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('noBaseline')}</p>
        )}
      </section>
    </div>
  );
}
