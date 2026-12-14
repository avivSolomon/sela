import React, { Fragment, useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { send } from '@actual-app/core/platform/client/connection';
import * as monthUtils from '@actual-app/core/shared/months';
import { q } from '@actual-app/core/shared/query';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { FinancialText } from '#components/FinancialText';
import { GuideLink } from '#components/guide/GuideLink';
import { Page } from '#components/Page';
import { useCategories } from '#hooks/useCategories';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { buildMonthReview, reviewTotals } from './monthlyReview';
import type { MonthReview, ReviewCategory } from './monthlyReview';

async function sumUntil(lastDay: string, offbudget: boolean | null) {
  const filter: Record<string, unknown> = { date: { $lte: lastDay } };
  if (offbudget !== null) filter['account.offbudget'] = offbudget;
  const res = await send(
    'query',
    q('transactions').filter(filter).calculate({ $sum: '$amount' }).serialize(),
  );
  return typeof res?.data === 'number' ? res.data : 0;
}

/**
 * Sela - what happened in the past months: money in and out, where the
 * budget was overspent, and how the accounts got to where they are today.
 */
export function MonthlyReviewPage() {
  const { t } = useTranslation();
  const format = useFormat();
  const locale = useLocale();
  const navigate = useNavigate();
  const [, setBudgetStartMonth] = useLocalPref('budget.startMonth');
  const [budgetType = 'envelope'] = useSyncedPref('budgetType');
  const { data: categoryData } = useCategories();
  const [count, setCount] = useState('6');
  const [months, setMonths] = useState<MonthReview[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const categories: ReviewCategory[] = (categoryData?.grouped ?? []).flatMap(
    group =>
      (group.categories ?? []).map(c => ({
        id: c.id,
        name: c.name,
        groupName: group.name,
        isIncome: !!group.is_income,
      })),
  );
  const categoryKey = categories.map(c => c.id + c.name).join(',');
  const current = monthUtils.currentMonth();

  useEffect(() => {
    if (categories.length === 0) return;
    let cancelled = false;
    void (async () => {
      const first = monthUtils.subMonths(current, Number(count) - 1);
      const range = monthUtils.rangeInclusive(first, current);
      const method =
        budgetType === 'tracking'
          ? 'tracking-budget-month'
          : 'envelope-budget-month';
      const result = await Promise.all(
        range.map(async month => {
          const lastDay = monthUtils.lastDayOfMonth(month);
          const [cells, balance, netWorth] = await Promise.all([
            send(method, { month }),
            sumUntil(lastDay, false),
            sumUntil(lastDay, null),
          ]);
          return buildMonthReview(month, cells, categories, {
            balance,
            netWorth,
          });
        }),
      );
      if (!cancelled) setMonths(result.reverse());
    })();
    return () => {
      cancelled = true;
    };
    // categoryKey stands for categories
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [count, current, budgetType, categoryKey]);

  const money = (cents: number) => format(cents, 'financial');
  const monthName = (month: string) =>
    monthUtils.format(month, 'MMMM yyyy', locale);
  const totals = months ? reviewTotals(months) : null;
  const chartData = [...(months ?? [])].reverse().map(m => ({
    month: monthUtils.format(m.month, 'MMM', locale),
    income: m.income / 100,
    spent: m.spent / 100,
    balance: m.balance / 100,
  }));

  const openInBudget = (month: string) => {
    setBudgetStartMonth(month);
    void navigate('/budget');
  };

  const card = (title: string, value: string, hint?: string) => (
    <View
      style={{
        flex: '1 1 160px',
        padding: '12px 16px',
        borderRadius: 6,
        border: '1px solid ' + theme.tableBorder,
        backgroundColor: theme.tableBackground,
      }}
    >
      <Text style={{ color: theme.pageTextSubdued, fontSize: 13 }}>
        {title}
      </Text>
      <FinancialText style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>
        {value}
      </FinancialText>
      {hint && (
        <Text style={{ color: theme.pageTextSubdued, fontSize: 12 }}>
          {hint}
        </Text>
      )}
    </View>
  );

  const th = {
    textAlign: 'start',
    padding: '8px 6px',
    fontSize: 13,
    fontWeight: 600,
    color: theme.tableHeaderText,
    borderBottom: '1px solid ' + theme.tableBorder,
    whiteSpace: 'nowrap',
  } as const;
  const td = {
    padding: '8px 6px',
    fontSize: 13,
    borderBottom: '1px solid ' + theme.tableBorder,
    whiteSpace: 'nowrap',
  } as const;

  return (
    <Page header={t('Monthly review')}>
      <View
        style={{ gap: 20, paddingBottom: 40, maxWidth: 1100, flexShrink: 0 }}
      >
        <GuideLink section="review" />
        <Text style={{ color: theme.pageTextSubdued }}>
          {t(
            'What happened in every month: how much came in, how much went out, where the budget was overspent, and how the accounts got to where they are today.',
          )}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text>
            <Trans>Show the last</Trans>
          </Text>
          <Select
            value={count}
            onChange={setCount}
            options={[
              ['3', t('3 months')],
              ['6', t('6 months')],
              ['12', t('12 months')],
            ]}
          />
        </View>

        {!months || !totals ? (
          <Text style={{ color: theme.pageTextSubdued }}>
            <Trans>Loading…</Trans>
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {card(t('Income'), money(totals.income))}
              {card(
                t('Expenses'),
                money(totals.spent),
                t('{{amount}} a month on average', {
                  amount: money(totals.averageSpent),
                }),
              )}
              {card(
                totals.net >= 0 ? t('Saved') : t('Spent more than earned'),
                money(Math.abs(totals.net)),
              )}
              {card(
                t('Change in the budget accounts'),
                (totals.balanceChange >= 0 ? '+' : '-') +
                  money(Math.abs(totals.balanceChange)),
              )}
              {card(
                t('Months with overspending'),
                String(totals.monthsWithOverspending),
                t('of {{count}} months', { count: months.length }),
              )}
            </View>

            <View dir="ltr" style={{ height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis
                    width={70}
                    tickFormatter={value =>
                      Number(value).toLocaleString(locale.code)
                    }
                  />
                  <Tooltip
                    formatter={(value, name) => [
                      money(Math.round(Number(value) * 100)),
                      String(name),
                    ]}
                  />
                  <Legend />
                  <Bar
                    dataKey="income"
                    name={t('Income')}
                    fill={theme.reportsBlue}
                  />
                  <Bar
                    dataKey="spent"
                    name={t('Expenses')}
                    fill={theme.reportsRed}
                  />
                  <Line
                    dataKey="balance"
                    name={t('Budget accounts at month end')}
                    stroke={theme.reportsGreen}
                    strokeWidth={2}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </View>

            <View
              style={{
                overflowX: 'auto',
                border: '1px solid ' + theme.tableBorder,
                borderRadius: 6,
                backgroundColor: theme.tableBackground,
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={th}>
                      <Trans>Month</Trans>
                    </th>
                    <th style={th}>
                      <Trans>Income</Trans>
                    </th>
                    <th style={th}>
                      <Trans>Expenses</Trans>
                    </th>
                    <th style={th}>
                      <Trans>Difference</Trans>
                    </th>
                    <th style={th}>
                      <Trans>Budgeted</Trans>
                    </th>
                    <th style={th}>
                      <Trans>Overspending</Trans>
                    </th>
                    <th style={th}>
                      <Trans>Budget accounts at month end</Trans>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m, index) => {
                    const previous = months[index + 1];
                    const isOpen = open === m.month;
                    return (
                      <Fragment key={m.month}>
                        <tr
                          style={{ cursor: 'pointer' }}
                          onClick={() => setOpen(isOpen ? null : m.month)}
                        >
                          <td style={{ ...td, fontWeight: 600 }}>
                            {isOpen ? '▾ ' : '▸ '}
                            {monthName(m.month)}
                            {m.month === current && ' ' + t('(so far)')}
                          </td>
                          <td style={td}>{money(m.income)}</td>
                          <td style={td}>{money(m.spent)}</td>
                          <td
                            style={{
                              ...td,
                              color:
                                m.net < 0
                                  ? theme.errorText
                                  : theme.noticeTextDark,
                            }}
                          >
                            {money(m.net)}
                          </td>
                          <td style={td}>{money(m.budgeted)}</td>
                          <td
                            style={{
                              ...td,
                              color: m.overspent.length
                                ? theme.errorText
                                : theme.pageTextSubdued,
                            }}
                          >
                            {m.overspent.length
                              ? t('{{amount}} in {{count}} categories', {
                                  amount: money(m.overspentTotal),
                                  count: m.overspent.length,
                                })
                              : t('None')}
                          </td>
                          <td style={td}>
                            {money(m.balance)}
                            {previous && (
                              <Text
                                style={{
                                  fontSize: 12,
                                  marginInlineStart: 6,
                                  color:
                                    m.balance >= previous.balance
                                      ? theme.noticeTextDark
                                      : theme.errorText,
                                }}
                              >
                                {(m.balance >= previous.balance ? '▲' : '▼') +
                                  money(Math.abs(m.balance - previous.balance))}
                              </Text>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td
                              colSpan={7}
                              style={{ ...td, whiteSpace: 'normal' }}
                            >
                              <View style={{ gap: 6, padding: '4px 8px' }}>
                                <Text>
                                  {m.net >= 0
                                    ? t(
                                        'This month {{amount}} more came in than went out.',
                                        { amount: money(m.net) },
                                      )
                                    : t(
                                        'This month {{amount}} more went out than came in.',
                                        { amount: money(-m.net) },
                                      )}
                                </Text>
                                {m.overspent.length > 0 && (
                                  <Text style={{ color: theme.errorText }}>
                                    {t('Overspent: {{list}}', {
                                      list: m.overspent
                                        .map(
                                          c => `${c.name} (${money(c.amount)})`,
                                        )
                                        .join(', '),
                                    })}
                                  </Text>
                                )}
                                {m.topExpenses.length > 0 && (
                                  <Text>
                                    {t('Biggest expenses: {{list}}', {
                                      list: m.topExpenses
                                        .map(
                                          c => `${c.name} (${money(c.amount)})`,
                                        )
                                        .join(', '),
                                    })}
                                  </Text>
                                )}
                                <View style={{ alignItems: 'flex-start' }}>
                                  <Button onPress={() => openInBudget(m.month)}>
                                    <Trans>Open this month in the budget</Trans>
                                  </Button>
                                </View>
                              </View>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </View>
          </>
        )}
      </View>
    </Page>
  );
}
