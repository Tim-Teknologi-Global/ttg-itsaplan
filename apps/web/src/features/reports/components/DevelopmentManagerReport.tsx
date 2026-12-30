'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useDevelopmentReport,
  useManagerProjects,
  useManagerReportDownload,
  useSaveReportMultipliers,
} from '../services/manager-reports.service';
import { reportPreset } from '../utils/worklogReport';
import { validReportRange } from '../utils/reportDates';
import TimesheetRange from './TimesheetRange';

export default function DevelopmentManagerReport({ teamId }: { teamId: number }) {
  const t = useTranslations('reports.manager');
  const format = useFormatter();
  const hours = (minutes: number) =>
    format.number(minutes / 60, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const projects = useManagerProjects(teamId);
  const [selected, setProject] = useState<number>();
  const projectId = selected ?? projects.data?.projects[0]?.id ?? 0;
  const [range, setRange] = useState(() => reportPreset('lastMonth', new Date()));
  const [edits, setEdits] = useState<Record<string, string>>({});
  const input = { from: range.from, to: range.to, projectId };
  const enabled = projectId > 0 && validReportRange(range.from, range.to);
  const preview = useDevelopmentReport(teamId, input, enabled);
  const save = useSaveReportMultipliers(teamId, projectId);
  const download = useManagerReportDownload(teamId, 'development');
  const report = preview.data;
  const authors = [...new Map(report?.rows.map((row) => [row.userId, row])).values()].sort((a, b) =>
    a.userName.localeCompare(b.userName),
  );
  const dirty = Object.keys(edits).length > 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          {t('project')}
          <select
            className="h-9 rounded-md border bg-background px-2"
            disabled={save.isPending || !projects.data?.projects.length}
            value={projectId}
            onChange={(event) => {
              setProject(Number(event.target.value));
              setEdits({});
            }}
          >
            {!projects.data?.projects.length && <option value={0}>{t('noProjects')}</option>}
            {projects.data?.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        {!save.isPending && (
          <TimesheetRange
            range={range}
            onChange={(value) => {
              setRange(value);
              setEdits({});
            }}
          />
        )}
        <Button
          variant="outline"
          disabled={!enabled || preview.isFetching || save.isPending}
          onClick={() => void preview.refetch()}
        >
          {t('refresh')}
        </Button>
        <Button
          disabled={!report || dirty || save.isPending || download.isPending || preview.isFetching}
          onClick={() => download.mutate(input)}
        >
          {t('xlsx')}
        </Button>
      </div>
      {projects.isError && <p role="alert">{t('projectError')}</p>}
      {preview.isError ? (
        <p role="alert">{preview.error.message}</p>
      ) : enabled && preview.isPending ? (
        <p role="status">{t('loading')}</p>
      ) : (
        report && (
          <>
            <header>
              <h2 className="font-semibold">{report.projectName}</h2>
              <p>
                {t('actualTotal', { hours: hours(report.totalMinutes) })} ·{' '}
                {t('adjustedTotal', { hours: hours(report.adjustedMinutes) })}
              </p>
            </header>
            {authors.length ? (
              <details className="rounded-md border p-3">
                <summary className="cursor-pointer text-sm font-medium">{t('multipliers')}</summary>
                <p className="my-2 text-sm text-muted-foreground">{t('multiplierHint')}</p>
                <form
                  className="space-y-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!dirty || save.isPending) return;
                    save.mutate(
                      Object.entries(edits).map(([userId, value]) => ({
                        userId,
                        multiplier: Number(value),
                      })),
                      {
                        onSuccess: async () => {
                          await preview.refetch();
                          setEdits({});
                          toast.success(t('saved'));
                        },
                      },
                    );
                  }}
                >
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {authors.map(({ userId, userName, multiplier }) => (
                      <label key={userId} className="grid gap-1 text-sm">
                        <span dir="auto">{userName}</span>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          required
                          disabled={save.isPending}
                          value={edits[userId] ?? multiplier}
                          onChange={(event) => setEdits({ ...edits, [userId]: event.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                  <Button type="submit" disabled={!dirty || save.isPending}>
                    {t('saveMultipliers')}
                  </Button>
                </form>
              </details>
            ) : (
              <p>{t('empty')}</p>
            )}
            {!!report.rows.length && (
              <div className="max-h-[32rem] overflow-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      {(
                        ['date', 'author', 'task', 'actual', 'multiplier', 'adjusted'] as const
                      ).map((column) => (
                        <th key={column} scope="col" className="px-2 py-1.5 text-start">
                          {t(column)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row) => (
                      <tr key={row.id} className="border-t">
                        <td className="px-2 py-1.5 whitespace-nowrap">{row.spentOn}</td>
                        <td dir="auto" className="px-2">
                          {row.userName}
                        </td>
                        <td dir="auto" className="px-2">
                          {row.task}
                        </td>
                        <td className="px-2 tabular-nums">{hours(row.minutes)}</td>
                        <td className="px-2 tabular-nums">{row.multiplier}×</td>
                        <td className="px-2 tabular-nums">{hours(row.adjustedMinutes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
