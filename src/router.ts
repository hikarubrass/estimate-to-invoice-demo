import { isIsoDate } from './domain/date';
import { STATUSES, type JobStatus } from './domain/status';

type FixedPage = 'top' | 'home' | 'customers' | 'customer-new' | 'job-new' | 'data';

export type Route =
  | { page: FixedPage | 'not-found' }
  | { page: 'customer-edit' | 'job' | 'job-edit' | 'delivery' | 'invoice'; id: string }
  | { page: 'jobs'; status: JobStatus | null }
  | { page: 'schedule'; week: string | null };

const FIXED_PAGES = new Map<string, FixedPage>([
  ['/', 'top'],
  ['/home', 'home'],
  ['/customers', 'customers'],
  ['/customers/new', 'customer-new'],
  ['/jobs/new', 'job-new'],
  ['/data', 'data'],
]);

const PAGES_WITH_ID = [
  [/^\/customers\/([a-z0-9]+)$/, 'customer-edit'],
  [/^\/jobs\/([a-z0-9]+)$/, 'job'],
  [/^\/jobs\/([a-z0-9]+)\/edit$/, 'job-edit'],
  [/^\/jobs\/([a-z0-9]+)\/delivery$/, 'delivery'],
  [/^\/jobs\/([a-z0-9]+)\/invoice$/, 'invoice'],
] as const;

/** URL の `#` より後ろを読む。どんな文字列でも例外を出さない。 */
export function parsePath(path: string): Route {
  const [pathname = '', query = ''] = path.split('?', 2);
  const params = new URLSearchParams(query);

  if (pathname === '/jobs') {
    const status = STATUSES.find((name) => name === params.get('status')) ?? null;
    return { page: 'jobs', status };
  }
  if (pathname === '/schedule') {
    const week = params.get('week') ?? '';
    // 前後の週を計算しても、年が4桁に収まる範囲だけ
    const usable = isIsoDate(week) && week >= '1000-01-15' && week <= '9999-12-15';
    return { page: 'schedule', week: usable ? week : null };
  }
  const fixed = FIXED_PAGES.get(pathname);
  if (fixed) return { page: fixed };
  for (const [pattern, page] of PAGES_WITH_ID) {
    const id = pattern.exec(pathname)?.[1];
    if (id) return { page, id };
  }
  return { page: 'not-found' };
}

interface BlockedMove {
  path: string;
  /** 履歴をいくつ動くか。リンクのように新しく開く移動は null。 */
  delta: number | null;
}

export interface RouterSnapshot {
  path: string;
  /** 書きかけの入力があって、確かめを待っている移動 */
  blocked: BlockedMove | null;
}

/** 移動してよければ true を返す。 */
export type LeaveGuard = (to: string) => boolean;

function currentPath(): string {
  return window.location.hash.slice(1) || '/';
}

const SCROLL_SETTLES_IN_MS = 100;

/**
 * `#` を使う画面の切り替え。
 * ブラウザの「戻る」は止められないので、書きかけのときは、いったん元の位置に戻してから確かめる。
 * どちらへ何歩戻せばよいかを知るために、履歴の1つずつに番号を付けておく。
 */
export class Router {
  #snapshot: RouterSnapshot = { path: currentPath(), blocked: null };
  #index: number;
  #guard: LeaveGuard | null = null;
  /** 確かめが済んだ移動。次の `popstate` を、確かめずに受ける。 */
  #isMoveAllowed = false;
  /** 開いている窓を閉じる処理。窓のための履歴が1つ足してある。 */
  #closeDialog: (() => void) | null = null;
  /** 履歴の書きかえの順番待ち。true を返すものは、`popstate` が届くまで次へ進まない。 */
  readonly #historyTasks: (() => boolean)[] = [];
  #isWaitingForPopState = false;
  #scrollTimer: number | undefined;
  readonly #listeners = new Set<() => void>();

  constructor() {
    this.#index = this.#readIndex() ?? 0;
    this.#stamp(this.#index);
    // 窓を開いたまま読み込み直すと、窓のために変えた設定が履歴に残っている。
    window.history.scrollRestoration = 'auto';
    window.addEventListener('popstate', this.#onPopState);
  }

  getSnapshot = (): RouterSnapshot => this.#snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  setGuard(guard: LeaveGuard | null): void {
    this.#guard = guard;
  }

