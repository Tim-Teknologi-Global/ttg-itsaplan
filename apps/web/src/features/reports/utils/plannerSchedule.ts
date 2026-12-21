import type { PlannerIssue } from '@/lib/api/endpoints/reports';
import { plannerDayCount, shiftPlannerDay } from './planner';
import { validReportRange } from './reportDates';

export type Schedule = {
  startDate: string | null;
  dueDate: string | null;
  assigneeUserId: string | null;
};
export type ScheduleTarget = { day: string; assignee: string | null } | 'unschedule' | 'clear';
export type ScheduleMode = 'move' | 'start' | 'end';

export function plannerSchedule(
  issue: Pick<PlannerIssue, 'startDate' | 'dueDate' | 'assigneeId'>,
  target: ScheduleTarget,
  mode: ScheduleMode,
  offset = 0,
): Schedule | undefined {
  const { startDate, dueDate, assigneeId } = issue;
  if (typeof target === 'string')
    return mode === 'move'
      ? { startDate: null, dueDate: null, assigneeUserId: target === 'clear' ? null : assigneeId }
      : undefined;
  const start = startDate ?? dueDate;
  const end = dueDate ?? startDate;
  const scheduled = start && end && start <= end;
  if (mode !== 'move') {
    if (!scheduled) return;
    if ((mode === 'start' ? start : end) === target.day)
      return { startDate, dueDate, assigneeUserId: assigneeId };
    return {
      startDate: mode === 'start' ? (target.day > end ? end : target.day) : start,
      dueDate: mode === 'end' ? (target.day < start ? start : target.day) : end,
      assigneeUserId: assigneeId,
    };
  }
  const nextStart = shiftPlannerDay(target.day, -offset);
  const nextEnd = scheduled
    ? shiftPlannerDay(nextStart, plannerDayCount(start, end) - 1)
    : nextStart;
  if (!validReportRange(nextStart, nextEnd)) return;
  if (scheduled && start === nextStart)
    return { startDate, dueDate, assigneeUserId: target.assignee };
  return { startDate: nextStart, dueDate: nextEnd, assigneeUserId: target.assignee };
}
