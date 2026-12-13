import { getLocale } from '@actual-app/core/shared/locale';
import i18n from 'i18next';

import { useGlobalPref } from './useGlobalPref';

/**
 * The user's language code (BCP 47). Sela: without an explicit choice, dates
 * and month names follow the language the app shows (Hebrew by default),
 * not the browser's, so an English browser does not mix English months into
 * the Hebrew interface.
 */
export function useLanguage() {
  const [language] = useGlobalPref('language');
  return language || i18n.language || navigator.language || 'en-US';
}

export function useLocale() {
  return getLocale(useLanguage());
}
