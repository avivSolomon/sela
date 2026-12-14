import React from 'react';
import { useTranslation } from 'react-i18next';

import { Cell, TableHeader } from '#components/table';

type AccountsHeaderProps = {
  unlinked: boolean;
};

export function AccountsHeader({ unlinked }: AccountsHeaderProps) {
  const { t } = useTranslation();

  return (
    <TableHeader>
      <Cell
        value={t('Account')}
        width={!unlinked ? 250 : 'flex'}
        style={{ paddingInlineStart: '10px' }}
      />
      {!unlinked && (
        <>
          <Cell
            value={t('Bank')}
            width="flex"
            style={{ paddingInlineStart: '10px' }}
          />
          <Cell
            value={t('Last sync')}
            width={160}
            style={{ paddingInlineStart: '10px' }}
          />
          <Cell value="" width={100} style={{ paddingInlineStart: '10px' }} />
        </>
      )}
    </TableHeader>
  );
}
