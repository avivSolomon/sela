import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { MixSummary, MortgageMix } from '@actual-app/core/shared/mortgage';

import { useOffBudgetAccounts } from '#hooks/useOffBudgetAccounts';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { getAccountBalance } from './budgetLink';
import { parseLink } from './BudgetLinkSection';
import { formatShekel } from './format';
import { mortgageProgress } from './mortgageProgress';
import { SummaryCard } from './SummaryCard';

type ProgressSectionProps = {
  mix: MortgageMix;
  summary: MixSummary;
};

/**
 * Where the mortgage stands today: what was already paid (principal,
 * interest, indexation), the balance left, and - when a loan account is
 * linked - how that account's balance compares to the calculation.
 */
export function ProgressSection({ mix, summary }: ProgressSectionProps) {
  const { t } = useTranslation();
  const [linkRaw] = useSyncedPref('mortgage-budget-link');
  const link = parseLink(linkRaw);
  const { data: offBudget = [] } = useOffBudgetAccounts();
  const loanAccount = offBudget.find(a => a.id === link?.loanAccountId);
  const [loanBalance, setLoanBalance] = useState<number | null>(null);

  const loanAccountId = loanAccount?.id;
  useEffect(() => {
    let cancelled = false;
    if (!loanAccountId) {
      setLoanBalance(null);
      return;
    }
    void getAccountBalance(loanAccountId).then(balance => {
      if (!cancelled) setLoanBalance(balance);
    });
    return () => {
      cancelled = true;
    };
  }, [loanAccountId, linkRaw]);

  if (!mix.startMonth) {
    return (
      <Text style={{ color: theme.pageTextSubdued }}>
        {t(
          'To see how much was already paid, enter the month of the first payment above (under "Affordability and payoff").',
        )}
      </Text>
    );
  }

  const progress = mortgageProgress(
    summary,
    mix.startMonth,
    link?.dayOfMonth ?? 10,
  );

  if (progress.paidCount === 0) {
    return (
      <Text style={{ color: theme.pageTextSubdued }}>
        {t(
          'The first payment is still ahead, so nothing was paid yet. Everything below is the plan from the first payment.',
        )}
      </Text>
    );
  }

  const difference =
    loanBalance == null ? null : Math.abs(loanBalance) - progress.balanceToday;

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <SummaryCard
          title={t('Payments made')}
          hint={t('of {{total}}', { total: progress.totalCount })}
          primary
        >
          {String(progress.paidCount)}
        </SummaryCard>
        <SummaryCard title={t('Paid so far')}>
          {formatShekel(progress.paidSoFar)}
        </SummaryCard>
        <SummaryCard
          title={t('Of which principal')}
          hint={t('Reduced the loan')}
        >
          {formatShekel(progress.principalSoFar)}
        </SummaryCard>
        <SummaryCard
          title={t('Of which interest')}
          hint={t('The cost of the loan')}
        >
          {formatShekel(progress.interestSoFar)}
        </SummaryCard>
        {progress.indexationSoFar > 0 && (
          <SummaryCard
            title={t('CPI added to the loan so far')}
            hint={t('Added to the principal of CPI-linked tracks')}
          >
            {formatShekel(progress.indexationSoFar)}
          </SummaryCard>
        )}
        <SummaryCard
          title={t('Balance left today')}
          hint={t('{{count}} payments left', {
            count: progress.remainingCount,
          })}
        >
          {formatShekel(progress.balanceToday)}
        </SummaryCard>
      </View>
      {loanAccount && loanBalance != null && difference != null && (
        <Text
          style={{
            color:
              Math.abs(difference) >
              Math.max(1000, progress.balanceToday * 0.02)
                ? theme.warningText
                : theme.pageTextSubdued,
          }}
        >
          {t(
            'Balance of the "{{account}}" account: {{balance}}; the calculation says {{expected}} (a difference of {{difference}}).',
            {
              account: loanAccount.name,
              balance: formatShekel(Math.abs(loanBalance)),
              expected: formatShekel(progress.balanceToday),
              difference: formatShekel(Math.abs(difference)),
            },
          )}
        </Text>
      )}
    </View>
  );
}
