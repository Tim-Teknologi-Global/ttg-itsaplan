'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { ReportOption } from '@/lib/api/endpoints/reports';

export default function TimesheetPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReportOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('reports.revision');
  const [search, setSearch] = useState('');
  const selected = value ? value.split(',') : [];
  const matched = options.filter((option) =>
    option.label.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="grid gap-1 text-sm">
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="justify-between" aria-label={label}>
            {label}
            <span className="text-muted-foreground">{selected.length || t('all')}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="space-y-2">
          <Input
            aria-label={t('search')}
            placeholder={t('search')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="max-h-64 space-y-1 overflow-auto">
            {matched.slice(0, 100).map(({ id, label }) => (
              <label key={id} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(id)}
                  onChange={(event) =>
                    onChange(
                      (event.target.checked
                        ? [...selected, id]
                        : selected.filter((item) => item !== id)
                      ).join(','),
                    )
                  }
                />
                {label}
              </label>
            ))}
            {!matched.length && <p className="text-sm text-muted-foreground">{t('noOptions')}</p>}
            {matched.length > 100 && (
              <p className="text-sm text-muted-foreground">{t('narrowSearch')}</p>
            )}
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={!selected.length}
            onClick={() => onChange('')}
          >
            {t('clear')}
          </Button>
        </PopoverContent>
      </Popover>
      {!!selected.length && (
        <div className="flex flex-wrap gap-1">
          {selected.map((id) => (
            <button
              key={id}
              type="button"
              className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 text-xs"
              onClick={() => onChange(selected.filter((item) => item !== id).join(','))}
            >
              {options.find((option) => option.id === id)?.label ?? id} ×
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
