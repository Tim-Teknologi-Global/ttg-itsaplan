'use client';

import { type PointerEvent } from 'react';
import Link from 'next/link';
import { Book, Bug, CircleDashed, GripVertical, Lightbulb, SquareCheck, Zap } from 'lucide-react';
import { useTranslations } from 'next-intl';
import StateIcon from '@/components/common/StateIcon';
import { PriorityIcon } from '@/components/common/IssueIcons';
import type { StateType } from '@/lib/api/endpoints/columns';
import type { PlannerIssue } from '@/lib/api/endpoints/reports';
import { issuePath } from '@/utils/paths';
import PlannerColor, { plannerColor } from './PlannerColor';
import type { ScheduleMode } from '../utils/plannerSchedule';

const typeIcons = new Map([
  ['book', Book],
  ['bug', Bug],
  ['feature', Lightbulb],
  ['lightbulb', Lightbulb],
  ['zap', Zap],
  ['task', SquareCheck],
  ['square-check', SquareCheck],
]);

export default function PlannerCard({
  item,
  workspaceSlug,
  compact,
  color,
  onColor,
  onPointer,
  onEdit,
  clippedStart,
  clippedEnd,
  selected,
  onSelect,
  dragging,
}: {
  item: PlannerIssue;
  workspaceSlug: string;
  compact: boolean;
  color?: string;
  onColor: (color: string | null) => void;
  onPointer?: (event: PointerEvent, mode: ScheduleMode) => void;
  onEdit?: () => void;
  clippedStart?: boolean;
  clippedEnd?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  dragging?: boolean;
}) {
  const t = useTranslations('reports.planner');
  const icon = item.typeIcon?.trim() ?? '';
  const TypeIcon = typeIcons.get(icon) ?? (item.typeName ? SquareCheck : CircleDashed);
  return (
    <div
      className={`group @container relative flex min-h-10 min-w-0 items-center gap-0.5 rounded border border-black/10 px-1 py-0.5 text-xs text-slate-900 ${selected ? 'ring-2 ring-primary' : ''} ${dragging ? 'opacity-40' : ''}`}
      style={{ backgroundColor: plannerColor(color) }}
      title={`${item.identifier} · ${item.title} · ${item.status}${item.priority ? ` · ${item.priority}` : ''}${item.startDate || item.dueDate ? ` · ${item.startDate ?? item.dueDate} → ${item.dueDate ?? item.startDate}` : ''}`}
    >
      {onPointer && (
        <button
          type="button"
          className="shrink-0 cursor-grab touch-none"
          aria-label={t('editSchedule')}
          onPointerDown={(event) => onPointer(event, 'move')}
          onClick={onEdit}
        >
          <GripVertical className="size-3.5 @max-[4rem]:w-2.5" />
        </button>
      )}
      <Link
        href={issuePath(workspaceSlug, item.projectRef, item.sequenceNumber)}
        onFocus={onSelect}
        target="_blank"
        rel="noopener noreferrer"
        className="min-w-0 flex-1 hover:underline"
      >
        <span className="flex items-center gap-1">
          <span
            title={item.typeName ?? t('issueType')}
            aria-label={item.typeName ?? t('issueType')}
            style={{ color: item.typeColor || undefined }}
            className="hidden shrink-0 @[6rem]:inline-flex"
          >
            {/^\p{Extended_Pictographic}/u.test(icon) ? icon : <TypeIcon className="size-3.5" />}
          </span>
          {item.priority && (
            <span className="shrink-0" title={item.priority}>
              <PriorityIcon priority={item.priority} className="size-3.5" />
            </span>
          )}
          <span className="hidden shrink-0 @[4rem]:inline-flex" title={item.status}>
            <StateIcon
              stateType={item.stateType as StateType}
              color={item.stateColor || 'currentColor'}
            />
          </span>
          <span className="truncate font-semibold">
            {clippedStart && '‹ '}
            {item.identifier}
            {clippedEnd && ' ›'}
          </span>
        </span>
        <span
          dir="auto"
          className={`${compact ? 'block truncate' : 'line-clamp-7 wrap-anywhere'} ${item.completed ? 'line-through opacity-75' : ''}`}
        >
          {item.title}
        </span>
      </Link>
      <div className="absolute end-1 top-1 rounded bg-inherit opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
        <PlannerColor color={color} issue={item.identifier} onChange={onColor} />
      </div>
      {onPointer && clippedStart === false && (
        <button
          type="button"
          className="absolute inset-y-0 start-0 w-1.5 cursor-ew-resize touch-none opacity-0 group-hover:opacity-100 hover:bg-slate-900/30 focus-visible:opacity-100"
          onPointerDown={(event) => onPointer(event, 'start')}
          onClick={onEdit}
          aria-label={t('resizeStart')}
        />
      )}
      {onPointer && clippedEnd === false && (
        <button
          type="button"
          className="absolute inset-y-0 end-0 w-1.5 cursor-ew-resize touch-none opacity-0 group-hover:opacity-100 hover:bg-slate-900/30 focus-visible:opacity-100"
          onPointerDown={(event) => onPointer(event, 'end')}
          onClick={onEdit}
          aria-label={t('resizeEnd')}
        />
      )}
    </div>
  );
}
