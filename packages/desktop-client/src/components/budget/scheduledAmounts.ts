// Sela — expected (not yet posted) schedule amounts per category and month.
//
// Actual only shows upcoming schedules in the account register; the budget
// stays at 0 "spent" for future months until a transaction is actually
// posted. For a standing order (הוראת קבע) that looks wrong, so the budget
// adds the expected occurrences of every schedule whose rule assigns a
// category, for the current month onwards.

import * as monthUtils from '@actual-app/core/shared/months';
import {
  extractScheduleConds,
  getNextDate,
  getScheduledAmount,
} from '@actual-app/core/shared/schedules';
import type {
  CategoryEntity,
  RuleActionEntity,
  ScheduleEntity,
} from '@actual-app/core/types/models';

export function getScheduleCategory(
  schedule: ScheduleEntity,
): CategoryEntity['id'] | null {
  const actions: RuleActionEntity[] = schedule._actions ?? [];
  const action = actions.find(
    a =>
      a.op === 'set' &&
      a.field === 'category' &&
      !(a.options && 'splitIndex' in a.options && a.options.splitIndex),
  );
  return action && 'value' in action && typeof action.value === 'string'
    ? action.value
    : null;
}

/** Dates (YYYY-MM-DD) on which the schedule occurs in `month`, from `from`. */
export function getOccurrencesInMonth(
  schedule: ScheduleEntity,
  month: string,
  from: string,
): string[] {
  const monthStart = monthUtils.firstDayOfMonth(month);
  const monthEnd = monthUtils.lastDayOfMonth(month);
  const start = from > monthStart ? from : monthStart;
  if (start > monthEnd) return [];

  const dateCond =
    extractScheduleConds(schedule._conditions ?? []).date ??
    (schedule._date
      ? { op: 'is', field: 'date', value: schedule._date }
      : null);
  if (!dateCond) return [];

  if (typeof dateCond.value === 'string') {
    return dateCond.value >= start && dateCond.value <= monthEnd
      ? [dateCond.value]
      : [];
  }

  const dates: string[] = [];
  let cursor = start;
  // a month has at most 31 daily occurrences
  for (let guard = 0; guard < 32; guard++) {
    const next = getNextDate(dateCond, monthUtils.parseDate(cursor));
    if (!next || next < cursor || next > monthEnd) break;
    dates.push(next);
    cursor = monthUtils.addDays(next, 1);
  }
  return dates;
}

/**
 * Sum of expected schedule amounts (integer cents, negative = expense) per
 * category for `month`. Months before the current month are left alone:
 * their real transactions are already in the budget.
 */
export function getScheduledAmountsByCategory(
  schedules: readonly ScheduleEntity[],
  month: string,
  today: string = monthUtils.currentDay(),
): Map<CategoryEntity['id'], number> {
  const totals = new Map<CategoryEntity['id'], number>();
  if (month < monthUtils.monthFromDate(today)) return totals;

  for (const schedule of schedules) {
    if (schedule.completed || schedule.tombstone || !schedule.next_date) {
      continue;
    }
    const categoryId = getScheduleCategory(schedule);
    if (!categoryId) continue;

    // next_date is the first occurrence that has not been posted yet
    const from = schedule.next_date > today ? schedule.next_date : today;
    const count = getOccurrencesInMonth(schedule, month, from).length;
    if (!count) continue;

    const amount = getScheduledAmount(schedule._amount);
    totals.set(categoryId, (totals.get(categoryId) ?? 0) + amount * count);
  }
  return totals;
}
