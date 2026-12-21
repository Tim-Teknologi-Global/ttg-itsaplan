import { localDateKey } from './reportDates';
import { shiftPlannerDay } from './planner';

export type ReportBucket = 'day' | 'week' | 'month';
export const reportDimensions = ['user', 'project', 'initiative', 'issue', 'team'] as const;
export type ReportDimension = (typeof reportDimensions)[number];
export function periodKey(day: string, bucket: ReportBucket) {
  if (bucket === 'day') return day;
  if (bucket === 'month') return `${day.slice(0, 7)}-01`;
  return shiftPlannerDay(day, -((new Date(day).getUTCDay() + 6) % 7));
}

export function nextPeriod(day: string, bucket: ReportBucket) {
  if (bucket !== 'month') return shiftPlannerDay(day, bucket === 'week' ? 7 : 1);
  const date = new Date(day);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
}

export function reportPreset(preset: string, now: Date) {
  const today = localDateKey(now);
  const week = periodKey(today, 'week');
  const month = periodKey(today, 'month');
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const day = shiftPlannerDay(today, -1);
      return { from: day, to: day };
    }
    case 'thisWeek':
      return { from: week, to: shiftPlannerDay(week, 6) };
    case 'lastWeek':
      return { from: shiftPlannerDay(week, -7), to: shiftPlannerDay(week, -1) };
    case 'lastMonth': {
      const day = shiftPlannerDay(month, -1);
      return { from: periodKey(day, 'month'), to: day };
    }
    case 'yearToDate':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    default:
      return { from: month, to: shiftPlannerDay(nextPeriod(month, 'month'), -1) };
  }
}

export function reportPeriods(from: string, to: string, bucket: ReportBucket) {
  const periods: string[] = [];
  const end = periodKey(to, bucket);
  for (let day = periodKey(from, bucket); day <= end;) {
    periods.push(day);
    if (day === end) break;
    const next = nextPeriod(day, bucket);
    if (next <= day) break;
    day = next;
  }
  return periods;
}
