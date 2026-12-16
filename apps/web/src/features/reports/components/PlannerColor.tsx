'use client';

import { Palette } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';

const colors = {
  blue: '#DBEAFE',
  mint: '#D1FAE5',
  yellow: '#FEF3C7',
  peach: '#FFEDD5',
  rose: '#FFE4E6',
  red: '#FECACA',
  orange: '#FED7AA',
  lavender: '#EDE9FE',
};
export function plannerColor(color?: string) {
  return Object.values(colors).find((value) => value === color) ?? colors.blue;
}

export default function PlannerColor({
  color,
  issue,
  onChange,
}: {
  color?: string;
  issue: string;
  onChange: (color: string | null) => void;
}) {
  const t = useTranslations('reports.planner');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="shrink-0 rounded p-1" aria-label={t('color', { issue })}>
          <Palette className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto space-y-2 p-2">
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(colors) as (keyof typeof colors)[]).map((name) => (
            <button
              key={name}
              type="button"
              title={t(name)}
              aria-label={t(name)}
              aria-pressed={plannerColor(color) === colors[name]}
              className="size-6 rounded border aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-primary"
              style={{ backgroundColor: colors[name] }}
              onClick={() => onChange(colors[name])}
            />
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
          {t('resetColor')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
