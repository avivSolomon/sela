// Sela — connect the mortgage to the budget.
//
// Creates (or updates) a monthly recurring transaction (a schedule; in the
// bank this is usually a standing order / הוראת קבע) for the mortgage payment:
//
//  - only the payments that are still ahead: a mortgage that started in the
//    past starts from the next payment, never back-filled;
//  - in a "mortgage" category, so the budget shows it in every future month;
//  - optionally split: the interest as an expense and the principal as a
//    transfer to the loan (liability) account, so the loan balance goes down
//    by the principal of every payment, like in the bank's statement;
//  - keeping any other rule actions the user added to that schedule.

import { send } from '@actual-app/core/platform/client/connection';
import { q } from '@actual-app/core/shared/query';
import type {
  CategoryEntity,
  CategoryGroupEntity,
  PayeeEntity,
  RuleActionEntity,
  RuleConditionEntity,
  ScheduleEntity,
} from '@actual-app/core/types/models';
import type { RecurConfig } from '@actual-app/core/types/models/schedule';

/** Names to create, in the user's language. */
export type BudgetLinkNames = {
  category: string;
  group: string;
  payee: string;
  schedule: string;
};

export type BudgetLinkInput = {
  accountId: string;
  /** Off-budget loan account; when set, the principal is a transfer to it. */
  loanAccountId?: string | null;
  /** Date (YYYY-MM-DD) of the next payment. */
  startDate: string;
  /** Payments still ahead. */
  months: number;
  /** Next payment and its interest part, ₪, positive. */
  monthlyAmount: number;
  interestAmount: number;
  postsTransaction: boolean;
  scheduleId?: string | null;
  /** Other recurring transactions in the category to mark as finished. */
  completeScheduleIds?: string[];
  names: BudgetLinkNames;
};

export type BudgetLinkResult = {
  scheduleId: string;
  categoryId: string;
  createdCategory: boolean;
};

export type CategorySchedule = { id: string; name: string | null };

async function queryData<T>(query: ReturnType<typeof q>): Promise<T[]> {
  const res = await send('query', query.serialize());
  return (res?.data ?? []) as T[];
}

const toCents = (amount: number) => Math.round(amount * 100);

async function findCategory(name: string): Promise<CategoryEntity | null> {
  const categories = await queryData<CategoryEntity>(
    q('categories').filter({ name, tombstone: false }).select('*'),
  );
  return categories.find(c => !c.is_income && !c.hidden) ?? null;
}

async function ensureCategory(
  names: BudgetLinkNames,
): Promise<{ id: string; created: boolean }> {
  const existing = await findCategory(names.category);
  if (existing) return { id: existing.id, created: false };

  const groups = await queryData<CategoryGroupEntity>(
    q('category_groups').filter({ is_income: false }).select('*'),
  );
  let groupId = groups.find(g => g.name === names.group)?.id;
  if (!groupId) {
    groupId = await send('category-group-create', { name: names.group });
  }
  const id = await send('category-create', {
    name: names.category,
    groupId,
  });
  return { id, created: true };
}

async function ensurePayee(names: BudgetLinkNames): Promise<string> {
  const payees = await queryData<PayeeEntity>(
    q('payees').filter({ name: names.payee }).select('*'),
  );
  if (payees[0]) return payees[0].id;
  return await send('payee-create', { name: names.payee });
}

async function transferPayeeFor(accountId: string): Promise<string | null> {
  const payees = await queryData<PayeeEntity>(
    q('payees').filter({ transfer_acct: accountId }).select('*'),
  );
  return payees[0]?.id ?? null;
}

function categoryOf(actions: RuleActionEntity[] | undefined) {
  const action = (actions ?? []).find(
    a =>
      a.op === 'set' &&
      a.field === 'category' &&
      !(a.options && 'splitIndex' in a.options && a.options.splitIndex),
  );
  return action && 'value' in action ? action.value : null;
}

/**
 * Active recurring transactions that already put money in the mortgage
 * category (other than ours) - they would count the mortgage twice.
 */
export async function findOtherCategorySchedules(
  categoryName: string,
  ownScheduleId?: string | null,
): Promise<CategorySchedule[]> {
  const category = await findCategory(categoryName);
  if (!category) return [];
  const schedules = await queryData<ScheduleEntity>(
    q('schedules').filter({ tombstone: false, completed: false }).select('*'),
  );
  return schedules
    .filter(
      s => s.id !== ownScheduleId && categoryOf(s._actions) === category.id,
    )
    .map(s => ({ id: s.id, name: s.name ?? null }));
}

