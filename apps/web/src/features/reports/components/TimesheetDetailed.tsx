'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, Columns3 } from 'lucide-react';
import type { EntrySort, ReportEntry, ReportPage } from '@/lib/api/endpoints/reports';
import { issuePath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const columns = [
  'user',
  'project',
  'initiative',
  'issue',
  'hours',
  'date',
  'comment',
  'team',
] as const;
type Column = (typeof columns)[number];
const sortable = new Set<Column>(['date', 'hours', 'user', 'project', 'issue']);

export default function TimesheetDetailed({
  data,
  workspaceSlug,
  grouping,
  sort,
  direction,
  onSort,
}: {
  data: ReportPage<ReportEntry>;
  workspaceSlug: string;
  grouping: string;
  sort: EntrySort;
  direction: 'asc' | 'desc';
  onSort: (key: EntrySort) => void;
}) {
  const t = useTranslations('reports.revision');
  const format = useFormatter();
  const [hidden, setHidden] = useState<Column[]>(['team']);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const visible = columns.filter((column) => !hidden.includes(column) && column !== grouping);
  const totals = new Map(data.groups.map((group) => [group.groups[0]?.id, group]));
  const hours = (minutes: number) => format.number(minutes / 60, { maximumFractionDigits: 2 });
  function id(row: ReportEntry) {
    switch (grouping) {
      case 'user':
        return row.userId;
      case 'project':
        return String(row.projectId);
      case 'initiative':
        return row.initiativeId === null ? 'none' : String(row.initiativeId);
      case 'issue':
        return String(row.issueId);
      case 'team':
        return String(row.teamId);
      default:
        return '';
    }
  }
  function cell(row: ReportEntry, column: Column) {
    switch (column) {
      case 'user':
        return row.userName;
      case 'team':
        return row.teamName;
      case 'project':
        return row.projectName;
      case 'initiative':
        return row.initiativeName ?? t('noInitiative');
      case 'issue':
        return (
          <Link
            className="underline"
            href={issuePath(workspaceSlug, row.projectRef, row.sequenceNumber)}
          >
            {row.projectRef.split('.').at(-1)}-{row.sequenceNumber} · {row.title}
          </Link>
        );
      case 'hours':
        return hours(row.minutes);
      case 'date':
        return row.spentOn;
      case 'comment':
        return row.note;
    }
  }
  const total = (minutes: number) =>
    visible.map((column) => (
      <td key={column} className="border-e px-2 py-1 text-end tabular-nums">
        {column === 'hours' ? hours(minutes) : null}
      </td>
    ));
  return (
    <>
      <div className="flex justify-end">
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm">
              <Columns3 className="size-4" />
              {t('columns')}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="grid w-auto gap-2">
            {columns
              .filter((column) => column !== 'hours')
              .map((column) => (
                <label key={column} className="flex gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(column)}
                    onChange={(event) =>
                      setHidden((previous) =>
                        event.target.checked
                          ? previous.filter((item) => item !== column)
                          : [...previous, column],
                      )
                    }
                  />
                  {t(column)}
                </label>
              ))}
          </PopoverContent>
        </Popover>
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-md border">
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-[1] bg-muted">
            <tr>
              <th scope="col" className="border-e border-b p-2 text-start">
                {grouping ? t(grouping as Column) : t('entry')}
              </th>
              {visible.map((column) => (
                <th
                  key={column}
                  scope="col"
                  aria-sort={
                    column === sort ? (direction === 'asc' ? 'ascending' : 'descending') : undefined
                  }
                  className="border-e border-b p-2 text-start"
                >
                  {sortable.has(column) ? (
                    <button onClick={() => onSort(column as EntrySort)}>
                      {t(column)}
                      {column === sort ? (direction === 'asc' ? ' ↑' : ' ↓') : ''}
                    </button>
                  ) : (
                    t(column)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((row, index) => {
              const key = id(row);
              const subtotal = totals.get(key);
              const first = index === 0 || id(data.items[index - 1]!) !== key;
              return (
                <Fragment key={row.id}>
                  {key && subtotal && first && (
                    <tr className="bg-muted font-semibold">
                      <th scope="row" className="border-e border-b px-2 py-1 text-start">
                        <button
                          className="inline-flex items-center gap-1"
                          aria-expanded={!collapsed.has(key)}
                          onClick={() =>
                            setCollapsed((old) => {
                              const next = new Set(old);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            })
                          }
                        >
                          {collapsed.has(key) ? (
                            <ChevronRight className="size-3 rtl:rotate-180" />
                          ) : (
                            <ChevronDown className="size-3" />
                          )}
                          {grouping === 'issue'
                            ? `${row.projectRef.split('.').at(-1)}-${row.sequenceNumber} · ${row.title}`
                            : subtotal.groups[0]?.label || t('noInitiative')}{' '}
                          ({subtotal.count})
                        </button>
                      </th>
                      {total(subtotal.totalMinutes)}
                    </tr>
                  )}
                  {!collapsed.has(key) && (
                    <tr className="even:bg-muted/30">
                      <td className="border-e border-b px-2 py-1">
                        {!grouping ? (
                          row.id
                        ) : grouping === 'issue' ? (
                          <Link href={issuePath(workspaceSlug, row.projectRef, row.sequenceNumber)}>
                            {t('openIssue')}
                          </Link>
                        ) : null}
                      </td>
                      {visible.map((column) => (
                        <td
                          key={column}
                          className={`max-w-96 border-e border-b px-2 py-1 align-top break-words whitespace-pre-wrap ${column === 'hours' ? 'text-end tabular-nums' : ''}`}
                        >
                          {cell(row, column)}
                        </td>
                      ))}
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 bg-muted font-semibold">
            <tr>
              <th scope="row" className="border-e px-2 py-1 text-start">
                {t('reportTotal')}
              </th>
              {total(data.totalMinutes)}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
