import { useFormatter, useTranslations } from 'next-intl';
import type { WeeklyReport } from '@/lib/api/endpoints/manager-reports';
import WeeklyReportChart from './WeeklyReportChart';
import WeeklyReportTable from './WeeklyReportTable';

export default function WeeklyReportAvailability({ report }: { report: WeeklyReport }) {
  const t = useTranslations('reports.manager');
  const format = useFormatter();
  const hours = (minutes: number) => format.number(minutes / 60, { maximumFractionDigits: 2 });
  const people = report.availability[0]?.people ?? [];
  const top = people.slice(0, 12);
  const others = people.length > top.length;
  const totals = people.map((person, i) => ({
    name: person.name,
    available: report.availability.reduce((sum, week) => sum + week.people[i].availableMinutes, 0),
  }));
  const headers = [
    t('person'),
    t('capacity'),
    t('committed'),
    t('available'),
    t('overbooked'),
    t('availableShare'),
  ];
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">{t('availability')}</h3>
      <p className="text-sm text-muted-foreground">
        {t('weeksAhead')} {t('unestimated', { count: report.unestimatedIssues })}
      </p>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="min-w-0">
          <h4 className="font-medium">{t('weeklyAvailability')}</h4>
          <WeeklyReportChart
            mode="stacked"
            series={[...top.map(({ name }) => name), ...(others ? [t('otherPeople')] : [])]}
            rows={report.availability.map((week) => ({
              name: week.from,
              values: [
                ...week.people.slice(0, top.length).map((person) => person.availableMinutes),
                ...(others
                  ? [
                      week.people
                        .slice(top.length)
                        .reduce((sum, person) => sum + person.availableMinutes, 0),
                    ]
                  : []),
              ],
            }))}
          />
        </div>
        <div className="min-w-0">
          <h4 className="font-medium">{t('availabilityTotal')}</h4>
          <WeeklyReportChart
            series={[t('available')]}
            rows={totals.map(({ name, available }) => ({ name, values: [available] }))}
          />
          <WeeklyReportTable
            headers={[t('person'), t('available')]}
            rows={totals.map(({ name, available }) => [name, hours(available)])}
          />
        </div>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t('availabilityDetails')}</summary>
        {report.availability.map((week) => {
          const total = week.people.reduce(
            (sum, row) => ({
              capacityMinutes: sum.capacityMinutes + row.capacityMinutes,
              committedMinutes: sum.committedMinutes + row.committedMinutes,
              availableMinutes: sum.availableMinutes + row.availableMinutes,
              overbookedMinutes: sum.overbookedMinutes + row.overbookedMinutes,
            }),
            { capacityMinutes: 0, committedMinutes: 0, availableMinutes: 0, overbookedMinutes: 0 },
          );
          const rows = [...week.people, { name: t('total'), ...total }];
          return (
            <div key={week.from} className="mt-3">
              <h4 dir="ltr" className="text-start text-sm font-medium">
                {week.from} – {week.to}
              </h4>
              <WeeklyReportTable
                headers={headers}
                rows={rows.map((row) => [
                  row.name,
                  hours(row.capacityMinutes),
                  hours(row.committedMinutes),
                  hours(row.availableMinutes),
                  hours(row.overbookedMinutes),
                  row.capacityMinutes
                    ? format.number(row.availableMinutes / row.capacityMinutes, {
                        style: 'percent',
                        maximumFractionDigits: 1,
                      })
                    : '—',
                ])}
              />
            </div>
          );
        })}
      </details>
    </section>
  );
}
