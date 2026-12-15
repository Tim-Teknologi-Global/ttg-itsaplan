'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import ResizeGrip from '@/components/common/ResizeGrip';
import { inlineSign } from '@/utils/inlineSign';
import {
  Table,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatMinutes } from '@/utils/estimate';
import type { TimesheetItem, Timesheet } from '@/lib/api/endpoints/reports';
import TimesheetAuthorRows from './TimesheetAuthorRows';

export default function TimesheetTable({
  workspace,
  days,
  items,
  authors,
  totals,
}: {
  workspace: { slug: string };
  days: string[];
  items: TimesheetItem[];
  authors: Timesheet['authors'];
  totals: Pick<Timesheet, 'days' | 'totalMinutes'>;
}) {
  const t = useTranslations('reports');
  const common = useTranslations('common');
  const format = useFormatter();
  const [issueWidth, setIssueWidth] = useState(340);
  const fillDates = days.length > 0 && days.length < 21;
  const minimumWidth = issueWidth + 88 + days.length * 64;
  const hours = (minutes: number) => format.number(minutes / 60, { maximumFractionDigits: 2 });

  return (
    <div className="rounded-md border">
      <Table
        className="table-fixed border-collapse"
        style={{ width: fillDates ? '100%' : minimumWidth, minWidth: minimumWidth }}
      >
        <colgroup>
          <col style={{ width: issueWidth }} />
          <col style={{ width: 88 }} />
          {days.map((day) => (
            <col key={day} style={fillDates ? undefined : { width: 64 }} />
          ))}
        </colgroup>
        <TableHeader className="sticky top-0 z-20 bg-background">
          <TableRow className="h-9 text-xs">
            <TableHead scope="col" className="sticky start-0 z-30 border-e border-b bg-background">
              {t('issue')}
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label={common('resizeTitleColumn')}
                aria-valuemin={200}
                aria-valuemax={800}
                aria-valuenow={issueWidth}
                className="absolute inset-y-0 end-0 w-1.5 focus-visible:bg-primary/40 focus-visible:outline-none"
                onKeyDown={(event) => {
                  const direction = inlineSign(event.currentTarget);
                  const next =
                    event.key === 'Home'
                      ? 200
                      : event.key === 'End'
                        ? 800
                        : event.key === 'ArrowRight'
                          ? issueWidth + 20 * direction
                          : event.key === 'ArrowLeft'
                            ? issueWidth - 20 * direction
                            : null;
                  if (next === null) return;
                  event.preventDefault();
                  setIssueWidth(Math.max(200, Math.min(800, next)));
                }}
              >
                <ResizeGrip
                  label={common('resizeTitleColumn')}
                  className="h-full"
                  onDrag={(delta) =>
                    setIssueWidth(
                      Math.max(
                        200,
                        Math.min(800, issueWidth + inlineSign(document.documentElement) * delta),
                      ),
                    )
                  }
                  onReset={() => setIssueWidth(340)}
                />
              </div>
            </TableHead>
            <TableHead scope="col" className="border-e border-b text-end">
              {t('total')}
            </TableHead>
            {days.map((day) => (
              <TableHead
                scope="col"
                key={day}
                className={`border-e border-b text-center ${isWeekend(day) ? 'bg-muted/60' : ''}`}
              >
                {format.dateTime(new Date(`${day}T00:00:00Z`), {
                  month: 'short',
                  day: 'numeric',
                  timeZone: 'UTC',
                })}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        {authors.map((author) => (
          <TimesheetAuthorRows
            key={author.userId}
            workspace={workspace}
            days={days}
            items={items}
            author={author}
          />
        ))}
        <TableFooter>
          <TableRow className="h-9 text-xs font-semibold">
            <TableHead scope="row" className="sticky start-0 border-e bg-background text-start">
              {t('overall')}
            </TableHead>
            <TableCell
              className="border-e text-end tabular-nums"
              title={formatMinutes(totals.totalMinutes)}
            >
              {hours(totals.totalMinutes)}
            </TableCell>
            {days.map((day) => (
              <TableCell
                key={day}
                className={`border-e text-center tabular-nums ${isWeekend(day) ? 'bg-muted/60' : ''}`}
                title={formatMinutes(totals.days[day] ?? 0)}
              >
                {hours(totals.days[day] ?? 0)}
              </TableCell>
            ))}
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

function isWeekend(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}
