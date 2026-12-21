'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { PlannerIssue } from '@/lib/api/endpoints/reports';
import { plannerDayCount } from './utils/planner';
import {
  plannerSchedule,
  type Schedule,
  type ScheduleMode,
  type ScheduleTarget,
} from './utils/plannerSchedule';

export function usePlannerDrag({
  calendar,
  targetAllowed,
  onSave,
}: {
  calendar: React.RefObject<HTMLDivElement | null>;
  targetAllowed: (issue: PlannerIssue, assignee: string | null) => boolean;
  onSave: (issue: PlannerIssue, schedule: Schedule) => void;
}) {
  const [preview, setPreview] = useState<{
    issue: PlannerIssue;
    schedule?: Schedule;
    target?: ScheduleTarget;
  }>();
  const cleanup = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cleanup.current?.(), []);

  function begin(
    event: PointerEvent,
    issue: PlannerIssue,
    mode: ScheduleMode,
    fromSidebar: boolean,
  ) {
    if (event.button !== 0 || !event.isPrimary) return;
    cleanup.current?.();
    const button = event.currentTarget;
    const pointer = event.pointerId;
    const start = { x: event.clientX, y: event.clientY };
    let position = start;
    let moved = false;
    let canceled = false;
    let frame = 0;
    let result: Schedule | undefined;

    function dayAt(x: number) {
      return Array.from(
        calendar.current?.querySelectorAll<HTMLElement>('[data-planner-day]') ?? [],
      ).find((header) => {
        const rect = header.getBoundingClientRect();
        return x >= rect.left && x < rect.right;
      })?.dataset.plannerDay;
    }
    const grabbed = dayAt(start.x);
    const first = issue.startDate ?? issue.dueDate;
    const offset =
      !fromSidebar && mode === 'move' && grabbed && first ? plannerDayCount(first, grabbed) - 1 : 0;
    function render() {
      const el = document.elementFromPoint(position.x, position.y);
      const zone = el?.closest<HTMLElement>('[data-planner-zone]')?.dataset.plannerZone;
      const lane = el?.closest<HTMLElement>('[data-planner-lane]')?.dataset.plannerLane;
      const day = el?.closest('[data-planner-person]') ? undefined : dayAt(position.x);
      const assignee = lane || null;
      let target: ScheduleTarget | undefined;
      if (zone === 'unschedule' && mode === 'move') target = zone;
      if (zone === 'clear' && mode === 'move' && targetAllowed(issue, null)) target = zone;
      if (
        lane !== undefined &&
        day &&
        (mode === 'move' ? targetAllowed(issue, assignee) : assignee === issue.assigneeId)
      )
        target = { day, assignee };
      result = target === undefined ? undefined : plannerSchedule(issue, target, mode, offset);
      setPreview({ issue, schedule: result, target });
    }
    function scroll() {
      if (!moved || canceled) return;
      const el = calendar.current;
      const rect = el?.getBoundingClientRect();
      if (
        el &&
        rect &&
        position.x >= rect.left &&
        position.x <= rect.right &&
        position.y >= rect.top &&
        position.y <= rect.bottom
      ) {
        const x = position.x < rect.left + 38 ? -13 : position.x > rect.right - 38 ? 13 : 0;
        const y = position.y < rect.top + 38 ? -13 : position.y > rect.bottom - 38 ? 13 : 0;
        const before = [el.scrollLeft, el.scrollTop];
        if (x || y) el.scrollBy(x, y);
        if (el.scrollLeft !== before[0] || el.scrollTop !== before[1]) render();
      }
      frame = requestAnimationFrame(scroll);
    }
    function move(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointer || canceled) return;
      position = { x: e.clientX, y: e.clientY };
      if (!moved && Math.hypot(start.x - position.x, start.y - position.y) < 5) return;
      if (!moved) {
        moved = true;
        frame = requestAnimationFrame(scroll);
      }
      render();
    }
    function stop() {
      cleanup.current?.();
      if (moved) setPreview(undefined);
    }
    function preventClick() {
      const suppress = (e: MouseEvent) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      window.addEventListener('click', suppress, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', suppress, true), 0);
    }
    function end(e: globalThis.PointerEvent) {
      if (e.pointerId !== pointer) return;
      if (moved) {
        preventClick();
        if (!canceled) {
          position = { x: e.clientX, y: e.clientY };
          render();
          if (result) onSave(issue, result);
        }
      }
      stop();
    }
    function cancel(e: globalThis.PointerEvent) {
      if (e.pointerId === pointer) stop();
    }
    function lostCapture(event: Event) {
      if (event instanceof globalThis.PointerEvent) cancel(event);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && moved) {
        e.preventDefault();
        canceled = true;
        setPreview(undefined);
      }
    }
    button.setPointerCapture(pointer);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    button.addEventListener('lostpointercapture', lostCapture);
    cleanup.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      button.removeEventListener('lostpointercapture', lostCapture);
      if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
      cleanup.current = undefined;
    };
  }
  return { preview, begin };
}
