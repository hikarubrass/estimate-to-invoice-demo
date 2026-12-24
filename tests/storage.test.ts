import { beforeEach, describe, expect, test, vi } from 'vitest';
import { createCustomer } from '../src/domain/customers';
import { createJob, markSent } from '../src/domain/jobs';
import { createSampleData } from '../src/domain/sample';
import type { AppData } from '../src/domain/types';
import { DemoStore, type StorageArea } from '../src/storage/store';
import { parseStoredData } from '../src/storage/validate';
import { TODAY, jobInput, sampleData, valueOf } from './helpers';

/** 複数のタブが共有する保存先。読めない・書けないブラウザのまねもする。 */
class FakeStorage {
  text: string | null = null;

  /** タブ1つから見た保存先 */
  tab() {
    const shared = this;
    return {
      readable: true,
      writable: true,
      read() {
        if (!this.readable) throw new Error('SecurityError');
        return shared.text;
      },
      write(text: string) {
        if (!this.writable) throw new Error('QuotaExceededError');
        shared.text = text;
      },
    } satisfies StorageArea & Record<string, unknown>;
  }

  get data(): AppData {
    return parseStoredData(this.text ?? '')!;
  }
}

let storage: FakeStorage;
let now: Date;
const clock = () => now;

beforeEach(() => {
  storage = new FakeStorage();
  now = new Date(2027, 0, 15, 10, 0);
});

function open(area: StorageArea = storage.tab()) {
  return new DemoStore(area, clock);
}

function addJob(store: DemoStore, title: string, openedAt?: number) {
  const { data, today } = store.getSnapshot();
  return store.save(valueOf(createJob(data, jobInput({ title }), today)).data, openedAt);
}

const titlesOf = (data: AppData) => data.jobs.slice(15).map((job) => job.title);

