import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { formatPercent } from './format';
import { fetchOfficialRates } from './officialRates';

type OfficialRatesButtonProps = {
  /** Called with whatever could be fetched; missing values are undefined. */
  onApply: (values: { prime?: number; cpiPerYear?: number }) => void;
};

type Status = { kind: 'ok' | 'partial' | 'error'; lines: string[] };

/** Fetches the prime (Bank of Israel) and the CPI (CBS) in one click. */
export function OfficialRatesButton({ onApply }: OfficialRatesButtonProps) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  const onPress = async () => {
    setLoading(true);
    setStatus(null);
    const rates = await fetchOfficialRates();
    const lines: string[] = [];
    const values: { prime?: number; cpiPerYear?: number } = {};
    let failed = 0;

    if ('prime' in rates.boi) {
      values.prime = rates.boi.prime;
      lines.push(
        t(
          'Prime {{prime}} (Bank of Israel rate {{boiRate}} + 1.5%), as of {{date}}.',
          {
            prime: formatPercent(rates.boi.prime),
            boiRate: formatPercent(rates.boi.boiRate),
            // 2026-12-13 -> 13.12.2026 (reads correctly inside Hebrew text)
            date: rates.boi.date.split('-').reverse().join('.'),
          },
        ),
      );
    } else {
      failed++;
      lines.push(t('The prime rate could not be fetched. Enter it by hand.'));
    }

    if ('yearlyChange' in rates.cpi && rates.cpi.yearlyChange != null) {
      values.cpiPerYear = rates.cpi.yearlyChange;
      lines.push(
        t(
          'CPI: {{change}} over the last 12 months (index of {{month}}/{{year}}).',
          {
            change: formatPercent(rates.cpi.yearlyChange),
            month: rates.cpi.month,
            year: rates.cpi.year,
          },
        ),
      );
    } else {
      failed++;
      lines.push(t('The CPI could not be fetched. Enter it by hand.'));
    }

    onApply(values);
    setStatus({
      kind: failed === 0 ? 'ok' : failed === 2 ? 'error' : 'partial',
      lines,
    });
    setLoading(false);
  };

  return (
    <View style={{ gap: 6, alignItems: 'flex-start' }}>
      <Button variant="primary" isDisabled={loading} onPress={onPress}>
        {loading
          ? t('Fetching official rates…')
          : t('Fetch current prime and CPI')}
      </Button>
      <Text style={{ fontSize: 12, color: theme.pageTextSubdued }}>
        {t('Sources: Bank of Israel and the Central Bureau of Statistics.')}
      </Text>
      {status && (
        <View
          role="status"
          style={{
            gap: 2,
            padding: '6px 10px',
            borderRadius: 4,
            border:
              '1px solid ' +
              (status.kind === 'error' ? theme.errorBorder : theme.tableBorder),
            backgroundColor: theme.tableBackground,
          }}
        >
          {status.lines.map(line => (
            <Text
              key={line}
              style={{
                fontSize: 13,
                color:
                  status.kind === 'error' ? theme.errorText : theme.pageText,
              }}
            >
              {line}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}