/** Our actions on top of the ones the user may have added. */
export function buildLinkActions(
  existing: RuleActionEntity[],
  {
    categoryId,
    interestCents,
    transferPayeeId,
  }: {
    categoryId: string;
    interestCents: number;
    transferPayeeId: string | null;
  },
): RuleActionEntity[] {
  // Drop what this link manages (category, splits); keep everything else.
  const kept = existing.filter(a => {
    const options = 'options' in a ? a.options : undefined;
    const isSplit = !!(
      options &&
      'splitIndex' in options &&
      options.splitIndex
    );
    if (a.op === 'set-split-amount' || isSplit) return false;
    if (a.op === 'set' && a.field === 'category') return false;
    return true;
  });
  const ours: RuleActionEntity[] = [
    { op: 'set', field: 'category', value: categoryId },
  ];
  if (transferPayeeId) {
    ours.push(
      // 1. interest: an expense in the mortgage category
      {
        op: 'set-split-amount',
        value: -interestCents,
        options: { splitIndex: 1, method: 'fixed-amount' },
      },
      {
        op: 'set',
        field: 'category',
        value: categoryId,
        options: { splitIndex: 1 },
      },
      // 2. principal (the rest): a transfer that lowers the loan balance
      {
        op: 'set-split-amount',
        value: 0,
        options: { splitIndex: 2, method: 'remainder' },
      },
      {
        op: 'set',
        field: 'payee',
        value: transferPayeeId,
        options: { splitIndex: 2 },
      },
      {
        op: 'set',
        field: 'category',
        value: categoryId,
        options: { splitIndex: 2 },
      },
    );
  }
  return [...kept, ...ours];
}

export async function linkMortgageToBudget(
  input: BudgetLinkInput,
): Promise<BudgetLinkResult> {
  const category = await ensureCategory(input.names);
  const payeeId = await ensurePayee(input.names);
  const transferPayeeId = input.loanAccountId
    ? await transferPayeeFor(input.loanAccountId)
    : null;

  const recur: RecurConfig = {
    frequency: 'monthly',
    interval: 1,
    start: input.startDate,
    endMode: 'after_n_occurrences',
    endOccurrences: Math.max(1, Math.round(input.months)),
    patterns: [],
    skipWeekend: false,
    weekendSolveMode: 'after',
  };

  const conditions: RuleConditionEntity[] = [
    { op: 'is', field: 'account', value: input.accountId },
    { op: 'is', field: 'payee', value: payeeId },
    // CPI-linked and prime tracks change a little every month
    { op: 'isapprox', field: 'amount', value: -toCents(input.monthlyAmount) },
    { op: 'isapprox', field: 'date', value: recur },
  ];

  const existing = input.scheduleId
    ? (
        await queryData<ScheduleEntity>(
          q('schedules')
            .filter({ id: input.scheduleId, tombstone: false })
            .select('*'),
        )
      )[0]
    : undefined;

  let scheduleId: string;
  if (existing) {
    scheduleId = existing.id;
    await send('schedule/update', {
      schedule: {
        id: scheduleId,
        posts_transaction: input.postsTransaction,
        name: input.names.schedule,
        completed: false,
      },
      conditions,
      resetNextDate: true,
    });
  } else {
    // a schedule name must be unique; reuse an old one with our name
    const [byName] = await queryData<ScheduleEntity>(
      q('schedules')
        .filter({ name: input.names.schedule, tombstone: false })
        .select('*'),
    );
    if (byName) {
      scheduleId = byName.id;
      await send('schedule/update', {
        schedule: {
          id: scheduleId,
          posts_transaction: input.postsTransaction,
          completed: false,
        },
        conditions,
        resetNextDate: true,
      });
    } else {
      scheduleId = await send('schedule/create', {
        schedule: {
          posts_transaction: input.postsTransaction,
          name: input.names.schedule,
        },
        conditions,
      });
    }
  }

  const [schedule] = await queryData<ScheduleEntity>(
    q('schedules').filter({ id: scheduleId }).select('rule'),
  );
  if (schedule?.rule) {
    const rule = await send('rule-get', { id: schedule.rule });
    if (rule) {
      await send('rule-update', {
        ...rule,
        actions: buildLinkActions(rule.actions, {
          categoryId: category.id,
          interestCents: toCents(input.interestAmount),
          transferPayeeId,
        }),
      });
    }
  }

  for (const id of input.completeScheduleIds ?? []) {
    await send('schedule/update', { schedule: { id, completed: true } });
  }

  return {
    scheduleId,
    categoryId: category.id,
    createdCategory: category.created,
  };
}

export type LinkedScheduleState =
  | { kind: 'active'; nextDate: string | null }
  | { kind: 'finished' }
  | { kind: 'missing' };

/** Is the linked recurring transaction still there? */
export async function getLinkedScheduleState(
  scheduleId: string,
): Promise<LinkedScheduleState> {
  const [schedule] = await queryData<ScheduleEntity>(
    q('schedules').filter({ id: scheduleId, tombstone: false }).select('*'),
  );
  if (!schedule) return { kind: 'missing' };
  if (schedule.completed) return { kind: 'finished' };
  return { kind: 'active', nextDate: schedule.next_date ?? null };
}

export async function getAccountBalance(accountId: string): Promise<number> {
  const res = await send(
    'query',
    q('transactions')
      .filter({ account: accountId })
      .calculate({ $sum: '$amount' })
      .serialize(),
  );
  return (typeof res?.data === 'number' ? res.data : 0) / 100;
}

export async function unlinkMortgageFromBudget(scheduleId: string) {
  await send('schedule/delete', { id: scheduleId });
}
