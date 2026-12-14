import React from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import {
  createDefaultMix,
  summarizeMix,
  validateMix,
} from '@actual-app/core/shared/mortgage';

import { GuideLink } from '#components/guide/GuideLink';
import { Page } from '#components/Page';

import { AssumptionsPanel } from './AssumptionsPanel';
import { BalanceChart } from './BalanceChart';
import { BankImportButton } from './BankImportButton';
import { BudgetLinkSection } from './BudgetLinkSection';
import { CompareSection } from './CompareSection';
import { DashboardSection } from './DashboardSection';
import { ExportButtons } from './ExportButtons';
import { MixToolbar } from './MixToolbar';
import { ProgressSection } from './ProgressSection';
import { ScheduleSection } from './ScheduleSection';
import { SolverSection } from './SolverSection';
import { Step } from './Step';
import { SummaryCards } from './SummaryCards';
import { TracksTable } from './TracksTable';
import { useMortgageMixes } from './useMortgageMixes';

const sectionTitle = { fontSize: 16, fontWeight: 600 } as const;

/**
 * Sela - Israeli mortgage calculator.
 *
 * The page follows the order a user works in: (1) fill in the mortgage
 * details - assumptions and tracks, typed, imported from a bank file or with
 * the official prime / CPI - then (2) the results derived from them, and the
 * tools that build on the result: (3) compare mixes, (4) find an unknown and
 * (5) connect the payment to the budget. Calculations live in
 * `@actual-app/core/shared/mortgage`.
 */
export function MortgagePage() {
  const { t } = useTranslation();
  const mixes = useMortgageMixes();
  const { mix, setMix } = mixes;

  const summary = summarizeMix(mix);
  const issues = validateMix(mix);
  const mixIssues = issues.filter(issue => issue.trackId === null);
  // the untouched sample mix (to warn before connecting it to the budget)
  const sampleMix = createDefaultMix({
    prime: t('Prime'),
    cpi: t('CPI-linked fixed'),
    fixed: t('Fixed, unlinked'),
  });
  const isSampleMix =
    JSON.stringify(sampleMix.tracks) === JSON.stringify(mix.tracks) &&
    sampleMix.prime === mix.prime;

  return (
    <Page header={t('Mortgage calculator')}>
      <View
        style={{ gap: 24, paddingBottom: 40, maxWidth: 1100, flexShrink: 0 }}
      >
        <GuideLink section="mortgage" />
        <Text style={{ color: theme.pageTextSubdued }}>
          {t(
            'Build your mortgage mix from tracks, see the monthly payment and the total cost, and save the mixes you want to compare.',
          )}
        </Text>

        <MixToolbar
          saved={mixes.saved}
          savedId={mixes.savedId}
          name={mixes.name}
          notice={mixes.notice}
          isDirty={mixes.isDirty}
          onNameChange={mixes.setName}
          onLoad={mixes.load}
          onSave={mixes.save}
          onDelete={mixes.remove}
          onReset={mixes.reset}
        />

        {/* 1. What the user fills in */}
        <Step number={1} title={t('Mortgage details')}>
          <View style={{ gap: 10 }}>
            <Text style={sectionTitle}>
              <Trans>Assumptions</Trans>
            </Text>
            <AssumptionsPanel
              mix={mix}
              onChange={setMix}
              primeInvalid={mixIssues.some(issue => issue.field === 'prime')}
              cpiInvalid={mixIssues.some(issue => issue.field === 'cpi')}
            />
          </View>

          <View style={{ gap: 10 }}>
            <Text style={sectionTitle}>
              <Trans>Tracks</Trans>
            </Text>
            <BankImportButton mix={mix} onChange={setMix} />
            {mixIssues
              .filter(issue => issue.field === 'tracks')
              .map(issue => (
                <Text key={issue.code} style={{ color: theme.errorText }}>
                  <Trans>Add at least one track to see a result.</Trans>
                </Text>
              ))}
            <TracksTable
              mix={mix}
              summary={summary}
              issues={issues}
              onChange={setMix}
            />
          </View>
        </Step>

        {/* 2. What is derived from it */}
        <Step number={2} title={t('Results')}>
          <SummaryCards summary={summary} />

          <View style={{ gap: 10 }}>
            <Text style={sectionTitle}>
              <Trans>Affordability and payoff</Trans>
            </Text>
            <DashboardSection mix={mix} summary={summary} onChange={setMix} />
          </View>
          <View style={{ gap: 10 }}>
            <Text style={sectionTitle}>
              <Trans>Where the mortgage stands today</Trans>
            </Text>
            <ProgressSection mix={mix} summary={summary} />
          </View>

          <View style={{ gap: 10 }}>
            <Text style={sectionTitle}>
              <Trans>Balance and monthly payment over the years</Trans>
            </Text>
            <BalanceChart summary={summary} />
          </View>

          <View style={{ gap: 10 }}>
            <Text style={sectionTitle}>
              <Trans>Amortization schedule</Trans>
            </Text>
            <ExportButtons mix={mix} summary={summary} mixName={mixes.name} />
            <ScheduleSection mix={mix} summary={summary} />
          </View>
        </Step>

        {/* 3-5. Tools that build on the result */}
        <Step number={3} title={t('Compare mixes')}>
          <CompareSection mix={mix} saved={mixes.saved} />
        </Step>

        <Step number={4} title={t('Find the unknown')}>
          <SolverSection mix={mix} summary={summary} />
        </Step>

        <Step number={5} title={t('Connect to the budget')}>
          <BudgetLinkSection
            mix={mix}
            summary={summary}
            mixName={mixes.name}
            hasIssues={issues.length > 0}
            isSampleMix={isSampleMix}
            onLoadMix={setMix}
          />
        </Step>
      </View>
    </Page>
  );
}