describe('保存して開き直す', () => {
  test('P01 初めて開くと見本を保存し、変更は開き直しても残る', () => {
    const store = open();
    expect(storage.data).toEqual({ ...sampleData(), revision: 1 });
    expect(addJob(store, '追加')).toBe('saved');
    expect(titlesOf(open().getSnapshot().data)).toEqual(['追加']);
  });

  test('P01 変わるたびに知らせる。やめた相手には知らせない', () => {
    const store = open();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    addJob(store, '1つ目');
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    addJob(store, '2つ目');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test('P02 変更していなければ、3日後に開くと見本が新しい今日に合う', () => {
    open();
    now = new Date(2027, 0, 18, 10, 0);
    const { data, today } = open().getSnapshot();
    expect(today).toBe('2027-01-18');
    expect(data).toEqual({ ...createSampleData('2027-01-18'), revision: 2 });
    expect(storage.data).toEqual(data);
  });

  test('P02 開いたまま日付をまたいでも合う。入力の画面では、離れるまで待つ', () => {
    const store = open();
    now = new Date(2027, 0, 16, 0, 5);
    store.refreshToday({ keepSample: true });
    expect(store.getSnapshot()).toMatchObject({ today: '2027-01-16', data: { baseDate: TODAY } });
    store.refreshToday();
    expect(store.getSnapshot().data.baseDate).toBe('2027-01-16');
  });

  test('P02 ほかのタブが先に変えていたら、見本に戻さない', () => {
    const [first, second] = [open(), open()];
    addJob(second, '別のタブ');
    now = new Date(2027, 0, 16, 0, 5);
    first.refreshToday();
    expect(titlesOf(first.getSnapshot().data)).toEqual(['別のタブ']);
    expect(titlesOf(storage.data)).toEqual(['別のタブ']);
  });

  test('P03 変更したあとは、3日後に開いても日付が動かない', () => {
    addJob(open(), '追加');
    const before = storage.text;
    now = new Date(2027, 0, 18, 10, 0);
    expect(open().getSnapshot().data).toMatchObject({ baseDate: TODAY, touched: true });
    expect(storage.text).toBe(before);
  });

  test('P04 最初の状態に戻すと、見本も番号も最初に戻る', () => {
    const store = open();
    addJob(store, '追加');
    expect(store.reset()).toBe('saved');
    expect(storage.data).toEqual({ ...sampleData(), revision: 3 });
    expect(store.getSnapshot()).toMatchObject({ baseRevision: 3, replacements: 1 });
  });
});

describe('P05 壊れた保存データ', () => {
  function damaged(change: (data: any) => void): string {
    const data = sampleData();
    change(data);
    return JSON.stringify(data);
  }

  const cases: [string, string][] = [
    ['空文字', ''],
    ['途中で切れた文字', '{'],
    ['null', 'null'],
    ['配列', '[]'],
    ['知らない版', damaged((data) => (data.schemaVersion = 999))],
    ['項目の不足', damaged((data) => delete data.jobs[0].lines)],
    ['金額が文字', damaged((data) => (data.jobs[0].lines[0].unitPrice = '12000'))],
    ['金額が範囲の外', damaged((data) => (data.jobs[0].lines[0].unitPrice = -1))],
    ['明細が0行', damaged((data) => (data.jobs[14].lines = []))],
    ['ない日付', damaged((data) => (data.jobs[0].createdOn = '2026-02-30'))],
    ['日付の順が逆', damaged((data) => (data.jobs[0].paidOn = '2026-01-01'))],
    ['段階を飛ばした記録', damaged((data) => (data.jobs[14].paidOn = TODAY))],
    ['支払期限が請求日より前', damaged((data) => (data.jobs[0].invoice.dueOn = '2026-10-26'))],
    ['支払期限が1年より先', damaged((data) => (data.jobs[0].invoice.dueOn = '2027-10-28'))],
    ['知らない税率', damaged((data) => (data.jobs[0].taxRatePercent = 8))],
    ['予定の終わりが始まりと同じ', damaged((data) => (data.jobs[0].schedule.end = '10:00'))],
    ['予定の終わりが始まりより前', damaged((data) => (data.jobs[0].schedule.end = '09:00'))],
    ['ない取引先', damaged((data) => (data.jobs[0].customerId = 'c99'))],
    ['ない担当者', damaged((data) => (data.jobs[0].schedule.staffId = 'tanaka'))],
    ['番号の重なり', damaged((data) => (data.jobs[1].no = 'A-0001'))],
    ['次の番号が使用済み', damaged((data) => (data.nextInvoiceNo = 4))],
    ['長すぎる件名', damaged((data) => (data.jobs[0].title = 'あ'.repeat(61)))],
    ['件数の超過', damaged((data) => (data.jobs = Array(201).fill(data.jobs[0])))],
  ];

  test.each(cases)('P05 %s は、見本で始めて知らせる', (_, text) => {
    storage.text = text;
    const store = open();
    expect(store.getSnapshot()).toMatchObject({ loadFailed: true, unsaved: false });
    expect(store.getSnapshot().data.jobs).toHaveLength(15);
    expect(storage.text).toBe(text);

    expect(addJob(store, '次の保存')).toBe('saved');
    expect(store.getSnapshot().loadFailed).toBe(false);
    expect(titlesOf(storage.data)).toEqual(['次の保存']);
  });

  test('P05 知らない項目は捨てて読む', () => {
    expect(parseStoredData(damaged((data) => (data.jobs[0].extra = 1)))).toEqual(sampleData());
  });
});

describe('P06 保存できないとき', () => {
  test('P06 容量切れのあいだも画面の内容は残り、次の操作でまとめて保存される', () => {
    const area = storage.tab();
    const store = open(area);
    area.writable = false;
    expect(addJob(store, '1つ目')).toBe('unsaved');
    expect(store.getSnapshot().unsaved).toBe(true);
    expect(titlesOf(store.getSnapshot().data)).toEqual(['1つ目']);
    expect(titlesOf(storage.data)).toEqual([]);

    area.writable = true;
    expect(addJob(store, '2つ目')).toBe('saved');
    expect(store.getSnapshot().unsaved).toBe(false);
    expect(titlesOf(storage.data)).toEqual(['1つ目', '2つ目']);
  });

  test('P06 読むこともできないブラウザでは、メモリだけで動く', () => {
    const area = storage.tab();
    area.readable = false;
    const store = open(area);
    expect(store.getSnapshot().unsaved).toBe(true);
    expect(addJob(store, '追加')).toBe('unsaved');
    expect(titlesOf(store.getSnapshot().data)).toEqual(['追加']);
    expect(storage.text).toBeNull();
  });
});

describe('2つのタブ', () => {
  test('P07 別のタブの変更を受けると、最新になる', () => {
    const [first, second] = [open(), open()];
    first.save(valueOf(markSent(first.getSnapshot().data, 'j15', TODAY)));
    second.receiveExternalChange();
    expect(second.getSnapshot().data).toEqual(first.getSnapshot().data);
    expect(addJob(second, '続き')).toBe('saved');
  });

  test('P08 編集中に別のタブが保存したら、後の保存を止める', () => {
    const [first, second] = [open(), open()];
    const openedAt = second.getSnapshot().baseRevision;
    addJob(first, '先の保存');

    expect(addJob(second, '後の保存', openedAt)).toBe('conflict');
    // 知らせを受けて最新になっても、画面を開いたのが前なら止める。
    second.receiveExternalChange();
    expect(addJob(second, '後の保存', openedAt)).toBe('conflict');
    expect(second.getSnapshot().conflict).toBe(true);
    expect(titlesOf(storage.data)).toEqual(['先の保存']);

    second.loadLatest();
    const { conflict, baseRevision, replacements } = second.getSnapshot();
    expect({ conflict, replacements }).toEqual({ conflict: false, replacements: 1 });
    expect(addJob(second, 'やり直し', baseRevision)).toBe('saved');
    expect(titlesOf(storage.data)).toEqual(['先の保存', 'やり直し']);
  });

  test('P09 別のタブが最初の状態に戻したあと、編集中の保存を止める', () => {
    const [first, second] = [open(), open()];
    const openedAt = second.getSnapshot().baseRevision;
    first.reset();
    expect(addJob(second, '古い入力', openedAt)).toBe('conflict');
    expect(titlesOf(storage.data)).toEqual([]);
  });

  test('P04 別のタブが先に進んでいても、最初の状態に戻せる', () => {
    const [first, second] = [open(), open()];
    addJob(first, '1');
    addJob(first, '2');
    expect(second.reset()).toBe('saved');
    expect(storage.data).toEqual({ ...sampleData(), revision: 4 });
  });

  test('P11 保存の失敗と別のタブの保存が重なっても、上書きしない', () => {
    const area = storage.tab();
    const failing = open(area);
    const other = open();
    area.writable = false;
    addJob(failing, '保存できない変更');
    addJob(other, '別のタブの変更');
    failing.receiveExternalChange();
    expect(titlesOf(failing.getSnapshot().data)).toEqual(['保存できない変更']);

    area.writable = true;
    expect(addJob(failing, '次の変更')).toBe('conflict');
    expect(titlesOf(storage.data)).toEqual(['別のタブの変更']);

    failing.loadLatest();
    expect(failing.getSnapshot()).toMatchObject({ conflict: false, unsaved: false });
    expect(addJob(failing, 'やり直し')).toBe('saved');
    expect(titlesOf(storage.data)).toEqual(['別のタブの変更', 'やり直し']);
  });
});

test('P10 上限の件数でも、読み書きに時間がかからない', () => {
  const store = open();
  let { data } = store.getSnapshot();
  const customer = { ...data.customers[0]!, name: 'あ'.repeat(60) };
  while (data.customers.length < 100) data = valueOf(createCustomer(data, customer)).data;
  const line = { name: 'あ'.repeat(40), quantity: '999', unitPrice: '9999999' };
  const input = jobInput({ title: 'あ'.repeat(60), lines: Array(20).fill(line) });
  while (data.jobs.length < 200) data = valueOf(createJob(data, input, TODAY)).data;

  const startedAt = performance.now();
  expect(store.save(data)).toBe('saved');
  expect(open().getSnapshot().data.jobs).toHaveLength(200);
  expect(performance.now() - startedAt).toBeLessThan(500);
});

test('P08 行き違いがあるときは、操作の結果より先に知らせる', () => {
  const [first, second] = [open(), open()];
  const openedAt = second.getSnapshot().baseRevision;
  first.apply((data, today) => markSent(data, 'j15', today));
  second.receiveExternalChange();

  const send = (at?: number) =>
    second.apply((data, today) => markSent(data, 'j15', today), at).kind;
  expect(send(openedAt)).toBe('conflict');
  expect(send()).toBe('refused');
});
