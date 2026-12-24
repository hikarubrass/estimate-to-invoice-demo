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

/**
 * `#` を使う画面の切り替え。
 * ブラウザの「戻る」は止められないので、書きかけのときは、いったん元の位置に戻してから確かめる。
 * どちらへ何歩戻せばよいかを知るために、履歴の1つずつに番号を付けておく。
 */
export class Router {
  #snapshot: RouterSnapshot = { path: currentPath(), blocked: null };
  #index: number;
  #guard: LeaveGuard | null = null;
  /** 自分で起こした履歴の移動。次の `popstate` を、確かめずに受ける。 */
  #expected: 'restore' | 'move' | null = null;
  readonly #listeners = new Set<() => void>();

  constructor() {
    this.#index = this.#readIndex() ?? 0;
    this.#stamp(this.#index);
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
    if (replace) {
      window.history.replaceState({ index: this.#index }, '', `#${path}`);
    } else {
      this.#index += 1;
      window.history.pushState({ index: this.#index }, '', `#${path}`);
    }
    this.#update({ path, blocked: null });
  }

  /** 書きかけの確認をせずに、1つ前へ戻る。 */
  back(): void {
    this.#expected = 'move';
    window.history.back();
  }

  /** 止めていた移動を、このまま行う。 */
  proceed(): void {
    const { blocked } = this.#snapshot;
    if (!blocked) return;
    if (blocked.delta === null) {
      this.navigate(blocked.path);
    } else {
      this.#update({ blocked: null });
      this.#expected = 'move';
      window.history.go(blocked.delta);
    }
  }

  stay(): void {
    this.#update({ blocked: null });
  }

  #onPopState = (): void => {
    const expected = this.#expected;
    this.#expected = null;
    if (expected === 'restore') return;

    const path = currentPath();
    const knownIndex = this.#readIndex();
    if (knownIndex === null && path === this.#snapshot.path) {
      // いまと同じ画面へのリンク。履歴は増えず、番号だけが消える。
      this.#stamp(this.#index);
      return;
    }

    const index = knownIndex ?? this.#index + 1;
    const delta = index - this.#index;
    if (expected !== 'move' && delta !== 0 && this.#guard && !this.#guard(path)) {
      this.#update({ blocked: { path, delta: knownIndex === null ? null : delta } });
      this.#expected = 'restore';
      window.history.go(-delta);
      return;
    }
    this.#index = index;
    this.#stamp(index);
    this.#update({ path, blocked: null });
  };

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
