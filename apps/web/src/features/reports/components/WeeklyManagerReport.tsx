'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  useManagerProjects,
  useManagerReportDownload,
  useWeeklyReport,
} from '../services/manager-reports.service';
import { reportPreset } from '../utils/worklogReport';
import { shiftPlannerDay } from '../utils/planner';
import { validReportRange } from '../utils/reportDates';
import TimesheetRange from './TimesheetRange';
import TimesheetPicker from './TimesheetPicker';

export default function WeeklyManagerReport({ teamId }: { teamId: number }) {
  const t = useTranslations('reports.manager');
  const format = useFormatter();
  const hours = (minutes: number) =>
    format.number(minutes / 60, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const [range, setRange] = useState(() => {
    const { from } = reportPreset('lastWeek', new Date());
    return { from, to: shiftPlannerDay(from, 4) };
  });
  const [selection, setSelection] = useState('');
  const [notes, setNotes] = useState('');
  const projects = useManagerProjects(teamId);
  const input = {
    from: range.from,
    to: range.to,
    projectIds: selection ? selection.split(',').map(Number) : undefined,
  };
  const valid = validReportRange(range.from, range.to);
  const preview = useWeeklyReport(teamId, input, valid);
  const download = useManagerReportDownload(teamId, 'weekly');
  const report = preview.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <TimesheetRange range={range} onChange={setRange} />
        <TimesheetPicker
          label={t('projects')}
          value={selection}
          options={(projects.data?.projects ?? []).map((p) => ({
            id: String(p.id),
            label: p.name,
          }))}
          onChange={setSelection}
        />
        <Button
          variant="outline"
          disabled={!valid || preview.isFetching}
          onClick={() => void preview.refetch()}
        >
          {t('refresh')}
        </Button>
        <Button
          disabled={!report || download.isPending || preview.isFetching}
          onClick={() => download.mutate({ ...input, notes })}
        >
          {t('docx')}
        </Button>
      </div>
      {projects.isError && <p role="alert">{t('projectError')}</p>}
      <label className="grid gap-1 text-sm">
        {t('notes')}
        <Textarea
          value={notes}
          maxLength={10000}
          dir="auto"
          onChange={(event) => setNotes(event.target.value)}
        />
        <span className="text-muted-foreground">{t('notesHint')}</span>
      </label>
      {preview.isError ? (
        <p role="alert">{preview.error.message}</p>
      ) : preview.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : (
        report && (
          <article className="space-y-4 rounded-md border p-4">
            <header>
              <h2 className="font-semibold">{t('weekly')}</h2>
              <p>
                {report.teamName} · {report.from} – {report.to}
              </p>
              <p>{t('preparedBy', { name: report.preparedBy })}</p>
            </header>
            <p>{t('actualTotal', { hours: hours(report.totalMinutes) })}</p>
            {notes.trim() && (
              <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
                {notes}
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {(['byProject', 'byPerson'] as const).map((group) => (
                <section key={group}>
                  <h3 className="font-medium">{t(group)}</h3>
                  {report[group].length ? (
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th scope="col" className="text-start">
                            {t(group === 'byProject' ? 'project' : 'author')}
                          </th>
                          <th scope="col" className="text-end">
                            {t('hours')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {report[group].map((row) => (
                          <tr key={row.id} className="border-t">
                            <td dir="auto" className="py-1">
                              {row.name}
                            </td>
                            <td className="text-end tabular-nums">{hours(row.minutes)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t('empty')}</p>
                  )}
                </section>
              ))}
            </div>
          </article>
        )
      )}
    </div>
  );
}
