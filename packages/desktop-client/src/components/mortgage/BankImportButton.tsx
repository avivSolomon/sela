import React, { useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { Select } from '@actual-app/components/select';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { MortgageMix } from '@actual-app/core/shared/mortgage';

import { parseBankFile } from './bankFileParser';
import type { ParseProblem, ParseResult } from './bankFileParser';
import { formatPercent, formatShekel } from './format';

type BankImportButtonProps = {
  mix: MortgageMix;
  onChange: (mix: MortgageMix) => void;
};

const cell = {
  textAlign: 'start',
  padding: '6px',
  fontSize: 13,
  borderBottom: '1px solid var(--color-tableBorder)',
} as const;

/**
 * Reads the tracks out of a bank mortgage statement (Excel, CSV or PDF) and
 * fills the mix after the user confirms what was found.
 */
export function BankImportButton({ mix, onChange }: BankImportButtonProps) {
  const { t } = useTranslation();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<
    (ParseResult & { fileName: string }) | null
  >(null);

  const problemText: Record<ParseProblem, string> = {
    noTracks: t(
      'No mortgage tracks were found in this file. Use the mortgage balance report from your bank.',
    ),
    oldXls: t(
      'Old Excel files (.xls) are not supported. Save the file as .xlsx or CSV and try again.',
    ),
    unsupported: t('This file type is not supported. Use Excel, CSV or PDF.'),
  };

  const linkageText = {
    prime: t('Prime'),
    cpi: t('CPI-linked'),
    fixed: t('Fixed, unlinked'),
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const result = await parseBankFile(file, mix.prime);
      if (result.tracks.length === 0) {
        setError(problemText[result.problem ?? 'noTracks']);
      } else {
        setPreview({ ...result, fileName: file.name });
      }
    } catch (err) {
      // the technical reason goes to the console; the user gets a clear message
      console.error('Bank file import failed', err);
      setError(
        t(
          'The file could not be read. Check that it is the mortgage report from your bank and that it is not password-protected.',
        ),
      );
    } finally {
      setBusy(false);
      // allow choosing the same file again
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  // a principle approval offers several baskets: show the one picked
  const chooseBasket = (value: string) => {
    if (!preview?.baskets) return;
    const index = Number(value);
    setPreview({
      ...preview,
      basketIndex: index,
      tracks: preview.baskets[index].tracks,
    });
  };

  const apply = () => {
    if (!preview) return;
    onChange({
      ...mix,
      prime: preview.prime ?? mix.prime,
      tracks: preview.tracks.map((track, index) => ({
        id: index + 1,
        name: track.name,
        principal: track.principal,
        annualRate: track.annualRate,
        years: track.years,
        linkage: track.linkage,
        rateChanges: [],
      })),
    });
    setPreview(null);
  };

  return (
    <View style={{ gap: 8, alignItems: 'flex-start' }}>
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt,.pdf"
        aria-label={t('Import tracks from a bank file')}
        style={{ display: 'none' }}
        onChange={event => void onFile(event.target.files?.[0])}
      />
      <Button isDisabled={busy} onPress={() => fileInput.current?.click()}>
        {busy
          ? t('Reading the file…')
          : t('Import tracks from a bank file (Excel / PDF)')}
      </Button>
      {error && (
        <Text style={{ fontSize: 13, color: theme.errorText }}>{error}</Text>
      )}
      {preview && (
        <View
          style={{
            gap: 10,
            padding: 12,
            width: '100%',
            borderRadius: 6,
            border: '2px dashed ' + theme.tableBorderHover,
            backgroundColor: theme.tableBackground,
          }}
        >
          <Text style={{ fontWeight: 600 }}>
            {t(
              'Found {{count}} tracks in "{{fileName}}". Check them before they replace the current tracks:',
              { count: preview.tracks.length, fileName: preview.fileName },
            )}
          </Text>
          {preview.baskets && preview.baskets.length > 1 && (
            <View style={{ gap: 4, alignItems: 'flex-start' }}>
              <Text style={{ fontSize: 13 }}>
                {t(
                  'This is a principle approval with {{count}} baskets. The basket the bank proposes is shown; choose another to compare:',
                  { count: preview.baskets.length },
                )}
              </Text>
              <Select
                aria-label={t('Basket')}
                value={String(preview.basketIndex ?? 0)}
                onChange={chooseBasket}
                options={preview.baskets.map(
                  (basket, index) =>
                    [
                      String(index),
                      t('{{name}} ({{count}} tracks)', {
                        name: basket.name,
                        count: basket.tracks.length,
                      }),
                    ] as const,
                )}
              />
            </View>
          )}
          <View style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={cell}>
                    <Trans>Track</Trans>
                  </th>
                  <th style={cell}>
                    <Trans>Type</Trans>
                  </th>
                  <th style={cell}>{t('Loan amount (₪)')}</th>
                  <th style={cell}>{t('Rate / margin (%)')}</th>
                  <th style={cell}>
                    <Trans>Years</Trans>
                  </th>
                  <th style={cell}>
                    <Trans>Payment in the report</Trans>
                  </th>
                </tr>
              </thead>
              <tbody>
                {preview.tracks.map((track, index) => (
                  <tr key={index}>
                    <td style={cell}>{track.name}</td>
                    <td style={cell}>{linkageText[track.linkage]}</td>
                    <td style={cell}>{formatShekel(track.principal)}</td>
                    <td style={cell} dir="ltr">
                      {formatPercent(track.annualRate)}
                    </td>
                    <td style={cell}>{track.years}</td>
                    <td style={cell}>
                      {track.payment ? formatShekel(track.payment) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </View>
          {preview.prime != null && (
            <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
              {t(
                'The file lists a prime rate of {{prime}}; it will be used too.',
                {
                  prime: formatPercent(preview.prime),
                },
              )}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button variant="primary" onPress={apply}>
              <Trans>Replace the tracks with the file</Trans>
            </Button>
            <Button onPress={() => setPreview(null)}>
              <Trans>Cancel</Trans>
            </Button>
          </View>
        </View>
      )}
    </View>
  );
}
