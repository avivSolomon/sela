import type { MortgageMix } from '@actual-app/core/shared/mortgage';

import { planLinkRefresh } from './BudgetLinkSection';
import type { SavedLink } from './BudgetLinkSection';

const mix: MortgageMix = {
  prime: 6,
  primeChanges: [],
  cpi: { defaultAnnualPercent: 0, overrides: [], monthlyPercent: [] },
  startMonth: '2027-01',
  tracks: [
    {
      id: 1,
      name: 'fixed',
      principal: 120_000,
      annualRate: 6,
      years: 10,
      linkage: 'fixed',
      rateChanges: [],
    },
  ],
};

const link: SavedLink = {
  scheduleId: 's1',
  accountId: 'a1',
  dayOfMonth: 10,
  postsTransaction: true,
  linkedAt: '2026-12-14T10:00:00Z',
  amount: 1332.25,
  interest: 600,
  months: 120,
  nextDate: '2027-01-10',
};

describe('planLinkRefresh', () => {
  it('does nothing while the next payment is still the one that was linked', () => {
    expect(planLinkRefresh(link, mix, '2026-12-20')).toBeNull();
    expect(planLinkRefresh(link, mix, '2027-01-10')).toBeNull();
  });

  it('moves to the next payment, with less interest, once a payment date passed', () => {
    const next = planLinkRefresh(link, mix, '2027-01-11');
    expect(next?.nextDate).toBe('2027-02-10');
    expect(next?.remainingCount).toBe(119);
    expect(next?.nextInterest).toBeLessThan(600);
    expect(next?.nextPrincipal).toBeGreaterThan(1332.25 - 600);
  });

  it('skips a link saved before the refresh existed', () => {
    expect(
      planLinkRefresh({ ...link, nextDate: undefined }, mix, '2027-05-01'),
    ).toBeNull();
  });
});
