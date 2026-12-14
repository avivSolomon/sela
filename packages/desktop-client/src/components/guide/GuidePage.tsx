import React, { useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { Page } from '#components/Page';

import { getGuideSections } from './guideContent';
import type { GuideSection } from './guideContent';

function scrollToSection(id: string) {
  document
    .getElementById(`guide-${id}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Sela: what a person needs to know to run the budget, one card a subject. */
export function GuidePage() {
  const { t } = useTranslation();
  const { hash } = useLocation();
  const sections = getGuideSections();

  // "/guide#budget" opens on that subject
  useEffect(() => {
    if (hash) scrollToSection(hash.slice(1));
  }, [hash]);

  return (
    <Page header={t('Guide')}>
      <View
        style={{ gap: 16, paddingBottom: 40, maxWidth: 860, flexShrink: 0 }}
      >
        <Text style={{ color: theme.pageTextLight, fontSize: 15 }}>
          {t(
            'What you need to know to run the budget in Sela, in short. On a computer, "Help" opens the subject of the page you are on; on a phone, the guide is in the menu.',
          )}
        </Text>

        <View
          role="navigation"
          aria-label={t('Subjects')}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
        >
          {sections.map(section => (
            <Button
              key={section.id}
              variant="bare"
              onPress={() => scrollToSection(section.id)}
              style={{
                padding: '4px 10px',
                borderRadius: 14,
                border: '1px solid ' + theme.tableBorder,
                backgroundColor: theme.tableBackground,
              }}
            >
              {section.title}
            </Button>
          ))}
        </View>

        {sections.map(section => (
          <GuideCard key={section.id} section={section} />
        ))}
      </View>
    </Page>
  );
}

function GuideCard({ section }: { section: GuideSection }) {
  return (
    <View
      id={`guide-${section.id}`}
      role="region"
      aria-label={section.title}
      style={{
        gap: 10,
        flexShrink: 0,
        padding: '16px 20px',
        borderRadius: 8,
        border: '1px solid ' + theme.tableBorder,
        backgroundColor: theme.tableBackground,
        // the top bar must not hide the title after scrolling to it
        scrollMarginTop: 16,
      }}
    >
      <Text style={{ fontSize: 17, fontWeight: 700 }}>{section.title}</Text>
      {section.lead && (
        <Text style={{ fontSize: 15, lineHeight: 1.6 }}>{section.lead}</Text>
      )}
      {section.points.length > 0 && (
        <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.7 }}>
          {section.points.map(point => (
            <li key={point} style={{ marginBottom: 4 }}>
              <GuidePoint text={point} />
            </li>
          ))}
        </ul>
      )}
      {section.terms && (
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <tbody>
            {section.terms.map(([term, meaning]) => (
              <tr
                key={term}
                style={{ borderBottom: '1px solid ' + theme.tableBorder }}
              >
                <th
                  scope="row"
                  style={{
                    textAlign: 'start',
                    padding: '8px 0',
                    paddingInlineEnd: 16,
                    whiteSpace: 'nowrap',
                    verticalAlign: 'top',
                    fontWeight: 600,
                  }}
                >
                  {term}
                </th>
                <td style={{ padding: '8px 0', lineHeight: 1.6 }}>{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {section.tip && (
        <View
          style={{
            padding: '8px 12px',
            borderRadius: 6,
            backgroundColor: theme.tableRowHeaderBackground,
            color: theme.tableRowHeaderText,
          }}
        >
          <Text>
            <strong>
              <Trans>Tip:</Trans>
            </strong>{' '}
            {section.tip}
          </Text>
        </View>
      )}
    </View>
  );
}

/** "Budgeted: what you set aside…" — the term before the colon in bold. */
function GuidePoint({ text }: { text: string }) {
  const colon = text.indexOf(': ');
  if (colon > 0 && colon <= 40) {
    return (
      <>
        <strong>{text.slice(0, colon + 1)}</strong>
        {text.slice(colon + 1)}
      </>
    );
  }
  return text;
}
