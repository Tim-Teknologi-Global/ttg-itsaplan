'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { TableBody, TableCell, TableHead, TableRow } from '@/components/ui/table';
import { issuePath } from '@/utils/paths';
import { formatMinutes } from '@/utils/estimate';
import type { TimesheetItem, Timesheet } from '@/lib/api/endpoints/reports';

export default function TimesheetAuthorRows({
  workspace,
  days,
  items,
  author,
}: {
  workspace: { slug: string };
  days: string[];
  items: TimesheetItem[];
  author: Timesheet['authors'][number];
}) {
  const t = useTranslations('reports');
  const format = useFormatter();
  const [collapsed, setCollapsed] = useState(false);
  const hours = (minutes: number) => format.number(minutes / 60, { maximumFractionDigits: 2 });
  const rows = items.filter((row) => row.userId === author.userId);
  if (!rows.length) return null;
  const partial = rows.reduce((sum, row) => sum + row.totalMinutes, 0) !== author.totalMinutes;
  return (
    <TableBody>
      <TableRow className="h-9 bg-muted text-xs hover:bg-muted">
        <TableHead
          scope="rowgroup"
          className="sticky start-0 border-e border-b bg-muted text-start font-semibold"
        >
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
            className="flex w-full items-center gap-2 rounded-sm text-start focus-visible:outline-2 focus-visible:outline-ring"
          >
            {collapsed ? (
              <ChevronRight aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
            ) : (
              <ChevronDown aria-hidden className="size-3.5 shrink-0" />
            )}
            <span className="truncate">{author.userName}</span>
          </button>
          {partial && (
            <span className="ms-2 font-normal text-muted-foreground">{t('partial')}</span>
          )}
        </TableHead>
        <TableCell
          className="border-e border-b text-end tabular-nums"
          title={formatMinutes(author.totalMinutes)}
        >
          {hours(author.totalMinutes)}
        </TableCell>
        {days.map((day) => (
          <TableCell
            key={day}
            className={`border-e border-b text-center tabular-nums ${isWeekend(day) ? 'bg-muted/60' : ''}`}
          >
            {hours(author.days[day] ?? 0)}
          </TableCell>
        ))}
      </TableRow>
      {!collapsed &&
        rows.map((row) => (
          <TableRow key={row.issueId} className="h-9 text-xs">
            <TableHead
              scope="row"
              className="sticky start-0 truncate border-e border-b bg-background text-start font-normal"
            >
              <Link
                className="text-primary underline"
                href={issuePath(workspace.slug, row.projectRef, row.sequenceNumber)}
                dir="auto"
                title={`${row.projectRef}-${row.sequenceNumber} · ${row.title}`}
              >
                <span className="text-muted-foreground">
                  {row.projectRef}-{row.sequenceNumber}
                </span>{' '}
                · {row.title}
              </Link>
            </TableHead>
            <TableCell
              className="border-e border-b text-end tabular-nums"
              title={formatMinutes(row.totalMinutes)}
            >
              {hours(row.totalMinutes)}
            </TableCell>
            {days.map((day) => (
              <TableCell
                key={day}
                title={formatMinutes(row.days[day] ?? 0)}
                className={`border-e border-b text-center tabular-nums ${isWeekend(day) ? 'bg-muted/60' : ''}`}
              >
                {row.days[day] ? hours(row.days[day]) : '—'}
              </TableCell>
            ))}
          </TableRow>
        ))}
      <TableRow className="h-9 bg-muted/50 text-xs font-medium">
        <TableHead scope="row" className="sticky start-0 border-e border-b bg-muted/50 text-start">
          {t('total')}
        </TableHead>
        <TableCell
          className="border-e border-b text-end tabular-nums"
          title={formatMinutes(author.totalMinutes)}
        >
          {hours(author.totalMinutes)}
        </TableCell>
        {days.map((day) => (
          <TableCell
            key={day}
            className={`border-e border-b text-center tabular-nums ${isWeekend(day) ? 'bg-muted/60' : ''}`}
            title={formatMinutes(author.days[day] ?? 0)}
          >
            {hours(author.days[day] ?? 0)}
          </TableCell>
        ))}
      </TableRow>
    </TableBody>
  );
}

function isWeekend(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}
