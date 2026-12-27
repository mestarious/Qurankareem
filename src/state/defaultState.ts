import type { AppState } from '../types';

export const DEFAULT_STATE: AppState = {
  language: 'en',
  languageSelected: false,
  theme: 'night',
  screen: 'main',
  tab: 'home',
  name: 'user',
  activeAlarm: null,
  activeAzanAlarm: null,
  muslim: {},
};
