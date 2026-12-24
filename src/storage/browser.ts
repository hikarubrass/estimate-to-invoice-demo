import { STORAGE_KEY, type StorageArea } from './store';

/** `localStorage` は、触れただけで例外になる設定のブラウザがある。使うたびに取り出す。 */
export const browserStorage: StorageArea = {
  read: () => window.localStorage.getItem(STORAGE_KEY),
  write: (text) => window.localStorage.setItem(STORAGE_KEY, text),
};
