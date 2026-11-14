import type { AppState } from '../types';

export const DEFAULT_STATE: AppState = {
  language: 'en',
  languageSelected: false,
  theme: 'dark',
  screen: 'main',
  tab: 'home',
  name: 'user',
  activeAlarm: null,
  activeAzanAlarm: null,
  muslim: {},
};
