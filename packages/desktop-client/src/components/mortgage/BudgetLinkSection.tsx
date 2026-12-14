import React, { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { sanitizeMix, summarizeMix } from '@actual-app/core/shared/mortgage';
import type { MixSummary, MortgageMix } from '@actual-app/core/shared/mortgage';

import { useCategories } from '#hooks/useCategories';
import { useLocalPref } from '#hooks/useLocalPref';
import { useNavigate } from '#hooks/useNavigate';
import { useOffBudgetAccounts } from '#hooks/useOffBudgetAccounts';
import { useOnBudgetAccounts } from '#hooks/useOnBudgetAccounts';
import { useSyncedPref } from '#hooks/useSyncedPref';

import {
  findOtherCategorySchedules,
  getLinkedScheduleState,
  linkMortgageToBudget,
  unlinkMortgageFromBudget,
} from './budgetLink';
import type { CategorySchedule, LinkedScheduleState } from './budgetLink';
import { formatShekel } from './format';
import { LabeledField } from './LabeledField';
import { mortgageProgress } from './mortgageProgress';
import { NumberField } from './NumberField';

type BudgetLinkSectionProps = {
  mix: MortgageMix;
  summary: MixSummary;
  mixName: string;
  hasIssues: boolean;
  isSampleMix: boolean;
  onLoadMix: (mix: MortgageMix) => void;
};

export type SavedLink = {
  scheduleId: string;
  accountId: string;
  loanAccountId?: string | null;
  dayOfMonth: number;
  postsTransaction: boolean;
  linkedAt: string;
  /** What was linked, so other browsers and later visits can compare. */
  amount?: number;
  interest?: number;
  months?: number;
  nextDate?: string;
  mixName?: string;
  mix?: string;
};

export function parseLink(raw: string | undefined): SavedLink | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SavedLink>;
    return typeof value.scheduleId === 'string' ? (value as SavedLink) : null;
  } catch {
    return null;
  }
}

/**
 * The connected mortgage's amounts for the payment that is due now, or null
 * when the recurring transaction is still up to date (same next payment).
 */
export function planLinkRefresh(
  link: SavedLink,
  linkedMix: MortgageMix,
  today?: string,
) {
  if (!link.nextDate) return null;
  const current = mortgageProgress(
    summarizeMix(linkedMix),
    linkedMix.startMonth,
    link.dayOfMonth,
    today,
  );
  if (!current.nextDate || current.nextDate === link.nextDate) return null;
  return current;
}

/** 2027-01-10 -> 10.01.2027 (reads correctly inside Hebrew text) */
const israeliDate = (date: string) => date.split('-').reverse().join('.');

