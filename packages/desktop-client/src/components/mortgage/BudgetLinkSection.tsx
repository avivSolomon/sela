import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import * as monthUtils from '@actual-app/core/shared/months';
import { mixMonths } from '@actual-app/core/shared/mortgage';
import type { MixSummary, MortgageMix } from '@actual-app/core/shared/mortgage';

import { useNavigate } from '#hooks/useNavigate';
import { useOnBudgetAccounts } from '#hooks/useOnBudgetAccounts';
import { useSyncedPref } from '#hooks/useSyncedPref';

import { linkMortgageToBudget, unlinkMortgageFromBudget } from './budgetLink';
import { formatShekel } from './format';
import { LabeledField } from './LabeledField';
import { NumberField } from './NumberField';

type BudgetLinkSectionProps = {
  mix: MortgageMix;
  summary: MixSummary;
};

type SavedLink = {
  scheduleId: string;
  accountId: string;
  dayOfMonth: number;
  postsTransaction: boolean;
  linkedAt: string;
};

function parseLink(raw: string | undefined): SavedLink | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SavedLink>;
    return typeof value.scheduleId === 'string' ? (value as SavedLink) : null;
  } catch {
    return null;
  }
}

/**
 * Turns the mortgage payment into a monthly standing order (schedule) in a
 * "mortgage" category, so the budget shows it in every future month.
 */
export function BudgetLinkSection({ mix, summary }: BudgetLinkSectionProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: accounts = [] } = useOnBudgetAccounts();
  const openAccounts = accounts.filter(account => !account.closed);
  const [linkRaw, setLinkRaw] = useSyncedPref('mortgage-budget-link');
  const link = parseLink(linkRaw);

  const [accountId, setAccountId] = useState(link?.accountId ?? '');
  const [dayOfMonth, setDayOfMonth] = useState(link?.dayOfMonth ?? 10);
  const [postsTransaction, setPostsTransaction] = useState(
    link?.postsTransaction ?? true,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const selectedAccount = openAccounts.some(a => a.id === accountId)
    ? accountId
    : (openAccounts[0]?.id ?? '');
  const day = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  const firstMonth =
    mix.startMonth && /^\d{4}-\d{2}$/.test(mix.startMonth)
      ? mix.startMonth
      : monthUtils.addMonths(monthUtils.currentMonth(), 1);
  const startDate = `${firstMonth}-${String(day).padStart(2, '0')}`;
  // 2027-01-10 -> 10.01.2027 (reads correctly inside Hebrew text)
  const displayDate = startDate.split('-').reverse().join('.');
  const months = mixMonths(summary);
  const amount = summary.firstMonthlyPayment;

  const onLink = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await linkMortgageToBudget({
        accountId: selectedAccount,
        startDate,
        months,
        monthlyAmount: amount,
        postsTransaction,
        scheduleId: link?.scheduleId,
        names: {
          category: t('Mortgage'),
          group: t('Housing'),
          payee: t('Mortgage payment'),
          schedule: t('Mortgage - monthly payment'),
        },
      });
      setLinkRaw(
        JSON.stringify({
          scheduleId: result.scheduleId,
          accountId: selectedAccount,
          dayOfMonth: day,
          postsTransaction,
          linkedAt: new Date().toISOString(),
        } satisfies SavedLink),
      );
      setMessage({
        ok: true,
        text: t(
          'Done: a standing order of {{amount}} a month for {{months}} months, from {{date}}, in the "Mortgage" category. The budget now shows it in every future month.',
          { amount: formatShekel(amount), months, date: displayDate },
        ),
      });
    } catch (err) {
      setMessage({
        ok: false,
        text: t('Connecting to the budget failed: {{message}}', {
          message: err instanceof Error ? err.message : String(err),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const onUnlink = async () => {
    if (!link) return;
    setBusy(true);
    try {
      await unlinkMortgageFromBudget(link.scheduleId);
      setLinkRaw('');
      setMessage({
        ok: true,
        text: t('The mortgage standing order was removed from the budget.'),
      });
    } catch (err) {
      setMessage({
        ok: false,
        text: t('Removing failed: {{message}}', {
          message: err instanceof Error ? err.message : String(err),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  if (openAccounts.length === 0) {
    return (
      <Text style={{ color: theme.pageTextSubdued }}>
        {t(
          'There is no account in the budget yet. Add an account (in the sidebar) and come back here.',
        )}
      </Text>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: theme.pageTextSubdued }}>
        {t(
          'Creates a monthly standing order for the mortgage payment, so it shows up in the budget in every future month.',
        )}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 20,
          alignItems: 'flex-end',
        }}
      >
        <LabeledField label={t('Paid from account')}>
          <Select
            value={selectedAccount}
            onChange={setAccountId}
            options={openAccounts.map(a => [a.id, a.name] as const)}
          />
        </LabeledField>
        <LabeledField label={t('Day of the month')}>
          <NumberField
            label={t('Day of the month')}
            value={dayOfMonth}
            min={1}
            width={80}
            onChange={setDayOfMonth}
          />
        </LabeledField>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            paddingBottom: 6,
          }}
        >
          <input
            type="checkbox"
            checked={postsTransaction}
            onChange={event => setPostsTransaction(event.target.checked)}
          />
          <Trans>
            Record the payment in the account automatically on its date
          </Trans>
        </label>
      </View>
      <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
        {t(
          'A "Mortgage" category (in a "Housing" group if needed), a "Mortgage payment" payee and a standing order of {{amount}} a month from {{date}}, {{months}} payments.',
          { amount: formatShekel(amount), date: displayDate, months },
        )}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button
          variant="primary"
          isDisabled={busy || months === 0}
          onPress={onLink}
        >
          {link
            ? t('Update the standing order in the budget')
            : t('Connect the mortgage to the budget')}
        </Button>
        {link && (
          <>
            <Button isDisabled={busy} onPress={onUnlink}>
              <Trans>Disconnect from the budget</Trans>
            </Button>
            <Button onPress={() => navigate('/budget')}>
              <Trans>Go to the budget</Trans>
            </Button>
          </>
        )}
      </View>
      {link && !message && (
        <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
          {t(
            'Connected to the budget. If you changed the mortgage, press "Update the standing order in the budget".',
          )}
        </Text>
      )}
      {message && (
        <Text
          role="status"
          style={{ color: message.ok ? theme.noticeTextDark : theme.errorText }}
        >
          {message.text}
        </Text>
      )}
    </View>
  );
}
