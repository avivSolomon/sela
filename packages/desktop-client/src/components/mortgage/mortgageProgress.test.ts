import { summarizeMix } from '@actual-app/core/shared/mortgage';
import type { MortgageMix } from '@actual-app/core/shared/mortgage';

import { mortgageProgress, paymentDate } from './mortgageProgress';

const mix: MortgageMix = {
  prime: 6,
  primeChanges: [],
  cpi: { defaultAnnualPercent: 0, overrides: [], monthlyPercent: [] },
  tracks: [
    {
      id: 1,
      name: 'fixed',
      principal: 120_000,
      annualRate: 0,
      years: 10,
      linkage: 'fixed',
      rateChanges: [],
    },
  ],
};

describe('mortgage progress', () => {
  it('clamps the payment day to the length of the month', () => {
    expect(paymentDate('2027-01', 31, 1)).toBe('2027-02-28');
    expect(paymentDate('2027-01', 10, 0)).toBe('2027-01-10');
  });

  it('a mortgage that has not started yet has nothing paid', () => {
    const p = mortgageProgress(summarizeMix(mix), '2027-01', 10, '2026-12-13');
    expect(p.paidCount).toBe(0);
    expect(p.remainingCount).toBe(120);
    expect(p.nextDate).toBe('2027-01-10');
    expect(p.balanceToday).toBe(120_000);
    expect(p.nextPayment).toBeCloseTo(1000, 6);
  });

  it('counts the payments made since a start in the past', () => {
    // started January 2026, paid on the 10th: Jan..Dec 10th are before Dec 13th
    const p = mortgageProgress(summarizeMix(mix), '2026-01', 10, '2026-12-13');
    expect(p.paidCount).toBe(12);
    expect(p.remainingCount).toBe(108);
    expect(p.nextDate).toBe('2027-01-10');
    expect(p.paidSoFar).toBeCloseTo(12_000, 6);
    expect(p.principalSoFar).toBeCloseTo(12_000, 6);
    expect(p.balanceToday).toBeCloseTo(108_000, 6);
  });

  it('a payment due today is still ahead', () => {
    const p = mortgageProgress(summarizeMix(mix), '2026-12', 13, '2026-12-13');
    expect(p.paidCount).toBe(0);
    expect(p.nextDate).toBe('2026-12-13');
  });

  it('splits the next payment into principal and interest', () => {
    const withRate: MortgageMix = {
      ...mix,
      tracks: [{ ...mix.tracks[0], annualRate: 6 }],
    };
    const p = mortgageProgress(
      summarizeMix(withRate),
      '2027-01',
      10,
      '2026-12-13',
    );
    // first month's interest on 120,000 at 6% / 12
    expect(p.nextInterest).toBeCloseTo(600, 6);
    expect(p.nextPrincipal).toBeCloseTo(p.nextPayment - 600, 6);
  });

  it('a fully repaid mortgage has nothing left', () => {
    const p = mortgageProgress(summarizeMix(mix), '2010-01', 10, '2026-12-13');
    expect(p.remainingCount).toBe(0);
    expect(p.nextDate).toBeNull();
    expect(p.balanceToday).toBeCloseTo(0, 6);
  });
});
