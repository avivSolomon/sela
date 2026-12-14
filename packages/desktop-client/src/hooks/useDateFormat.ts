import { useTranslation } from 'react-i18next';

import type { SyncedPrefs } from '@actual-app/core/types/prefs';

import { useSyncedPref } from './useSyncedPref';

export function useDateFormat(): SyncedPrefs['dateFormat'] {
  const [dateFormat] = useSyncedPref('dateFormat');
  const { i18n } = useTranslation();
  // Sela: until a format is chosen in the settings, Hebrew shows dates the
  // Israeli way (day first); other languages keep the app's default
  if (dateFormat) return dateFormat;
  return i18n.language?.startsWith('he') ? 'dd/MM/yyyy' : undefined;
}
