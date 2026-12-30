export type PlannerSpan = { id: number; startDate: string | null; dueDate: string | null };
export const plannerPresets = ['week', 'twoWeeks', 'threeWeeks', 'month', 'custom'] as const;
export type PlannerPreset = (typeof plannerPresets)[number];
const dayMs = 86_400_000;
const numberOf = (day: string) => Date.parse(day) / dayMs;
const keyOf = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
export const plannerDayCount = (from: string, to: string) => numberOf(to) - numberOf(from) + 1;
export const shiftPlannerDay = (day: string, offset: number) => keyOf(numberOf(day) + offset);

export function presetRange(day: string, preset: Exclude<PlannerPreset, 'custom'>, offset = 0) {
  const date = new Date(day);
  if (preset === 'month') {
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + offset);
    const from = date.toISOString().slice(0, 10);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    return { from, to: date.toISOString().slice(0, 10) };
  }
  const count = preset === 'week' ? 7 : preset === 'twoWeeks' ? 14 : 21;
  const from = shiftPlannerDay(day, offset * count - ((date.getUTCDay() + 6) % 7));
  return { from, to: shiftPlannerDay(from, count - 1) };
}

export function stackPlannerItems<T extends PlannerSpan>(
  items: T[],
  from: string,
  to: string,
  heightOf: (item: T) => number,
) {
  const bottoms = Array<number>(plannerDayCount(from, to)).fill(0);
  const sorted = items
    .flatMap((item) => {
      const start = item.startDate ?? item.dueDate;
      const end = item.dueDate ?? item.startDate;
      if (!start || !end || end < start || end < from || start > to) return [];
      return [
        {
          item,
          start: start < from ? from : start,
          end: end > to ? to : end,
          days: plannerDayCount(start, end),
        },
      ];
    })
    .sort((a, b) => b.days - a.days || a.start.localeCompare(b.start));
  return sorted.map(({ item, start, end }) => {
    const first = plannerDayCount(from, start) - 1;
    const afterLast = plannerDayCount(from, end);
    const top = Math.max(...bottoms.slice(first, afterLast));
    bottoms.fill(top + heightOf(item) + 4, first, afterLast);
    return { item, start, end, top };
  });
}
