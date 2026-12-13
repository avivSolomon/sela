import type { RuleActionEntity } from '@actual-app/core/types/models';

import { buildLinkActions } from './budgetLink';

const link: RuleActionEntity = { op: 'link-schedule', value: 's1' };
const userNote: RuleActionEntity = {
  op: 'set',
  field: 'notes',
  value: 'paid by the bank',
};

describe('buildLinkActions', () => {
  it('sets the category and keeps the actions the user added', () => {
    const actions = buildLinkActions(
      [link, userNote, { op: 'set', field: 'category', value: 'old' }],
      { categoryId: 'cat', interestCents: 0, transferPayeeId: null },
    );
    expect(actions).toEqual([
      link,
      userNote,
      { op: 'set', field: 'category', value: 'cat' },
    ]);
  });

  it('splits into interest (expense) and principal (transfer to the loan account)', () => {
    const actions = buildLinkActions([link], {
      categoryId: 'cat',
      interestCents: 250000,
      transferPayeeId: 'loan-payee',
    });
    expect(actions).toContainEqual({
      op: 'set-split-amount',
      value: -250000,
      options: { splitIndex: 1, method: 'fixed-amount' },
    });
    expect(actions).toContainEqual({
      op: 'set-split-amount',
      value: 0,
      options: { splitIndex: 2, method: 'remainder' },
    });
    expect(actions).toContainEqual({
      op: 'set',
      field: 'payee',
      value: 'loan-payee',
      options: { splitIndex: 2 },
    });
  });

  it('replaces an old split instead of adding a second one', () => {
    const first = buildLinkActions([link], {
      categoryId: 'cat',
      interestCents: 100,
      transferPayeeId: 'loan-payee',
    });
    const second = buildLinkActions(first, {
      categoryId: 'cat',
      interestCents: 90,
      transferPayeeId: 'loan-payee',
    });
    expect(second.filter(a => a.op === 'set-split-amount')).toHaveLength(2);
    expect(second).toContainEqual({
      op: 'set-split-amount',
      value: -90,
      options: { splitIndex: 1, method: 'fixed-amount' },
    });
  });
});
