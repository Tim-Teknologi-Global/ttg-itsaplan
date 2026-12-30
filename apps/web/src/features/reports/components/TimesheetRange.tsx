'use client';

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { localDateKey, validReportRange } from '../utils/reportDates';
import { reportPreset } from '../utils/worklogReport';

const presets = [
  'today',
  'yesterday',
  'thisWeek',
  'lastWeek',
  'thisMonth',
  'lastMonth',
  'yearToDate',
] as const;
type Range = { from: string; to: string; preset?: string };
export default function TimesheetRange({
  range,
  onChange,
}: {
  range: Range;
  onChange: (range: Range) => void;
}) {
  const t = useTranslations('reports.revision');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(range);
  const valid = validReportRange(draft.from, draft.to);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(range);
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline">
          <CalendarDays className="size-4" />
          {range.from} – {range.to}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto max-w-[calc(100vw-1rem)] p-3" align="start">
        <div className="flex flex-wrap gap-3">
          <div className="grid content-start gap-1">
            {presets.map((preset) => (
              <Button
                key={preset}
                size="sm"
                variant="ghost"
                className="justify-start"
                onClick={() => setDraft({ ...reportPreset(preset, new Date()), preset })}
              >
                {t(preset)}
              </Button>
            ))}
          </div>
          <Calendar
            mode="range"
            selected={{
              from: draft.from ? new Date(`${draft.from}T12:00:00`) : undefined,
              to: draft.to ? new Date(`${draft.to}T12:00:00`) : undefined,
            }}
            onSelect={(next) =>
              setDraft({
                from: next?.from ? localDateKey(next.from) : '',
                to: next?.to ? localDateKey(next.to) : '',
              })
            }
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          <Input
            type="date"
            aria-label={t('from')}
            className="w-auto"
            value={draft.from}
            onChange={(e) => setDraft({ to: draft.to, from: e.target.value })}
          />
          <Input
            type="date"
            aria-label={t('to')}
            className="w-auto"
            value={draft.to}
            onChange={(e) => setDraft({ from: draft.from, to: e.target.value })}
          />
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t('cancel')}
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              onChange(draft);
              setOpen(false);
            }}
          >
            {t('apply')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
