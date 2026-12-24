import { todayOf } from '../domain/date';
import { createSampleData } from '../domain/sample';
import type { AppData, FieldError, IsoDate, Result } from '../domain/types';
import { parseStoredData } from './validate';

export const STORAGE_KEY = 'estimate-to-invoice-demo';

/** 保存先。どちらも、ブラウザが許さないときは例外を投げる。 */
export interface StorageArea {
  read(): string | null;
  write(text: string): void;
}

export interface Snapshot {
  data: AppData;
  today: IsoDate;
  /** 最後に読めた、または保存できたときの `revision`。入力の画面は、開いたときの値を覚えておく。 */
  baseRevision: number;
  /** 保存データが壊れていて、見本で始めた */
  loadFailed: boolean;
  /** この画面の変更が、まだ保存できていない */
  unsaved: boolean;
  /** 別のタブで内容が変わっていたため、保存を止めた */
  conflict: boolean;
  /** データを丸ごと入れ替えた回数。入力中の画面を開き直すきっかけに使う。 */
  replacements: number;
}

export type SaveResult = 'saved' | 'unsaved' | 'conflict';

/** 操作できなかった理由。`conflict` は、別のタブとの行き違い。 */
export type Problem = { kind: 'refused'; errors: FieldError[] } | { kind: 'conflict' };

export type ApplyResult<T> = { kind: 'done'; value: T } | Problem;

type Stored =
  | { kind: 'data'; data: AppData }
  | { kind: 'empty' }
  | { kind: 'broken' }
  | { kind: 'unavailable' };

export class DemoStore {
  readonly #area: StorageArea;
  readonly #now: () => Date;
  readonly #listeners = new Set<() => void>();
  #snapshot: Snapshot;

  constructor(area: StorageArea, now: () => Date = () => new Date()) {
    this.#area = area;
    this.#now = now;

    const today = todayOf(now());
    const stored = this.#read();
    const data = stored.kind === 'data' ? stored.data : createSampleData(today);
    this.#snapshot = {
      data,
      today,
      baseRevision: data.revision,
      loadFailed: stored.kind === 'broken',
      unsaved: stored.kind === 'unavailable',
      conflict: false,
      replacements: 0,
    };
    if (stored.kind === 'empty') this.save(data);
    this.refreshToday();
  }

  getSnapshot = (): Snapshot => this.#snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /**
   * 1回の操作の結果を保存する。別のタブの内容を上書きしそうなときは、何も変えずに止める。
   * 入力の画面からは、画面を開いたときの `baseRevision` を `openedAt` に渡す。
   */
  save(data: AppData, openedAt = this.#snapshot.baseRevision): SaveResult {
    const { baseRevision } = this.#snapshot;
    const stored = this.#read();
    const changedElsewhere = stored.kind === 'data' && stored.data.revision !== baseRevision;
    if (openedAt !== baseRevision || changedElsewhere) {
      this.#update({ conflict: true });
      return 'conflict';
    }
    return this.#write(data, baseRevision + 1, stored.kind !== 'unavailable');
  }

  /** 入力の画面を開いたあとに、別のタブで内容が変わっていないか。変わっていれば知らせる。 */
  checkLatest(openedAt: number): boolean {
    if (openedAt === this.#snapshot.baseRevision) return true;
    this.#update({ conflict: true });
    return false;
  }

  /**
   * いまのデータに操作を行って保存する。
   * 行き違いは操作の前に見る。先に操作をすると、変わったあとの内容で断る理由が出てしまう。
   */
  apply<T extends AppData | { data: AppData }>(
    operation: (data: AppData, today: IsoDate) => Result<T>,
    openedAt = this.#snapshot.baseRevision,
  ): ApplyResult<T> {
    if (!this.checkLatest(openedAt)) return { kind: 'conflict' };
    const { data, today } = this.#snapshot;
    const result = operation(data, today);
    if (!result.ok) return { kind: 'refused', errors: result.errors };
    const { value } = result;
    return this.save('data' in value ? value.data : value) === 'conflict'
      ? { kind: 'conflict' }
      : { kind: 'done', value };
  }

  /** 最初の状態に戻す。番号を進めておくと、別のタブの古い入力は保存の前に止まる。 */
  reset(): SaveResult {
    const stored = this.#read();
    const { baseRevision, replacements, today } = this.#snapshot;
    const latest = stored.kind === 'data' ? stored.data.revision : baseRevision;
    return this.#write(createSampleData(today), latest + 1, stored.kind !== 'unavailable', {
      replacements: replacements + 1,
    });
  }

  /** このタブの保存できていない変更を捨てて、保存されている内容を読み直す。 */
  loadLatest(): void {
    const stored = this.#read();
    const reopened = { conflict: false, replacements: this.#snapshot.replacements + 1 };
    if (stored.kind === 'data') {
      this.#adopt(stored.data, { ...reopened, unsaved: false });
    } else {
      // 読み直すものがない。止めたままにせず、いまの内容で続ける。
      this.#update(reopened);
    }
  }

  /** 別のタブが保存したとき。保存できていない変更があれば読み直さず、次の保存で知らせる。 */
  receiveExternalChange(): void {
    if (this.#snapshot.unsaved) return;
    const stored = this.#read();
    if (stored.kind === 'data') this.#adopt(stored.data);
  }

  /** 「今日」を取り直す。見る人がまだ何も変えていなければ、見本の日付も合わせる。 */
  refreshToday({ keepSample = false } = {}): void {
    const today = todayOf(this.#now());
    if (today !== this.#snapshot.today) this.#update({ today });
    if (keepSample || !this.#isSampleOutdated()) return;

    // ほかのタブが先に変えていたら、見本に戻さずにそちらを使う。
    const stored = this.#read();
    if (stored.kind === 'data' && stored.data.revision !== this.#snapshot.baseRevision) {
      this.#adopt(stored.data, { unsaved: false });
    }
    if (this.#isSampleOutdated()) this.save(createSampleData(today));
  }

  #isSampleOutdated(): boolean {
    const { data, today } = this.#snapshot;
    return !data.touched && data.baseDate !== today;
  }

  #read(): Stored {
    let text: string | null;
    try {
      text = this.#area.read();
    } catch {
      return { kind: 'unavailable' };
    }
    if (text === null) return { kind: 'empty' };
    const data = parseStoredData(text);
    return data ? { kind: 'data', data } : { kind: 'broken' };
  }

  // 変わったことは1回の知らせにまとめる。分けると、入力の画面が途中の `baseRevision` を覚える。
  #write(
    data: AppData,
    revision: number,
    available: boolean,
    changes: Partial<Snapshot> = {},
  ): SaveResult {
    const next = { ...data, revision };
    if (!available || !this.#tryWrite(next)) {
      // 画面の内容は残す。`baseRevision` は進めない。進めると、別のタブの保存と番号が重なる。
      this.#update({ ...changes, data, unsaved: true });
      return 'unsaved';
    }
    this.#update({
      ...changes,
      data: next,
      baseRevision: revision,
      loadFailed: false,
      unsaved: false,
      conflict: false,
    });
    return 'saved';
  }

  #tryWrite(data: AppData): boolean {
    try {
      this.#area.write(JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  #adopt(data: AppData, changes: Partial<Snapshot> = {}): void {
    this.#update({ ...changes, data, baseRevision: data.revision, loadFailed: false });
  }

  #update(changes: Partial<Snapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...changes };
    for (const listener of this.#listeners) listener();
  }
}
