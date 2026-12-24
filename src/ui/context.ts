import { createContext, useContext, useEffect, type RefObject } from 'react';
import type { JobInput } from '../domain/jobs';
import type { LeaveGuard, Router } from '../router';
import type { DemoStore, Snapshot } from '../storage/store';
import type { PressGuard } from './pressGuard';

/** 取引先を登録しに行くあいだ、メモリに残しておく書きかけの見積 */
export interface EstimateDraft {
  returnTo: string;
  input: JobInput;
  isDirty: boolean;
  /** 見積の画面を開いたときの保存データの番号 */
  openedAt: number;
}

export interface AppContextValue {
  store: DemoStore;
  router: Router;
  snapshot: Snapshot;
  path: string;
  draft: RefObject<EstimateDraft | null>;
  pressGuard: PressGuard;
  /** 読み上げだけに知らせる。 */
  announce: (text: string) => void;
  /** 保存できたことを読み上げに知らせる。保存できていなければ、代わりにそのことを知らせる。 */
  announceSaved: (text: string) => void;
  /** 次に開く画面（省くと今の画面）の見出しの下に出す知らせ */
  flash: string | null;
  showFlash: (text: string, path?: string) => void;
  /** 入力の画面が開いているあいだ、見本の日付の作り直しを待たせる。返り値で終わらせる。 */
  holdSample: () => () => void;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext がありません');
  return value;
}

export function useHoldSample(): void {
  const { holdSample } = useApp();
  useEffect(() => holdSample(), [holdSample]);
}

/** 書きかけのまま離れようとしたときに確かめる。 */
export function useLeaveGuard(isDirty: boolean, canLeave: LeaveGuard): void {
  const { router } = useApp();

  useEffect(() => {
    router.setGuard(canLeave);
    return () => router.setGuard(null);
  });

  useEffect(() => {
    if (!isDirty) return;
    const askBrowser = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', askBrowser);
    return () => window.removeEventListener('beforeunload', askBrowser);
  }, [isDirty]);
}
