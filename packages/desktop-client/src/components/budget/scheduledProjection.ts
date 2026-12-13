// Sela - project category balances into the coming months, counting the
// recurring transactions (schedules) that have not been posted yet.
//
// Envelope budgeting carries a category's leftover into the next month only
// when it is positive, or when the category has "rollover overspending"
// (carryover) turned on; otherwise overspending is absorbed by "To budget"
// and the next month starts from zero. The projection follows the same rule,
// so a future month shows the balance the user will really see.

export type CategoryMonthValues = {
  budget: number; // integer cents
  spent: number; // posted so far (negative = expense)
  leftover: number; // the balance the budget shows today
  carryover: boolean;
};

export type Projection = {
  expected: number; // not yet posted this month (negative = expense)
  projected: number; // balance including all expected amounts up to now
};

/**
 * @param months   consecutive months, the first one being the current month
 * @param values   month -> category -> the budget's own values
 * @param expected month -> category -> expected (unposted) amount
 */
export function projectBalances(
  months: string[],
  categoryIds: string[],
  values: Map<string, Map<string, CategoryMonthValues>>,
  expected: Map<string, Map<string, number>>,
  budgetType: 'envelope' | 'tracking' = 'envelope',
): Map<string, Map<string, Projection>> {
  const result = new Map<string, Map<string, Projection>>();

  for (const id of categoryIds) {
    let previous: { projected: number; carryover: boolean } | null = null;

    months.forEach((month, index) => {
      const v = values.get(month)?.get(id) ?? {
        budget: 0,
        spent: 0,
        leftover: 0,
        carryover: false,
      };
      const exp = expected.get(month)?.get(id) ?? 0;

      let projected: number;
      if (index === 0 || previous == null) {
        // the current month: today's balance plus what is still to come
        projected = v.leftover + exp;
      } else if (budgetType === 'tracking') {
        const carried = previous.carryover ? previous.projected : 0;
        projected = v.budget + v.spent + exp + carried;
      } else {
        const carried =
          previous.projected > 0 || previous.carryover ? previous.projected : 0;
        projected = v.budget + v.spent + exp + carried;
      }

      if (!result.has(month)) result.set(month, new Map());
      result.get(month)!.set(id, { expected: exp, projected });
      previous = { projected, carryover: v.carryover };
    });
  }

  return result;
}

/** Parses the `{ name: "budget202701!leftover-<id>", value }` list. */
export function parseEnvelopeMonth(
  cells: { name: string; value: number | string | boolean }[],
  categoryIds: string[],
): Map<string, CategoryMonthValues> {
  const byName = new Map<string, number | string | boolean>();
  for (const cell of cells) {
    byName.set(cell.name.split('!').pop() ?? cell.name, cell.value);
  }
  const num = (key: string) => {
    const value = byName.get(key);
    return typeof value === 'number' ? value : 0;
  };
  const map = new Map<string, CategoryMonthValues>();
  for (const id of categoryIds) {
    map.set(id, {
      budget: num(`budget-${id}`),
      spent: num(`sum-amount-${id}`),
      leftover: num(`leftover-${id}`),
      carryover: !!byName.get(`carryover-${id}`),
    });
  }
  return map;
}
