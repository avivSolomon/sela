import React from 'react';
import type { ReactNode } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type StepProps = {
  number: number;
  title: string;
  children: ReactNode;
};

/** A numbered part of the mortgage page, so the order of work is clear. */
export function Step({ number, title, children }: StepProps) {
  return (
    <View
      role="region"
      aria-label={title}
      style={{
        gap: 18,
        padding: '16px 18px',
        borderRadius: 8,
        border: '1px solid ' + theme.tableBorder,
        // a card on the page, so each step reads as one group
        backgroundColor: theme.tableBackground,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View
          aria-hidden
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.buttonPrimaryBackground,
            color: theme.buttonPrimaryText,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          {number}
        </View>
        <Text style={{ fontSize: 19, fontWeight: 700 }}>{title}</Text>
      </View>
      {children}
    </View>
  );
}