function parseMix(raw: string | undefined): MortgageMix | null {
  if (!raw) return null;
  try {
    return sanitizeMix(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * Turns the mortgage payment into a monthly recurring transaction (usually a
 * standing order in the bank) in a "mortgage" category, so the budget shows
 * it in every future month - and, with a loan account, lowers the loan
 * balance by the principal of every payment.
 */
export function BudgetLinkSection({
  mix,
  summary,
  mixName,
  hasIssues,
  isSampleMix,
  onLoadMix,
}: BudgetLinkSectionProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [, setBudgetStartMonth] = useLocalPref('budget.startMonth');
  const { data: { grouped: categoryGroups } = { grouped: [] } } =
    useCategories();
  const { data: accounts = [] } = useOnBudgetAccounts();
  const { data: offBudget = [] } = useOffBudgetAccounts();
  const openAccounts = accounts.filter(account => !account.closed);
  const loanAccounts = offBudget.filter(account => !account.closed);
  const [linkRaw, setLinkRaw] = useSyncedPref('mortgage-budget-link');
  const link = parseLink(linkRaw);

  const names = {
    category: t('Mortgage'),
    group: t('Housing'),
    payee: t('Mortgage payment'),
    schedule: t('Mortgage - monthly payment'),
  };

  // the group the "Mortgage" category is in (an existing category keeps its
  // own group, so it is not always "Housing")
  const mortgageGroup =
    categoryGroups.find(group =>
      group.categories?.some(
        c => c.name === names.category && !c.is_income && !c.hidden,
      ),
    )?.name ?? names.group;

  const [accountId, setAccountId] = useState(link?.accountId ?? '');
  const guessedLoan =
    loanAccounts.find(a => /משכנתא|mortgage/i.test(a.name))?.id ?? '';
  const [loanAccountId, setLoanAccountId] = useState<string | null>(
    link ? (link.loanAccountId ?? '') : null,
  );
  const [dayOfMonth, setDayOfMonth] = useState(link?.dayOfMonth ?? 10);
  const [postsTransaction, setPostsTransaction] = useState(
    link?.postsTransaction ?? true,
  );
  const [others, setOthers] = useState<CategorySchedule[]>([]);
  const [completeOthers, setCompleteOthers] = useState(true);
  const [scheduleState, setScheduleState] =
    useState<LinkedScheduleState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  // Is the linked recurring transaction still there? Are there others?
  const scheduleId = link?.scheduleId;
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [state, otherSchedules] = await Promise.all([
        scheduleId ? getLinkedScheduleState(scheduleId) : null,
        findOtherCategorySchedules(names.category, scheduleId),
      ]);
      if (!cancelled) {
        setScheduleState(state);
        setOthers(otherSchedules);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scheduleId, names.category, linkRaw]);

  const linkedAccountClosed =
    !!link && !openAccounts.some(a => a.id === link.accountId);
  const selectedAccount = openAccounts.some(a => a.id === accountId)
    ? accountId
    : (openAccounts[0]?.id ?? '');
  const selectedLoan = (loanAccountId ?? guessedLoan) || '';
  const day = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  const progress = mortgageProgress(summary, mix.startMonth, day);
  const linkedMix = parseMix(link?.mix);
  const mixChanged =
    !!linkedMix &&
    JSON.stringify(linkedMix) !==
      JSON.stringify(
        sanitizeMix({
          ...mix,
          startMonth: mix.startMonth || linkedMix.startMonth,
        }) ?? mix,
      );
  const isLinked = !!link && scheduleState?.kind === 'active';

  // Once a month passes, bring the recurring transaction to the current
  // month's amounts (the interest part shrinks every month). Computed from the
  // mix that is connected, never from a draft on this page.
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const refreshed = useRef(false);
  useEffect(() => {
    if (
      refreshed.current ||
      !link ||
      !linkedMix ||
      !link.nextDate ||
      scheduleState?.kind !== 'active'
    ) {
      return;
    }
    const current = planLinkRefresh(link, linkedMix);
    if (!current?.nextDate) return;
    refreshed.current = true;
    void (async () => {
      try {
        await linkMortgageToBudget({
          accountId: link.accountId,
          loanAccountId: link.loanAccountId ?? null,
          startDate: current.nextDate!,
          months: current.remainingCount,
          monthlyAmount: current.nextPayment,
          interestAmount: current.nextInterest,
          postsTransaction: link.postsTransaction,
          scheduleId: link.scheduleId,
          names,
        });
        setLinkRaw(
          JSON.stringify({
            ...link,
            amount: current.nextPayment,
            interest: current.nextInterest,
            months: current.remainingCount,
            nextDate: current.nextDate!,
          } satisfies SavedLink),
        );
        setRefreshNote(
          t(
            'Updated automatically for this month: {{amount}}, of which interest {{interest}} and principal {{principal}}.',
            {
              amount: formatShekel(current.nextPayment),
              interest: formatShekel(current.nextInterest),
              principal: formatShekel(current.nextPrincipal),
            },
          ),
        );
      } catch (err) {
        console.error('Updating the mortgage payment failed', err);
      }
    })();
    // runs once per visit, when the connected schedule is known to be active
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleState?.kind, link?.nextDate]);

  const onLink = async () => {
    if (!progress.nextDate) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await linkMortgageToBudget({
        accountId: selectedAccount,
        loanAccountId: selectedLoan || null,
        startDate: progress.nextDate,
        months: progress.remainingCount,
        monthlyAmount: progress.nextPayment,
        interestAmount: progress.nextInterest,
        postsTransaction,
        scheduleId: link?.scheduleId,
        completeScheduleIds: completeOthers ? others.map(o => o.id) : [],
        names,
      });
      setLinkRaw(
        JSON.stringify({
          scheduleId: result.scheduleId,
          accountId: selectedAccount,
          loanAccountId: selectedLoan || null,
          dayOfMonth: day,
          postsTransaction,
          linkedAt: new Date().toISOString(),
          amount: progress.nextPayment,
          interest: progress.nextInterest,
          months: progress.remainingCount,
          nextDate: progress.nextDate,
          mixName,
          // keep the first month fixed, so later months count as paid
          mix: JSON.stringify({
            ...mix,
            startMonth: mix.startMonth || progress.firstDate.slice(0, 7),
          }),
        } satisfies SavedLink),
      );
      setMessage({
        ok: true,
        text: t(
          'Done: {{amount}} a month from {{date}}, {{months}} payments left, in the "Mortgage" category. The budget now shows it in every future month.',
          {
            amount: formatShekel(progress.nextPayment),
            date: israeliDate(progress.nextDate),
            months: progress.remainingCount,
          },
        ),
      });
    } catch (err) {
      console.error('Connecting the mortgage to the budget failed', err);
      setMessage({
        ok: false,
        text: t(
          'Connecting to the budget failed. Check that the account is open and try again.',
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  const onUnlink = async () => {
    if (!link) return;
    setBusy(true);
    try {
      if (scheduleState?.kind !== 'missing') {
        await unlinkMortgageFromBudget(link.scheduleId);
      }
      setLinkRaw('');
      setScheduleState(null);
      setMessage({
        ok: true,
        text: t('The mortgage payment was removed from the budget.'),
      });
    } catch (err) {
      console.error('Removing the mortgage payment failed', err);
      setMessage({ ok: false, text: t('Removing failed. Try again.') });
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

  const warning = (text: string) => (
    <Text key={text} style={{ color: theme.warningText }}>
      {text}
    </Text>
  );

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: theme.pageTextSubdued }}>
        {t(
          'Creates a monthly recurring transaction for the mortgage payment (in the bank this is usually a standing order), so it shows up in the budget in every future month.',
        )}
      </Text>

      {/* status of an existing link */}
      {link && (
        <View
          style={{
            gap: 6,
            padding: 10,
            borderRadius: 6,
            border: '1px solid ' + theme.tableBorder,
            backgroundColor: theme.tableBackground,
          }}
        >
          {scheduleState?.kind === 'active' && (
            <Text>
              {t(
                'Connected: {{amount}} a month, next payment {{date}}, mix "{{name}}".',
                {
                  amount: formatShekel(link.amount ?? 0),
                  date: scheduleState.nextDate
                    ? israeliDate(scheduleState.nextDate)
                    : '—',
                  name: link.mixName || t('Current mix (not saved)'),
                },
              )}{' '}
              {scheduleState.nextDate &&
                t(
                  'In the budget it shows from {{month}}, in the "{{group}}" group, "{{category}}" category.',
                  {
                    month: `${scheduleState.nextDate.slice(5, 7)}.${scheduleState.nextDate.slice(0, 4)}`,
                    group: mortgageGroup,
                    category: names.category,
                  },
                )}
            </Text>
          )}
          {scheduleState?.kind === 'missing' &&
            warning(
              t(
                'The recurring transaction of the mortgage was deleted from the budget. Connect again to restore it.',
              ),
            )}
          {scheduleState?.kind === 'finished' &&
            warning(
              t(
                'The recurring transaction of the mortgage is marked as finished. Connect again to resume it.',
              ),
            )}
          {linkedAccountClosed &&
            warning(
              t(
                'The account the payment was taken from is closed. Choose another account and update.',
              ),
            )}
          {mixChanged && (
            <View style={{ gap: 6, alignItems: 'flex-start' }}>
              {warning(
                t(
                  'The mix on this page is different from the one connected to the budget. Update the budget, or load the connected mix.',
                ),
              )}
              {linkedMix && (
                <Button onPress={() => onLoadMix(linkedMix)}>
                  <Trans>Load the connected mix</Trans>
                </Button>
              )}
            </View>
          )}
        </View>
      )}

      {/* where the money comes from and goes */}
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
        <LabeledField label={t('Loan account (optional)')}>
          <Select
            value={selectedLoan}
            onChange={setLoanAccountId}
            options={[
              ['', t('None - record the whole payment as an expense')] as const,
              ...loanAccounts.map(a => [a.id, a.name] as const),
            ]}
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

      {/* what will happen */}
      {progress.nextDate ? (
        <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
          {selectedLoan
            ? t(
                'Each month: {{amount}} from {{date}}, {{months}} payments. The interest ({{interest}} this month) is an expense in the "Mortgage" category, and the principal ({{principal}}) is a transfer that lowers the loan account balance.',
                {
                  amount: formatShekel(progress.nextPayment),
                  date: israeliDate(progress.nextDate),
                  months: progress.remainingCount,
                  interest: formatShekel(progress.nextInterest),
                  principal: formatShekel(progress.nextPrincipal),
                },
              )
            : t(
                'Each month: {{amount}} from {{date}}, {{months}} payments, as an expense in the "Mortgage" category (in a "Housing" group if needed).',
                {
                  amount: formatShekel(progress.nextPayment),
                  date: israeliDate(progress.nextDate),
                  months: progress.remainingCount,
                },
              )}
          {progress.paidCount > 0 &&
            ' ' +
              t(
                '{{count}} payments were already made since {{date}}; they are not added again.',
                {
                  count: progress.paidCount,
                  date: israeliDate(progress.firstDate),
                },
              )}
        </Text>
      ) : (
        warning(t('According to the mix, this mortgage is already repaid.'))
      )}

      {others.length > 0 && (
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
          <input
            type="checkbox"
            checked={completeOthers}
            onChange={event => setCompleteOthers(event.target.checked)}
          />
          <Text style={{ color: theme.warningText }}>
            {t(
              'The "Mortgage" category already has recurring transactions ({{names}}). Mark them as finished, so the mortgage is not counted twice.',
              { names: others.map(o => o.name || '—').join(', ') },
            )}
          </Text>
        </label>
      )}

      {hasIssues &&
        warning(t('Fix the errors in the mortgage details before connecting.'))}
      {!hasIssues &&
        isSampleMix &&
        !link &&
        warning(
          t(
            'These are the sample values. Enter your own mortgage details (or import them from the bank) before connecting.',
          ),
        )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button
          variant="primary"
          isDisabled={busy || hasIssues || !progress.nextDate}
          onPress={onLink}
        >
          {link
            ? t('Update the mortgage payment in the budget')
            : t('Connect the mortgage to the budget')}
        </Button>
        {link && (
          <>
            <Button isDisabled={busy} onPress={onUnlink}>
              <Trans>Disconnect from the budget</Trans>
            </Button>
            <Button
              onPress={() => {
                // open the budget at the month of the next payment
                const next =
                  scheduleState?.kind === 'active'
                    ? scheduleState.nextDate
                    : null;
                if (next) setBudgetStartMonth(next.slice(0, 7));
                void navigate('/budget');
              }}
            >
              <Trans>Show the payment in the budget</Trans>
            </Button>
            {selectedLoan && (
              <Button onPress={() => navigate(`/accounts/${selectedLoan}`)}>
                <Trans>Open the loan account</Trans>
              </Button>
            )}
          </>
        )}
      </View>
      {refreshNote && (
        <Text role="status" style={{ color: theme.noticeTextDark }}>
          {refreshNote}
        </Text>
      )}
      {isLinked && !message && !mixChanged && !refreshNote && (
        <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
          {t(
            'The amounts are brought up to date every month when you open this page. If the prime or the CPI changed, update the mix and press "Update".',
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