  /** 書きかけの確認をせずに移る。保存したあとの移動などに使う。 */
  navigate(path: string, { replace = false } = {}): void {
    const isDialogOpen = this.#closeDialog !== null;
    this.#removeDialogEntry();
    this.#changeHistory(() => {
      if (replace) {
        window.history.replaceState({ index: this.#index }, '', `#${path}`);
      } else {
        this.#index += 1;
        window.history.pushState({ index: this.#index }, '', `#${path}`);
      }
      if (isDialogOpen) this.#releaseScroll({ toTop: true });
      return false;
    });
    this.#update({ path, blocked: null });
  }

  /** 書きかけの確認をせずに、1つ前へ戻る。 */
  back(): void {
    this.#isMoveAllowed = true;
    window.history.back();
  }

  /**
   * 窓を開くときに呼ぶ。同じ画面の履歴を1つ足し、「戻る」で画面を移らずに窓だけを閉じる。
   * 返り値は、窓が閉じたときに呼ぶ。足した履歴が残っていれば取り除く。
   */
  openDialog(close: () => void): () => void {
    this.#closeDialog = close;
    this.#changeHistory(() => {
      // 足した履歴を取り除くとき、ブラウザが前に見ていた位置へ送らないようにする。
      // 案件を消したあとは、もう一覧に変わっているので、上の知らせが隠れてしまう。
      window.clearTimeout(this.#scrollTimer);
      window.history.scrollRestoration = 'manual';
      this.#index += 1;
      window.history.pushState({ index: this.#index }, '');
      return false;
    });
    return () => {
      if (this.#closeDialog === close) this.#removeDialogEntry();
    };
  }

  /** 止めていた移動を、このまま行う。 */
  proceed(): void {
    const { blocked } = this.#snapshot;
    if (!blocked) return;
    if (blocked.delta === null) {
      this.navigate(blocked.path);
    } else {
      this.#update({ blocked: null });
      this.#isMoveAllowed = true;
      window.history.go(blocked.delta);
    }
  }

  stay(): void {
    this.#update({ blocked: null });
  }

  #onPopState = (): void => {
    // リンクで開いた新しい画面には、戻す位置がない。窓のための設定も引き継がせない。
    if (this.#readIndex() === null) window.history.scrollRestoration = 'auto';
    else this.#releaseScroll();
    if (this.#isWaitingForPopState) {
      this.#isWaitingForPopState = false;
      this.#index = this.#readIndex() ?? this.#index;
      this.#runHistoryTasks();
      return;
    }
    const isAllowed = this.#isMoveAllowed;
    this.#isMoveAllowed = false;

    const path = currentPath();
    const knownIndex = this.#readIndex();
    if (knownIndex === null && path === this.#snapshot.path) {
      // いまと同じ画面へのリンク。履歴は増えず、番号だけが消える。
      this.#stamp(this.#index);
      return;
    }

    const index = knownIndex ?? this.#index + 1;
    const delta = index - this.#index;
    const closeDialog = this.#closeDialog;
    this.#closeDialog = null;
    if (closeDialog && path === this.#snapshot.path) {
      this.#index = index;
      closeDialog();
      return;
    }

    if (!isAllowed && delta !== 0 && this.#guard && !this.#guard(path)) {
      // 確かめの窓が出ているときの「戻る」は、「やめる」と同じ。
      const isAsking = this.#snapshot.blocked !== null;
      this.#update({
        blocked: isAsking ? null : { path, delta: knownIndex === null ? null : delta },
      });
      this.#changeHistory(() => {
        window.history.go(-delta);
        return true;
      });
      return;
    }
    this.#index = index;
    this.#stamp(index);
    this.#update({ path, blocked: null });
  };

  /**
   * 位置を戻す動きを、ブラウザに任せる設定に戻す。
   * ブラウザが位置を戻すのは `popstate` の前のことも後のこともあるので、済んでから行う。
   * `toTop` では、もう戻されていても一番上へ送る。
   */
  #releaseScroll({ toTop = false } = {}): void {
    window.clearTimeout(this.#scrollTimer);
    this.#scrollTimer = window.setTimeout(() => {
      window.history.scrollRestoration = 'auto';
      if (toTop) window.scrollTo(0, 0);
    }, SCROLL_SETTLES_IN_MS);
  }

  #removeDialogEntry(): void {
    if (!this.#closeDialog) return;
    this.#closeDialog = null;
    this.#changeHistory(() => {
      window.history.back();
      return true;
    });
  }

  // 履歴を戻すのは、あとから終わる。続きの書きかえを先にすると、別の履歴を書きかえてしまう。
  #changeHistory(task: () => boolean): void {
    this.#historyTasks.push(task);
    this.#runHistoryTasks();
  }

  #runHistoryTasks(): void {
    while (!this.#isWaitingForPopState && this.#historyTasks.length > 0) {
      this.#isWaitingForPopState = this.#historyTasks.shift()!();
    }
  }

  #readIndex(): number | null {
    const state = window.history.state as { index?: unknown } | null;
    return typeof state?.index === 'number' ? state.index : null;
  }

  #stamp(index: number): void {
    window.history.replaceState({ index }, '');
  }

  #update(changes: Partial<RouterSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...changes };
    for (const listener of this.#listeners) listener();
  }
}
