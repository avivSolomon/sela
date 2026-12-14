import React from 'react';
import { Trans } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgHelp } from '@actual-app/components/icons/v2';

import { useNavigate } from '#hooks/useNavigate';

import type { GuideSectionId } from './guideContent';

/** "How does this work?" — opens the guide at the page's subject. */
export function GuideLink({ section }: { section: GuideSectionId }) {
  const navigate = useNavigate();
  return (
    <Button
      variant="bare"
      onPress={() => void navigate(`/guide#${section}`)}
      style={{ alignSelf: 'flex-start', gap: 6, padding: '3px 6px' }}
    >
      <SvgHelp width={13} height={13} />
      <Trans>How does this work?</Trans>
    </Button>
  );
}
