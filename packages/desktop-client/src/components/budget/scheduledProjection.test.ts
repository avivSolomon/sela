import { parseEnvelopeMonth, projectBalances } from './scheduledProjection';
import type { CategoryMonthValues } from './scheduledProjection';

const months = ['2026-12', '2027-01', '2027-02', '2027-03'];

function values(
  perMonth: Partial<CategoryMonthValues>[],
): Map<string, Map<string, CategoryMonthValues>> {
  return new Map(
    perMonth.map((v, i) => [
      months[i],
      new Map([
        ['cat', { budget: 0, spent: 0, leftover: 0, carryover: false, ...v }],
      ]),
    ]),
  );
}

function expectedEvery(amount: number, from = 1) {
  return new Map(
    months.map((m, i) => [m, new Map([['cat', i >= from ? amount : 0]])]),
  );
}

describe('projectBalances (envelope)', () => {
  it('without a budget, each future month shows its own payment (overspending is not carried)', () => {
    const p = projectBalances(
      months,
      ['cat'],
      values([{}, {}, {}, {}]),
      expectedEvery(-5000),
    );
    expect(p.get('2027-01')!.get('cat')!.projected).toBe(-5000);
    expect(p.get('2027-03')!.get('cat')!.projected).toBe(-5000);
  });

  it('with the payment budgeted every month, the projected balance stays at zero', () => {
    const p = projectBalances(
      months,
      ['cat'],
      values([{}, { budget: 5000 }, { budget: 5000 }, { budget: 5000 }]),
      expectedEvery(-5000),
    );
    for (const m of months.slice(1)) {
      expect(p.get(m)!.get('cat')!.projected).toBe(0);
    }
  });

  it('a positive balance carries into the next month', () => {
    const p = projectBalances(
      months,
      ['cat'],
      values([{ leftover: 20000 }, {}, {}, {}]),
      expectedEvery(-5000),
    );
    expect(p.get('2027-01')!.get('cat')!.projected).toBe(15000);
    expect(p.get('2027-02')!.get('cat')!.projected).toBe(10000);
    expect(p.get('2027-03')!.get('cat')!.projected).toBe(5000);
  });

  it('with carryover on, overspending accumulates', () => {
    const p = projectBalances(
      months,
      ['cat'],
      values([
        { carryover: true },
        { carryover: true },
        { carryover: true },
        { carryover: true },
      ]),
      expectedEvery(-5000),
    );
    expect(p.get('2027-03')!.get('cat')!.projected).toBe(-15000);
  });

  it("the current month adds what is still expected to today's balance", () => {
    const p = projectBalances(
      months,
      ['cat'],
      values([{ leftover: 3000 }]),
      expectedEvery(-5000, 0),
    );
    expect(p.get('2026-12')!.get('cat')).toEqual({
      expected: -5000,
      projected: -2000,
    });
  });
});

describe('parseEnvelopeMonth', () => {
  it('reads the values of a category', () => {
    const map = parseEnvelopeMonth(
      [
        { name: 'budget202701!budget-cat', value: 5000 },
        { name: 'budget202701!sum-amount-cat', value: -1200 },
        { name: 'budget202701!leftover-cat', value: 3800 },
        { name: 'budget202701!carryover-cat', value: true },
      ],
      ['cat'],
    );
    expect(map.get('cat')).toEqual({
      budget: 5000,
      spent: -1200,
      leftover: 3800,
      carryover: true,
    });
  });
});
