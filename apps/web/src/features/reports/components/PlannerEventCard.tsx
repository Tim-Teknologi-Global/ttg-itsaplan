import { CalendarDays } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { PlannerEvent } from '@/lib/api/endpoints/reports';

export default function PlannerEventCard({
  event,
  onEdit,
}: {
  event: PlannerEvent;
  onEdit?: () => void;
}) {
  const t = useTranslations('reports.planner.events');
  const type = t(event.type);
  const label = event.title ? `${type} · ${event.title}` : type;
  const fullTitle = event.minutesPerDay
    ? `${label} · ${t('duration', { minutes: event.minutesPerDay })}`
    : label;
  const classes = `flex w-full min-w-0 items-start gap-1 rounded border border-dashed bg-accent px-1.5 py-1 text-start text-xs text-accent-foreground ${onEdit ? 'hover:bg-muted' : ''}`;
  const content = (
    <>
      <CalendarDays aria-hidden className="size-3.5 shrink-0" />
      <span aria-hidden className="line-clamp-7 wrap-anywhere" dir="auto">
        <span className="font-medium">{type}</span>
        {event.title && <> · {event.title}</>}
      </span>
      <span className="sr-only">{fullTitle}</span>
    </>
  );
  return onEdit ? (
    <button type="button" className={classes} title={fullTitle} onClick={onEdit}>
      {content}
    </button>
  ) : (
    <div className={classes} title={fullTitle}>
      {content}
    </div>
  );
}
