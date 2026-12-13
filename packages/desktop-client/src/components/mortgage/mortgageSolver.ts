/**
 * Sela - solve one unknown of a Spitzer loan from the other three, like
 * Excel's PMT / PV / NPER / RATE, plus the IRR (effective annual cost) of a
 * whole mix.
 */
import { monthlyPayment } from '@actual-app/core/shared/mortgage';
import type { MixSummary } from '@actual-app/core/shared/mortgage';

export type SolveFor = 'payment' | 'principal' | 'rate' | 'years';

export type SolverInput = {
  principal: number; // ₪
  annualRate: number; // %
  years: number;
  payment: number; // ₪ per month
};

/** Loan amount a monthly payment can carry (PV). */
export function presentValue(
  payment: number,
  monthlyRate: number,
  months: number,
): number {
  if (months <= 0 || payment <= 0) return 0;
  if (monthlyRate === 0) return payment * months;
  return (payment * (1 - Math.pow(1 + monthlyRate, -months))) / monthlyRate;
}

/** Months needed to repay (NPER); null if the payment never covers the interest. */
export function numberOfPayments(
  principal: number,
  monthlyRate: number,
  payment: number,
): number | null {
  if (payment <= 0 || principal <= 0) return null;
  if (monthlyRate === 0) return principal / payment;
  if (payment <= principal * monthlyRate) return null;
  return (
    -Math.log(1 - (principal * monthlyRate) / payment) /
    Math.log(1 + monthlyRate)
  );
}

/** Monthly rate (RATE) by bisection; null if no non-negative rate fits. */
export function monthlyRateFor(
  principal: number,
  months: number,
  payment: number,
): number | null {
  if (principal <= 0 || months <= 0 || payment <= 0) return null;
  if (payment * months < principal - 1e-6) return null;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (monthlyPayment(principal, mid, months) > payment) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Internal rate of return per period; cashflows[0] is "now". */
export function irr(cashflows: number[]): number | null {
  const npv = (r: number) =>
    cashflows.reduce((s, cf, t) => s + cf / Math.pow(1 + r, t), 0);
  let lo = -0.99;
  let hi = 1;
  const fLo = npv(lo);
  if (fLo * npv(hi) > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) * fLo > 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function solve(solveFor: SolveFor, input: SolverInput): number | null {
  const i = input.annualRate / 100 / 12;
  const n = Math.round(input.years * 12);
  switch (solveFor) {
    case 'payment':
      return input.principal > 0 && n > 0
        ? monthlyPayment(input.principal, i, n)
        : null;
    case 'principal':
      return input.payment > 0 && n > 0
        ? presentValue(input.payment, i, n)
        : null;
    case 'years': {
      const months = numberOfPayments(input.principal, i, input.payment);
      return months == null ? null : months / 12;
    }
    case 'rate': {
      const r = monthlyRateFor(input.principal, n, input.payment);
      return r == null ? null : r * 12 * 100;
    }
    default:
      return null;
  }
}

/**
 * Effective annual cost (%) of the whole mix: the IRR of "receive the loan,
 * pay every monthly payment", annualized. Includes the CPI indexation.
 */
export function effectiveAnnualCost(
  summary: Pick<MixSummary, 'schedules' | 'totalPrincipal'>,
): number | null {
  const months = Math.max(0, ...summary.schedules.map(s => s.rows.length));
  if (summary.totalPrincipal <= 0 || months === 0) return null;
  const flows = [-summary.totalPrincipal];
  for (let m = 0; m < months; m++) {
    flows.push(
      summary.schedules.reduce((sum, s) => sum + (s.rows[m]?.payment ?? 0), 0),
    );
  }
  const monthly = irr(flows);
  return monthly == null ? null : (Math.pow(1 + monthly, 12) - 1) * 100;
}
