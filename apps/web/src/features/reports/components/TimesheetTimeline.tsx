'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { TimelineReport, ReportGroup } from '@/lib/api/endpoints/reports';
import ResizeGrip from '@/components/common/ResizeGrip';
import { issuePath } from '@/utils/paths';
import { inlineSign } from '@/utils/inlineSign';
import { reportPeriods, type ReportBucket } from '../utils/worklogReport';

export default function TimesheetTimeline({
  data,
  from,
  to,
  bucket,
  grouping,
  weekdaysOnly,
  workspaceSlug,
}: {
  data: TimelineReport;
  from: string;
  to: string;
  bucket: ReportBucket;
  grouping: string;
  weekdaysOnly: boolean;
  workspaceSlug: string;
}) {
  const t = useTranslations('reports.revision');
  const locale = useLocale();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [width, setWidth] = useState(340);
  const [window, setWindow] = useState(0);
  const days = reportPeriods(from, to, bucket).filter(
    (day) => !weekdaysOnly || bucket !== 'day' || !weekend(day),
  );
  const offset = Math.min(window, Math.max(0, Math.floor((days.length - 1) / 90))) * 90;
  const periods = days.slice(offset, offset + 90);
  const hours = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const format = new Intl.DateTimeFormat(locale, {
    month: 'short',
    ...(bucket === 'month' ? { year: 'numeric' } : { day: 'numeric' }),
    timeZone: 'UTC',
  });
  const keyOf = (groups: ReportGroup['groups']) => JSON.stringify(groups.map(({ id }) => id));
  const totals = new Map(data.groups.map((group) => [keyOf(group.groups), group]));
  const emitted = new Set<string>();
  const rows: { row: ReportGroup; parent: boolean }[] = [];
  for (const row of data.items) {
    for (let depth = 1; depth < row.groups.length; depth++) {
      const key = keyOf(row.groups.slice(0, depth));
      const subtotal = totals.get(key);
      if (subtotal && !emitted.has(key)) {
        rows.push({ row: subtotal, parent: true });
        emitted.add(key);
      }
    }
    rows.push({ row, parent: false });
  }
  const show = (minutes: number) => (minutes ? hours.format(minutes / 60) : '—');
  const renderCells = (
    row: { days?: Record<string, number>; totalMinutes: number },
    heat = false,
  ) => (
    <>
      <td
        className="sticky z-[1] border-e bg-inherit px-2 text-end font-medium"
        style={{ insetInlineStart: width }}
      >
        {hours.format(row.totalMinutes / 60)}
      </td>
      {periods.map((day) => {
        const value = row.days?.[day] ?? 0;
        return (
          <td
            key={day}
            className={`border-e px-1 text-center ${heat && value ? (value < 240 ? 'bg-amber-100 dark:bg-amber-950' : value <= 480 ? 'bg-green-100 dark:bg-green-950' : 'bg-orange-100 dark:bg-orange-950') : bucket === 'day' && weekend(day) ? 'bg-muted/60' : ''}`}
          >
            {show(value)}
          </td>
        );
      })}
    </>
  );
  return (
    <>
      {days.length > 90 && (
        <div className="flex items-center gap-3 text-sm">
          <button type="button" disabled={!offset} onClick={() => setWindow(offset / 90 - 1)}>
            ← {t('earlier')}
          </button>
          <span>
            {offset + 1}–{offset + periods.length} / {days.length}
          </span>
          <button
            type="button"
            disabled={offset + 90 >= days.length}
            onClick={() => setWindow(offset / 90 + 1)}
          >
            {t('later')} →
          </button>
        </div>
      )}
      <div className="max-h-[70vh] overflow-auto rounded-md border">
        <table
          className="table-fixed border-separate border-spacing-0 text-xs tabular-nums"
          style={{
            width: periods.length < 21 ? '100%' : width + 80 + periods.length * 58,
            minWidth: width + 80 + periods.length * 58,
          }}
        >
          <colgroup>
            <col style={{ width }} />
            <col style={{ width: 80 }} />
            {periods.map((day) => (
              <col key={day} style={periods.length < 21 ? undefined : { width: 58 }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              <th
                scope="col"
                className="sticky start-0 z-[2] border-e border-b bg-muted p-2 text-start"
              >
                {grouping
                  ? grouping
                      .split(',')
                      .map((dimension) => t(dimension as 'user'))
                      .join(' / ')
                  : t('summary')}
                <div
                  role="separator"
                  aria-label={t('resizeGroup')}
                  aria-orientation="vertical"
                  aria-valuemin={200}
                  aria-valuemax={800}
                  aria-valuenow={width}
                  tabIndex={0}
                  className="absolute inset-y-0 end-0"
                  onKeyDown={(event) => {
                    const step = inlineSign(event.currentTarget) * 20;
                    const next =
                      event.key === 'Home'
                        ? 200
                        : event.key === 'End'
                          ? 800
                          : event.key === 'ArrowRight'
                            ? width + step
                            : event.key === 'ArrowLeft'
                              ? width - step
                              : null;
                    if (next === null) return;
                    event.preventDefault();
                    setWidth(Math.max(200, Math.min(800, next)));
                  }}
                >
                  <ResizeGrip
                    label={t('resizeGroup')}
                    className="h-full"
                    onDrag={(delta) =>
                      setWidth(
                        Math.max(
                          200,
                          Math.min(800, width + delta * inlineSign(document.documentElement)),
                        ),
                      )
                    }
                    onReset={() => setWidth(340)}
                  />
                </div>
              </th>
              <th
                scope="col"
                className="sticky z-[1] border-e border-b bg-muted p-2"
                style={{ insetInlineStart: width }}
              >
                {t('hours')}
              </th>
              {periods.map((day) => (
                <th
                  key={day}
                  scope="col"
                  className={`border-e border-b p-1 ${bucket === 'day' && weekend(day) ? 'bg-muted-foreground/10' : ''}`}
                >
                  {format.format(new Date(day))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ row, parent }) => {
              const key = keyOf(row.groups);
              if (
                row.groups.some(
                  (_, index) =>
                    index + 1 < row.groups.length &&
                    collapsed.has(keyOf(row.groups.slice(0, index + 1))),
                )
              )
                return null;
              const item = row.groups.at(-1);
              const name = item?.label || (item ? t('noInitiative') : t('summary'));
              const href =
                item?.projectRef && item.sequenceNumber != null
                  ? issuePath(workspaceSlug, item.projectRef, item.sequenceNumber)
                  : undefined;
              return (
                <tr
                  key={key}
                  className={parent ? 'h-8 bg-muted font-semibold' : 'h-8 bg-background'}
                >
                  <td
                    className="sticky start-0 z-[2] truncate border-e bg-inherit px-2"
                    style={{ paddingInlineStart: 8 + (row.groups.length - 1) * 14 }}
                  >
                    {parent ? (
                      <button
                        className="inline-flex max-w-full items-center gap-1"
                        aria-expanded={!collapsed.has(key)}
                        onClick={() =>
                          setCollapsed((previous) => {
                            const next = new Set(previous);
                            if (next.has(key)) next.delete(key);
                            else next.add(key);
                            return next;
                          })
                        }
                      >
                        {collapsed.has(key) ? (
                          <ChevronRight className="size-3 shrink-0 rtl:rotate-180" />
                        ) : (
                          <ChevronDown className="size-3 shrink-0" />
                        )}
                        <span className="truncate">{name}</span>
                      </button>
                    ) : href ? (
                      <Link href={href} className="underline">
                        {name}
                      </Link>
                    ) : (
                      name
                    )}
                  </td>
                  {renderCells(
                    row,
                    bucket === 'day' &&
                      row.groups.length === 1 &&
                      grouping.split(',')[0] === 'user',
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-10 bg-muted font-semibold">
            <tr className="h-8">
              <th scope="row" className="sticky start-0 z-[2] border-e bg-muted px-2 text-start">
                {t('reportTotal')}
              </th>
              {renderCells(data)}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
function weekend(day: string) {
  return [0, 6].includes(new Date(day).getUTCDay());
}
