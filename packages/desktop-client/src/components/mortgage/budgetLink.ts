// Sela — connect the mortgage to the budget.
//
// Creates (or updates) a monthly schedule — a standing order — for the
// mortgage payment, assigned to a mortgage category. Once it exists the
// budget shows the expected payment in every future month, and when
// `postsTransaction` is on Actual records the payment in the account on its
// due date automatically.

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
  startDate: string; // YYYY-MM-DD, first payment
  months: number; // number of payments
  monthlyAmount: number; // ₪, positive
  postsTransaction: boolean;
  scheduleId?: string | null;
  names: BudgetLinkNames;
};

export type BudgetLinkResult = {
  scheduleId: string;
  categoryId: string;
  createdCategory: boolean;
};

async function queryData<T>(query: ReturnType<typeof q>): Promise<T[]> {
  const res = await send('query', query.serialize());
  return (res?.data ?? []) as T[];
}

async function ensureCategory(
  names: BudgetLinkNames,
): Promise<{ id: string; created: boolean }> {
  const categories = await queryData<CategoryEntity>(
    q('categories').filter({ name: names.category }).select('*'),
  );
  const existing = categories.find(c => !c.is_income && !c.hidden);
  if (existing) return { id: existing.id, created: false };

  const groups = await queryData<CategoryGroupEntity>(
    q('category_groups').filter({ is_income: false }).select('*'),
  );
  let groupId = groups.find(g => g.name === names.group)?.id;
  if (!groupId) {
    groupId = await send('category-group-create', {
      name: names.group,
    });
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

async function findSchedule(
  scheduleId: string | null | undefined,
  name: string,
): Promise<ScheduleEntity | null> {
  const byId = scheduleId
    ? await queryData<ScheduleEntity>(
        q('schedules').filter({ id: scheduleId, tombstone: false }).select('*'),
      )
    : [];
  if (byId[0]) return byId[0];
  const byName = await queryData<ScheduleEntity>(
    q('schedules').filter({ name, tombstone: false }).select('*'),
  );
  return byName[0] ?? null;
}

export async function linkMortgageToBudget(
  input: BudgetLinkInput,
): Promise<BudgetLinkResult> {
  const category = await ensureCategory(input.names);
  const payeeId = await ensurePayee(input.names);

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
  const amount = -Math.round(input.monthlyAmount * 100);

  const conditions: RuleConditionEntity[] = [
    { op: 'is', field: 'account', value: input.accountId },
    { op: 'is', field: 'payee', value: payeeId },
    // CPI-linked tracks change slightly every month
    { op: 'isapprox', field: 'amount', value: amount },
    { op: 'isapprox', field: 'date', value: recur },
  ];

  const existing = await findSchedule(input.scheduleId, input.names.schedule);
  let scheduleId: string;
  if (existing) {
    scheduleId = existing.id;
    await send('schedule/update', {
      schedule: {
        id: scheduleId,
        posts_transaction: input.postsTransaction,
        name: input.names.schedule,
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

  // assign the category through the schedule's rule
  const [schedule] = await queryData<ScheduleEntity>(
    q('schedules').filter({ id: scheduleId }).select('rule'),
  );
  if (schedule?.rule) {
    const rule = await send('rule-get', { id: schedule.rule });
    if (rule) {
      const actions: RuleActionEntity[] = [
        ...rule.actions.filter(a => a.op === 'link-schedule'),
        { op: 'set', field: 'category', value: category.id },
      ];
      await send('rule-update', { ...rule, actions });
    }
  }

  return {
    scheduleId,
    categoryId: category.id,
    createdCategory: category.created,
  };
}

export async function unlinkMortgageFromBudget(scheduleId: string) {
  await send('schedule/delete', { id: scheduleId });
}
