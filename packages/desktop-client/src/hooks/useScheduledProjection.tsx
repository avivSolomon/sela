import React, { createContext, useContext, useEffect, useState } from 'react';
import type { PropsWithChildren } from 'react';

import { listen, send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';

import { getScheduledAmountsByCategory } from '#components/budget/scheduledAmounts';
import {
  parseEnvelopeMonth,
  projectBalances,
} from '#components/budget/scheduledProjection';

import { useCachedSchedules } from './useCachedSchedules';
import { useCategories } from './useCategories';
import { useSyncedPref } from './useSyncedPref';

export type CategoryProjection = {
  /** Not yet posted this month (integer cents, negative = expense). */
  expected: number;
  /** Balance including every expected amount up to this month. */
  projected: number;
  /** The balance the budget shows today (without expected amounts). */
  actual: number;
};

type ProjectionData = Map<string, Map<string, CategoryProjection>>;

const ProjectionContext = createContext<{
  data: ProjectionData;
  groups: Map<string, string[]>;
} | null>(null);

type ScheduledProjectionProviderProps = PropsWithChildren<{
  startMonth: string;
  numMonths: number;
}>;

/**
 * Sela: computes, for the visible current and future months, what the
 * recurring transactions that were not posted yet will do to every category
 * (and group). Rows, group totals and the month summary read from here.
 */
export function ScheduledProjectionProvider({
  startMonth,
  numMonths,
  children,
}: ScheduledProjectionProviderProps) {
  const { schedules } = useCachedSchedules();
  const { data: categoryData } = useCategories();
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const [data, setData] = useState<ProjectionData>(new Map());
  const [version, setVersion] = useState(0);

  // budget values change (budgeting, new transactions) -> recompute
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unlisten = listen('cells-changed', () => {
      clearTimeout(timer);
      timer = setTimeout(() => setVersion(v => v + 1), 300);
    });
    return () => {
      clearTimeout(timer);
      unlisten();
    };
  }, []);

  const groups = new Map<string, string[]>(
    (categoryData?.grouped ?? [])
      .filter(group => !group.is_income)
      .map(group => [group.id, (group.categories ?? []).map(c => c.id)]),
  );
  const categoryIds = [...groups.values()].flat();
  const categoryKey = categoryIds.join(',');

  const current = monthUtils.currentMonth();
  const lastVisible = monthUtils.addMonths(startMonth, numMonths - 1);

  useEffect(() => {
    if (lastVisible < current || categoryIds.length === 0) {
      setData(new Map());
      return;
    }
    let cancelled = false;
    void (async () => {
      const months = monthUtils.rangeInclusive(current, lastVisible);
      const method =
        budgetType === 'tracking'
          ? 'tracking-budget-month'
          : 'envelope-budget-month';
      const values = new Map(
        await Promise.all(
          months.map(
            async month =>
              [
                month,
                parseEnvelopeMonth(await send(method, { month }), categoryIds),
              ] as const,
          ),
        ),
      );
      const expected = new Map(
        months.map(month => [
          month,
          getScheduledAmountsByCategory(schedules, month),
        ]),
      );
      const projections = projectBalances(
        months,
        categoryIds,
        values,
        expected,
        budgetType === 'tracking' ? 'tracking' : 'envelope',
      );
      const result: ProjectionData = new Map();
      for (const [month, byCategory] of projections) {
        const monthResult = new Map<string, CategoryProjection>();
        for (const [id, projection] of byCategory) {
          monthResult.set(id, {
            ...projection,
            actual: values.get(month)?.get(id)?.leftover ?? 0,
          });
        }
        result.set(month, monthResult);
      }
      if (!cancelled) setData(result);
    })();
    return () => {
      cancelled = true;
    };
    // categoryKey stands for categoryIds
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [schedules, categoryKey, current, lastVisible, budgetType, version]);

  return (
    <ProjectionContext.Provider value={{ data, groups }}>
      {children}
    </ProjectionContext.Provider>
  );
}

function hasEffect(p: CategoryProjection | null | undefined) {
  return !!p && (p.expected !== 0 || p.projected !== p.actual);
}

/** Projection of one category, or null when nothing is expected. */
export function useScheduledProjection(
  categoryId: string,
  month: string,
): CategoryProjection | null {
  const context = useContext(ProjectionContext);
  const projection = context?.data.get(month)?.get(categoryId);
  return hasEffect(projection) ? (projection ?? null) : null;
}

/** Sum over a group's categories, or null when nothing is expected. */
export function useScheduledGroupProjection(
  groupId: string,
  month: string,
): CategoryProjection | null {
  const context = useContext(ProjectionContext);
  const ids = context?.groups.get(groupId) ?? [];
  const byCategory = context?.data.get(month);
  if (!byCategory) return null;
  const total = { expected: 0, projected: 0, actual: 0 };
  for (const id of ids) {
    const p = byCategory.get(id);
    if (!p) continue;
    total.expected += p.expected;
    total.projected += p.projected;
    total.actual += p.actual;
  }
  return hasEffect(total) ? total : null;
}

/** Total expected amount of a month (all categories), 0 when none. */
export function useScheduledMonthTotal(month: string): number {
  const context = useContext(ProjectionContext);
  let total = 0;
  for (const p of context?.data.get(month)?.values() ?? []) {
    total += p.expected;
  }
  return total;
}
