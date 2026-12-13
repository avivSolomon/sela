/**
 * Sela - "Monthly review": what happened in each past month and how we got
 * here. Built from the budget's own per-month values (envelope or tracking
 * budget sheets) and the account balances at the end of every month.
 */

export type ReviewCategory = {
  id: string;
  name: string;
  groupName: string;
  isIncome: boolean;
};

export type CategoryAmount = { id: string; name: string; amount: number };

export type MonthReview = {
  month: string;
  income: number; // integer cents
  spent: number; // positive = money out
  budgeted: number;
  net: number; // income - spent
  /** Categories that ended the month below zero (amount is negative). */
  overspent: CategoryAmount[];
  overspentTotal: number; // negative
  /** Biggest expense categories of the month (amount positive). */
  topExpenses: CategoryAmount[];
  /** On-budget accounts at the end of the month, and all accounts. */
  balance: number;
  netWorth: number;
};

type Cell = { name: string; value: number | string | boolean };

function cellMap(cells: Cell[]) {
  const map = new Map<string, number>();
  for (const cell of cells) {
    const key = cell.name.split('!').pop() ?? cell.name;
    map.set(key, typeof cell.value === 'number' ? cell.value : 0);
  }
  return map;
}

export function buildMonthReview(
  month: string,
  cells: Cell[],
  categories: ReviewCategory[],
  balances: { balance: number; netWorth: number },
): MonthReview {
  const values = cellMap(cells);
  const get = (key: string) => values.get(key) ?? 0;

  const expenses = categories.filter(c => !c.isIncome);
  const overspent = expenses
    .map(c => ({ id: c.id, name: c.name, amount: get(`leftover-${c.id}`) }))
    .filter(c => c.amount < 0)
    .sort((a, b) => a.amount - b.amount);
  const topExpenses = expenses
    .map(c => ({ id: c.id, name: c.name, amount: -get(`sum-amount-${c.id}`) }))
    .filter(c => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);

  const income = get('total-income');
  const spent = -get('total-spent');

  return {
    month,
    income,
    spent,
    budgeted: Math.abs(get('total-budgeted')),
    net: income - spent,
    overspent,
    overspentTotal: overspent.reduce((s, c) => s + c.amount, 0),
    topExpenses,
    balance: balances.balance,
    netWorth: balances.netWorth,
  };
}

export type ReviewTotals = {
  income: number;
  spent: number;
  net: number;
  monthsWithOverspending: number;
  averageSpent: number;
  balanceChange: number;
};

export function reviewTotals(months: MonthReview[]): ReviewTotals {
  const income = months.reduce((s, m) => s + m.income, 0);
  const spent = months.reduce((s, m) => s + m.spent, 0);
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  return {
    income,
    spent,
    net: income - spent,
    monthsWithOverspending: months.filter(m => m.overspent.length > 0).length,
    averageSpent: months.length ? Math.round(spent / months.length) : 0,
    balanceChange:
      sorted.length > 1
        ? sorted[sorted.length - 1].balance - sorted[0].balance
        : 0,
  };
}
