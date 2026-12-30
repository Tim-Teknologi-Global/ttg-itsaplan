'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ReportFilters, ReportOptions } from '@/lib/api/endpoints/reports';
import { reportDimensions, type ReportDimension } from '../utils/worklogReport';
import TimesheetPicker from './TimesheetPicker';

const fields = [
  ['teams', 'teamIds', 'team'],
  ['projects', 'projectIds', 'project'],
  ['users', 'userIds', 'user'],
  ['initiatives', 'initiativeIds', 'initiative'],
  ['issues', 'issueIds', 'issue'],
] as const;
export default function TimesheetSidebar({
  options,
  filters,
  canViewAll,
  grouping,
  detailed,
  onFilters,
  onGrouping,
}: {
  options?: ReportOptions;
  filters: ReportFilters;
  canViewAll: boolean;
  grouping: string;
  detailed: boolean;
  onFilters: (filters: ReportFilters) => void;
  onGrouping: (grouping: string) => void;
}) {
  const t = useTranslations('reports.revision');
  const cycles =
    options?.cycles.filter(
      (cycle) =>
        (!filters.teamIds || filters.teamIds.split(',').includes(String(cycle.teamId))) &&
        (!filters.projectIds || filters.projectIds.split(',').includes(String(cycle.projectId))),
    ) ?? [];
  const cycleOptions = [...new Map(cycles.map((cycle) => [cycle.id, cycle])).values()];
  const parts = grouping.split(',').filter(Boolean) as ReportDimension[];
  const set = (index: number, dimension: string) => {
    const next = [...parts];
    if (dimension) next[index] = dimension as ReportDimension;
    else next.splice(index, 1);
    onGrouping(next.join(','));
  };
  return (
    <aside className="space-y-4 rounded-md border p-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">{t('filters')}</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onFilters({ from: filters.from, to: filters.to })}
          >
            {t('reset')}
          </Button>
        </div>
        {fields
          .filter(([type]) => type !== 'users' || canViewAll)
          .map(([type, key, label]) => (
            <TimesheetPicker
              key={key}
              label={t(label)}
              options={(options?.[type] ?? []).map((option) =>
                option.id === 'none' ? { ...option, label: t('noInitiative') } : option,
              )}
              value={filters[key] ?? ''}
              onChange={(value) =>
                onFilters({
                  ...filters,
                  ...(key === 'teamIds' ? { projectIds: undefined, initiativeIds: undefined } : {}),
                  ...(key === 'teamIds' || key === 'projectIds'
                    ? { cycleIds: undefined, issueIds: undefined }
                    : {}),
                  [key]: value || undefined,
                })
              }
            />
          ))}
        <TimesheetPicker
          label={t('cycle')}
          options={[{ id: 'none', label: t('noCycle') }, ...cycleOptions]}
          value={filters.cycleIds ?? ''}
          onChange={(value) => onFilters({ ...filters, cycleIds: value || undefined })}
        />
        {options &&
          (fields.some(([type, key]) =>
            filters[key]
              ?.split(',')
              .some((id) => !options[type].some((option) => option.id === id)),
          ) ||
            filters.cycleIds
              ?.split(',')
              .some((id) => id !== 'none' && !cycles.some((c) => c.id === id))) && (
            <p className="text-xs text-muted-foreground">{t('missingOptions')}</p>
          )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={!filters.weekdaysOnly}
            onChange={(event) =>
              onFilters({ ...filters, weekdaysOnly: event.target.checked ? undefined : 'true' })
            }
          />
          {t('includeWeekends')}
        </label>
      </div>
      <div className="space-y-2 border-t pt-3">
        <h2 className="text-sm font-semibold">{t('grouping')}</h2>
        <select
          aria-label={t('template')}
          className="h-8 w-full rounded-md border bg-background px-2 text-sm"
          value={grouping}
          onChange={(event) => onGrouping(event.target.value)}
        >
          <option value="">{t('summary')}</option>
          {reportDimensions.map((dimension) => (
            <option key={dimension} value={dimension}>
              {t('by', { dimension: t(dimension) })}
            </option>
          ))}
          {!detailed &&
            [
              'user,issue',
              'user,project',
              'user,initiative',
              'project,user',
              'initiative,issue',
            ].map((template) => (
              <option key={template} value={template}>
                {template
                  .split(',')
                  .map((key) => t(key as ReportDimension))
                  .join(' → ')}
              </option>
            ))}
          {!detailed &&
            parts.length > 1 &&
            ![
              'user,issue',
              'user,project',
              'user,initiative',
              'project,user',
              'initiative,issue',
            ].includes(grouping) && (
              <option value={grouping}>{parts.map((part) => t(part)).join(' → ')}</option>
            )}
        </select>
        {!detailed && parts.length > 0 && (
          <div className="grid gap-1">
            {Array.from({ length: Math.min(parts.length + 1, 3) }, (_, i) => (
              <select
                key={i}
                aria-label={t('level', { count: i + 1 })}
                className="h-8 rounded-md border bg-background px-2 text-sm"
                value={parts[i] ?? ''}
                onChange={(event) => set(i, event.target.value)}
              >
                <option value="">{parts[i] ? t('removeGrouping') : t('addGrouping')}</option>
                {reportDimensions
                  .filter((dimension) => dimension === parts[i] || !parts.includes(dimension))
                  .map((dimension) => (
                    <option key={dimension} value={dimension}>
                      {t(dimension)}
                    </option>
                  ))}
              </select>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
