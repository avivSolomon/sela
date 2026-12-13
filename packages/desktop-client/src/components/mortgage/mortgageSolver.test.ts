import { monthlyPayment, summarizeMix } from '@actual-app/core/shared/mortgage';
import type { MortgageMix } from '@actual-app/core/shared/mortgage';

import {
  effectiveAnnualCost,
  irr,
  monthlyRateFor,
  numberOfPayments,
  presentValue,
  solve,
} from './mortgageSolver';

describe('mortgage solver', () => {
  it('PV, NPER and RATE invert the monthly payment', () => {
    const i = 0.045 / 12;
    const a = monthlyPayment(800_000, i, 240);
    expect(presentValue(a, i, 240)).toBeCloseTo(800_000, 4);
    expect(numberOfPayments(800_000, i, a)).toBeCloseTo(240, 6);
    expect(monthlyRateFor(800_000, 240, a)! * 12).toBeCloseTo(0.045, 8);
  });

  it('reports impossible cases as null', () => {
    // payment below the monthly interest never repays
    expect(numberOfPayments(1_000_000, 0.05 / 12, 4000)).toBeNull();
    // total payments below the loan would need a negative rate
    expect(monthlyRateFor(100_000, 10, 5_000)).toBeNull();
  });

  it('solves every unknown', () => {
    const base = { principal: 900_000, annualRate: 4.2, years: 25, payment: 0 };
    const payment = solve('payment', base)!;
    expect(solve('principal', { ...base, payment })).toBeCloseTo(900_000, 3);
    expect(solve('rate', { ...base, payment })).toBeCloseTo(4.2, 6);
    expect(solve('years', { ...base, payment })).toBeCloseTo(25, 6);
  });

  it('IRR of a plain loan equals its rate', () => {
    const i = 0.05 / 12;
    const a = monthlyPayment(100_000, i, 120);
    expect(
      irr([-100_000, ...Array.from({ length: 120 }, () => a)]),
    ).toBeCloseTo(i, 9);
  });

  it('effective annual cost of an unlinked fixed mix is its compounded rate', () => {
    const mix: MortgageMix = {
      prime: 6,
      primeChanges: [],
      cpi: { defaultAnnualPercent: 3, overrides: [], monthlyPercent: [] },
      tracks: [
        {
          id: 1,
          name: 'fixed',
          principal: 500_000,
          annualRate: 5,
          years: 20,
          linkage: 'fixed',
          rateChanges: [],
        },
      ],
    };
    // 5% nominal, compounded monthly ≈ 5.116%
    expect(effectiveAnnualCost(summarizeMix(mix))).toBeCloseTo(5.116, 2);
  });
});
