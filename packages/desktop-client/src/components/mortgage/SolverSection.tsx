import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import {
  effectiveAnnualRate,
  mixMonths,
} from '@actual-app/core/shared/mortgage';
import type { MixSummary, MortgageMix } from '@actual-app/core/shared/mortgage';

import { FinancialText } from '#components/FinancialText';

import { formatPercent, formatShekel } from './format';
import { effectiveAnnualCost, solve } from './mortgageSolver';
import type { SolveFor, SolverInput } from './mortgageSolver';
import { NumberField } from './NumberField';

type SolverSectionProps = {
  mix: MortgageMix;
  summary: MixSummary;
};

const inputKey: Record<SolveFor, keyof SolverInput> = {
  principal: 'principal',
  rate: 'annualRate',
  years: 'years',
  payment: 'payment',
};

/** "Find the unknown": loan amount, rate, term or monthly payment. */
export function SolverSection({ mix, summary }: SolverSectionProps) {
  const { t } = useTranslation();
  const [solveFor, setSolveFor] = useState<SolveFor>('rate');
  const [input, setInput] = useState<SolverInput>({
    principal: 1_000_000,
    annualRate: 4.5,
    years: 25,
    payment: 5500,
  });
  const solved = solve(solveFor, input);
  const mixCost = effectiveAnnualCost(summary);

  const fields: {
    key: SolveFor;
    label: string;
    step: number;
    format: (n: number) => string;
  }[] = [
    {
      key: 'principal',
      label: t('Loan amount (₪)'),
      step: 10000,
      format: formatShekel,
    },
    {
      key: 'rate',
      label: t('Annual rate (%)'),
      step: 0.05,
      format: n => n.toFixed(3) + '%',
    },
    {
      key: 'years',
      label: t('Years'),
      step: 1,
      format: n => t('{{years}} years', { years: n.toFixed(1) }),
    },
    {
      key: 'payment',
      label: t('Monthly payment (₪)'),
      step: 100,
      format: formatShekel,
    },
  ];

  const impossible: Record<SolveFor, string> = {
    rate: t('No rate fits: the payments add up to less than the loan.'),
    years: t(
      'The payment does not even cover the interest, so the loan would never be repaid.',
    ),
    principal: t('Enter a monthly payment and a number of years.'),
    payment: t('Enter a loan amount and a number of years.'),
  };

  const fillFromMix = () => {
    const total = summary.totalPrincipal;
    const weightedRate =
      total > 0
        ? mix.tracks.reduce(
            (s, track) =>
              s +
              effectiveAnnualRate(track, 1, mix) * Math.max(0, track.principal),
            0,
          ) / total
        : 0;
    setInput({
      principal: Math.round(total),
      annualRate: Math.round(weightedRate * 100) / 100,
      years: Math.round((mixMonths(summary) / 12) * 10) / 10,
      payment: Math.round(summary.firstMonthlyPayment),
    });
  };

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: theme.pageTextSubdued }}>
        {t(
          'Choose what you do not know and fill in the rest. Works like RATE, PV, NPER and PMT in Excel.',
        )}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {fields.map(field => {
          const isUnknown = field.key === solveFor;
          return (
            <View
              key={field.key}
              style={{
                flex: '1 1 190px',
                gap: 8,
                padding: 12,
                borderRadius: 6,
                border:
                  (isUnknown ? '2px solid ' : '1px solid ') +
                  (isUnknown
                    ? theme.buttonPrimaryBackground
                    : theme.tableBorder),
                backgroundColor: theme.tableBackground,
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="mortgage-solve-for"
                  checked={isUnknown}
                  onChange={() => setSolveFor(field.key)}
                />
                {field.label}
              </label>
              {isUnknown ? (
                <FinancialText
                  style={{
                    fontSize: 22,
                    fontWeight: 700,
                    color: solved == null ? theme.errorText : theme.pageText,
                  }}
                >
                  {solved == null ? '—' : field.format(solved)}
                </FinancialText>
              ) : (
                <NumberField
                  label={field.label}
                  value={input[inputKey[field.key]]}
                  step={field.step}
                  width={160}
                  onChange={value =>
                    setInput({ ...input, [inputKey[field.key]]: value })
                  }
                />
              )}
              <Text style={{ fontSize: 12, color: theme.pageTextSubdued }}>
                {isUnknown ? t('Unknown: calculated') : t('Known')}
              </Text>
            </View>
          );
        })}
      </View>
      {solved == null && (
        <Text style={{ color: theme.errorText }}>{impossible[solveFor]}</Text>
      )}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
        }}
      >
        <Button onPress={fillFromMix}>
          <Trans>Fill in from the current mix</Trans>
        </Button>
        <Text style={{ color: theme.pageTextSubdued }}>
          {mixCost == null
            ? t('Effective annual cost of the mix (IRR): —')
            : t('Effective annual cost of the mix (IRR): {{rate}}', {
                rate: formatPercent(mixCost),
              })}
        </Text>
      </View>
    </View>
  );
}
