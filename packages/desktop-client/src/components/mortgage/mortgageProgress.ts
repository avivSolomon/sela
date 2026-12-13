/**
 * Sela - where an existing mortgage stands today.
 *
 * The mix describes the whole loan from its first payment (`startMonth`). For
 * a mortgage that started in the past, some payments were already made: this
 * module tells how many, what they added up to (principal, interest, CPI
 * indexation), what is left, and the next payment - so the budget link only
 * schedules the payments that are still ahead, with this month's amounts.
 */
import * as monthUtils from '@actual-app/core/shared/months';
import type { MixSummary } from '@actual-app/core/shared/mortgage';

export type MortgageProgress = {
  /** Payments whose date is before today. */
  paidCount: number;
  remainingCount: number;
  totalCount: number;
  /** Date (YYYY-MM-DD) of the next payment, or null when fully repaid. */
  nextDate: string | null;
  /** First payment date (YYYY-MM-DD). */
  firstDate: string;
  /** Amounts of the next payment (all tracks together). */
  nextPayment: number;
  nextInterest: number;
  nextPrincipal: number;
  /** Totals of the payments already made. */
  paidSoFar: number;
  principalSoFar: number;
  interestSoFar: number;
  indexationSoFar: number;
  /** Outstanding balance after the payments already made. */
  balanceToday: number;
};

export function paymentDate(
  firstMonth: string,
  dayOfMonth: number,
  index: number,
): string {
  const month = monthUtils.addMonths(firstMonth, index);
  const last = Number(monthUtils.lastDayOfMonth(month).slice(8, 10));
  const day = Math.min(Math.max(1, Math.round(dayOfMonth)), last);
  return `${month}-${String(day).padStart(2, '0')}`;
}

export function defaultFirstMonth(): string {
  return monthUtils.addMonths(monthUtils.currentMonth(), 1);
}

export function mortgageProgress(
  summary: Pick<MixSummary, 'schedules' | 'totalPrincipal'>,
  startMonth: string | undefined,
  dayOfMonth: number,
  today: string = monthUtils.currentDay(),
): MortgageProgress {
  const firstMonth =
    startMonth && /^\d{4}-\d{2}$/.test(startMonth)
      ? startMonth
      : defaultFirstMonth();
  const totalCount = Math.max(0, ...summary.schedules.map(s => s.rows.length));

  let paidCount = 0;
  while (
    paidCount < totalCount &&
    paymentDate(firstMonth, dayOfMonth, paidCount) < today
  ) {
    paidCount++;
  }

  const sumRow = (index: number, field: 'payment' | 'interest') =>
    summary.schedules.reduce(
      (s, sch) => s + (sch.rows[index]?.[field] ?? 0),
      0,
    );

  let paidSoFar = 0;
  let principalSoFar = 0;
  let interestSoFar = 0;
  let indexationSoFar = 0;
  for (const schedule of summary.schedules) {
    for (const row of schedule.rows.slice(0, paidCount)) {
      paidSoFar += row.payment;
      principalSoFar += row.principal;
      interestSoFar += row.interest;
      indexationSoFar += row.indexation;
    }
  }

  const balanceToday =
    paidCount === 0
      ? summary.totalPrincipal
      : summary.schedules.reduce(
          (s, sch) => s + (sch.rows[paidCount - 1]?.balance ?? 0),
          0,
        );

  const remainingCount = totalCount - paidCount;
  const nextPayment = remainingCount > 0 ? sumRow(paidCount, 'payment') : 0;
  const nextInterest = remainingCount > 0 ? sumRow(paidCount, 'interest') : 0;

  return {
    paidCount,
    remainingCount,
    totalCount,
    nextDate:
      remainingCount > 0
        ? paymentDate(firstMonth, dayOfMonth, paidCount)
        : null,
    firstDate: paymentDate(firstMonth, dayOfMonth, 0),
    nextPayment,
    nextInterest,
    nextPrincipal: nextPayment - nextInterest,
    paidSoFar,
    principalSoFar,
    interestSoFar,
    indexationSoFar,
    balanceToday,
  };
}
