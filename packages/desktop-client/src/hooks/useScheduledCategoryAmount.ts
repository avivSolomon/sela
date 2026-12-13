import { useMemo } from 'react';

import type { CategoryEntity } from '@actual-app/core/types/models';

import { getScheduledAmountsByCategory } from '#components/budget/scheduledAmounts';

import { useCachedSchedules } from './useCachedSchedules';

/**
 * Expected (not yet posted) schedule amount for a category in a month, in
 * integer cents (negative = expense). 0 when nothing is scheduled.
 */
export function useScheduledCategoryAmount(
  categoryId: CategoryEntity['id'],
  month: string,
): number {
  const { schedules } = useCachedSchedules();
  const totals = useMemo(
    () => getScheduledAmountsByCategory(schedules, month),
    [schedules, month],
  );
  return totals.get(categoryId) ?? 0;
}
