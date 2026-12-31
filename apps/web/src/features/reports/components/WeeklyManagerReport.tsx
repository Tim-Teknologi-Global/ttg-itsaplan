'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  useManagerProjects,
  useManagerReportDownload,
  useSaveWeeklyBaseline,
  useWeeklyReport,
} from '../services/manager-reports.service';
import { shiftPlannerDay } from '../utils/planner';
import { validReportRange } from '../utils/reportDates';
import { reportPreset } from '../utils/worklogReport';
import TimesheetPicker from './TimesheetPicker';
import TimesheetRange from './TimesheetRange';
import WeeklyReportDashboard from './WeeklyReportDashboard';
import WeeklyReportSettings from './WeeklyReportSettings';

export default function WeeklyManagerReport({ teamId }: { teamId: number }) {
  const t = useTranslations('reports.manager');
  const format = useFormatter();
  const [range, setRange] = useState(() => {
    const { from } = reportPreset('lastWeek', new Date());
    return { from, to: shiftPlannerDay(from, 4) };
  });
  const [selection, setSelection] = useState('');
  const [notes, setNotes] = useState('');
  const projects = useManagerProjects(teamId);
  const input = { ...range, projectIds: selection ? selection.split(',').map(Number) : undefined };
  const valid = validReportRange(range.from, range.to);
  const preview = useWeeklyReport(teamId, input, valid);
  const baseline = useSaveWeeklyBaseline(teamId);
  const download = useManagerReportDownload(teamId, 'weekly');
  const report = preview.data;
  const comparable =
    valid &&
    new Date(range.from).getUTCDay() === 1 &&
    (range.to === shiftPlannerDay(range.from, 4) || range.to === shiftPlannerDay(range.from, 6));
  const weekEnded =
    comparable && shiftPlannerDay(range.from, 6) < new Date().toISOString().slice(0, 10);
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
          disabled={!report || download.isPending || preview.isFetching || preview.isError}
          onClick={() => download.mutate({ ...input, notes })}
        >
          {t('docx')}
        </Button>
      </div>
      {projects.isError && <p role="alert">{t('projectError')}</p>}
      <WeeklyReportSettings teamId={teamId} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          disabled={
            !comparable ||
            weekEnded ||
            !report ||
            !!report.comparison ||
            baseline.isPending ||
            preview.isFetching ||
            preview.isError
          }
          onClick={() =>
            baseline.mutate(range.from, {
              onSuccess: ({ savedAt }) =>
                toast.success(
                  t('baselineSaved', {
                    savedAt: format.dateTime(new Date(savedAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  }),
                ),
            })
          }
        >
          {t('saveBaseline')}
        </Button>
        <span className="text-sm text-muted-foreground">
          {weekEnded ? t('baselinePast') : t('baselineTeamWide')}
        </span>
      </div>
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
      {valid &&
        (preview.isError ? (
          <p role="alert">{preview.error.message}</p>
        ) : preview.isPending ? (
          <p role="status">{t('loading')}</p>
        ) : (
          report && (
            <article className="space-y-4 rounded-md border p-4">
              <header>
                <h2 className="font-semibold">{t('weekly')}</h2>
                <p>
                  <bdi>{report.teamName}</bdi> ·{' '}
                  <bdi dir="ltr">
                    {report.from} – {report.to}
                  </bdi>
                </p>
                <p>{t('preparedBy', { name: report.preparedBy })}</p>
                <p>
                  {t('actualTotal', {
                    hours: format.number(report.totalMinutes / 60, { maximumFractionDigits: 2 }),
                  })}
                </p>
              </header>
              {notes.trim() && (
                <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
                  {notes}
                </p>
              )}
              <WeeklyReportDashboard report={report} hasProjectFilter={!!selection} />
            </article>
          )
        ))}
    </div>
  );
}
