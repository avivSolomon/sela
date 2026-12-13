import type { ScheduleEntity } from '@actual-app/core/types/models';
import { describe, expect, it } from 'vitest';

import {
  getOccurrencesInMonth,
  getScheduleCategory,
  getScheduledAmountsByCategory,
} from './scheduledAmounts';

function makeSchedule(overrides: Partial<ScheduleEntity> = {}): ScheduleEntity {
  const date = {
    frequency: 'monthly' as const,
    interval: 1,
    start: '2026-01-10',
    endMode: 'never' as const,
    patterns: [],
    skipWeekend: false,
    weekendSolveMode: 'after' as const,
  };
  return {
    id: 's1',
    name: 'משכנתא',
    rule: 'r1',
    next_date: '2027-01-10',
    completed: false,
    posts_transaction: false,
    tombstone: false,
    _payee: 'p1',
    _account: 'a1',
    _amount: -500000,
    _amountOp: 'isapprox',
    _date: date,
    _conditions: [{ op: 'isapprox', field: 'date', value: date }],
    _actions: [
      { op: 'link-schedule', value: 's1' },
      { op: 'set', field: 'category', value: 'cat-mortgage' },
    ],
    ...overrides,
  } as ScheduleEntity;
}

describe('scheduled amounts in the budget', () => {
  it('reads the category from the schedule rule', () => {
    expect(getScheduleCategory(makeSchedule())).toBe('cat-mortgage');
    expect(getScheduleCategory(makeSchedule({ _actions: [] }))).toBeNull();
  });

  it('lists monthly occurrences inside a month', () => {
    const s = makeSchedule();
    expect(getOccurrencesInMonth(s, '2027-03', '2027-01-01')).toEqual([
      '2027-03-10',
    ]);
    // already past this month's occurrence
    expect(getOccurrencesInMonth(s, '2027-03', '2027-03-11')).toEqual([]);
  });

  it('projects a standing order into every future month', () => {
    const schedules = [makeSchedule()];
    const today = '2026-12-13';
    for (const month of ['2027-01', '2027-06', '2028-12']) {
      expect(
        getScheduledAmountsByCategory(schedules, month, today).get(
          'cat-mortgage',
        ),
      ).toBe(-500000);
    }
  });

  it('does not double count an occurrence that was already posted', () => {
    // next_date moved past December's occurrence → it was posted
    const schedules = [makeSchedule({ next_date: '2027-01-10' })];
    expect(
      getScheduledAmountsByCategory(schedules, '2026-12', '2026-12-05').size,
    ).toBe(0);
  });

  it('ignores past months and completed schedules', () => {
    expect(
      getScheduledAmountsByCategory([makeSchedule()], '2026-11', '2026-12-13')
        .size,
    ).toBe(0);
    expect(
      getScheduledAmountsByCategory(
        [makeSchedule({ completed: true })],
        '2027-02',
        '2026-12-13',
      ).size,
    ).toBe(0);
  });

  it('respects an end date', () => {
    const date = {
      frequency: 'monthly' as const,
      start: '2026-01-10',
      endMode: 'on_date' as const,
      endDate: '2027-02-28',
    };
    const s = makeSchedule({
      _date: date,
      _conditions: [{ op: 'isapprox', field: 'date', value: date }],
    });
    expect(
      getScheduledAmountsByCategory([s], '2027-02', '2026-12-13').size,
    ).toBe(1);
    expect(
      getScheduledAmountsByCategory([s], '2027-03', '2026-12-13').size,
    ).toBe(0);
  });
});
