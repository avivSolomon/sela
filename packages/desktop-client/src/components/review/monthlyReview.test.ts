import { buildMonthReview, reviewTotals } from './monthlyReview';
import type { ReviewCategory } from './monthlyReview';

const categories: ReviewCategory[] = [
  { id: 'food', name: 'מזון', groupName: 'הוצאות', isIncome: false },
  { id: 'fun', name: 'בילויים', groupName: 'הוצאות', isIncome: false },
  { id: 'rent', name: 'שכירות', groupName: 'הוצאות', isIncome: false },
  { id: 'salary', name: 'משכורת', groupName: 'הכנסות', isIncome: true },
];

const cells = [
  { name: 'budget202611!total-income', value: 1000000 },
  { name: 'budget202611!total-spent', value: -850000 },
  { name: 'budget202611!total-budgeted', value: -800000 },
  { name: 'budget202611!sum-amount-food', value: -250000 },
  { name: 'budget202611!leftover-food', value: -30000 },
  { name: 'budget202611!sum-amount-fun', value: -100000 },
  { name: 'budget202611!leftover-fun', value: -5000 },
  { name: 'budget202611!sum-amount-rent', value: -500000 },
  { name: 'budget202611!leftover-rent', value: 0 },
];

describe('monthly review', () => {
  it('summarizes a month: income, spending, overspent categories', () => {
    const review = buildMonthReview('2026-11', cells, categories, {
      balance: 420000,
      netWorth: 1000000,
    });
    expect(review.income).toBe(1000000);
    expect(review.spent).toBe(850000);
    expect(review.net).toBe(150000);
    expect(review.budgeted).toBe(800000);
    expect(review.overspent.map(c => c.name)).toEqual(['מזון', 'בילויים']);
    expect(review.overspentTotal).toBe(-35000);
    expect(review.topExpenses.map(c => c.name)).toEqual([
      'שכירות',
      'מזון',
      'בילויים',
    ]);
  });

  it('adds up a range of months', () => {
    const a = buildMonthReview('2026-10', [], categories, {
      balance: 100000,
      netWorth: 0,
    });
    const b = buildMonthReview('2026-11', cells, categories, {
      balance: 420000,
      netWorth: 0,
    });
    const totals = reviewTotals([b, a]);
    expect(totals.income).toBe(1000000);
    expect(totals.monthsWithOverspending).toBe(1);
    expect(totals.balanceChange).toBe(320000);
    expect(totals.averageSpent).toBe(425000);
  });
});
