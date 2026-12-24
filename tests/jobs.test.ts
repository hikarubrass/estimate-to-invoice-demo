import { describe, expect, test } from 'vitest';
import { updateCustomer } from '../src/domain/customers';
import {
  acceptOrder,
  cancelInvoice,
  cancelPayment,
  completeWork,
  createJob,
  deleteJob,
  initialCompletion,
  initialInvoice,
  initialSchedule,
  issueInvoice,
  markSent,
  recordPayment,
  setSchedule,
  toJobInput,
  undoCompletion,
  undoOrder,
  undoSent,
  updateJob,
  tidyUnitPrice,
} from '../src/domain/jobs';
import { totalsOf } from '../src/domain/money';
import { deliveryNo } from '../src/domain/numbering';
import { findOverlaps, overlapMessage } from '../src/domain/schedule';
import { lockedReasonOf, nextActionOf, statusOf } from '../src/domain/status';
import type { AppData } from '../src/domain/types';
import { parseStoredData } from '../src/storage/validate';
import { TODAY, jobInput, jobOf, messagesOf, sampleData, valueOf } from './helpers';

// 見本の案件: 状態ごとに1件ずつ
const PAID = 'j1';
const INVOICED = 'j4';
const DONE = 'j7';
const ORDERED = 'j8';
const ORDERED_WITHOUT_SCHEDULE = 'j13';
const WAITING = 'j6';
const NOT_SENT = 'j15';

const NO_AMOUNT = '合計が0円のため進めません。見積の単価を確かめてください';
const NOT_ALLOWED_NOW = 'いまの状態では、この操作はできません';
const schedule = { date: TODAY, start: '15:00', end: '17:00', staffId: 'sato' };

function withFreeLines(data: AppData, jobId: string): AppData {
  const input = toJobInput(jobOf(data, jobId));
  const lines = input.lines.map((line) => ({ ...line, unitPrice: '0' }));
  return valueOf(updateJob(data, jobId, { ...input, lines })).data;
}

describe('状態を進める', () => {
  test('J01 L07 取引先を選ぶだけの見積が、入力し直しなしで入金済みまで進む', () => {
    const created = valueOf(createJob(sampleData(), jobInput(), TODAY));
    const id = created.jobId;
    let data = created.data;
    expect(jobOf(data, id).no).toBe('A-0016');
    expect(totalsOf(jobOf(data, id)).total).toBe(13_200);
    const { lines } = jobOf(data, id);

    const steps: [string, () => AppData][] = [
      ['markSent', () => valueOf(markSent(data, id, TODAY))],
      ['order', () => valueOf(acceptOrder(data, id, TODAY))],
      [
        'schedule',
        () => {
          const initial = initialSchedule(jobOf(data, id), TODAY);
          expect(initial).toEqual({ ...schedule, staffId: '' });
          return valueOf(setSchedule(data, id, { ...initial, staffId: 'sato' }, TODAY));
        },
      ],
      [
        'complete',
        () => {
          const { date, notice } = initialCompletion(jobOf(data, id), TODAY);
          expect(notice).toBeNull();
          return valueOf(completeWork(data, id, date, TODAY));
        },
      ],
      ['invoice', () => valueOf(issueInvoice(data, id, initialInvoice(TODAY), TODAY))],
      ['pay', () => valueOf(recordPayment(data, id, TODAY, TODAY))],
    ];
    for (const [action, step] of steps) {
      expect(nextActionOf(jobOf(data, id))).toBe(action);
      data = step();
      // どの段で閉じても、次に開いたときに読める。
      expect(parseStoredData(JSON.stringify(data))).toEqual(data);
    }

    const job = jobOf(data, id);
    expect(nextActionOf(job)).toBeNull();
    expect(statusOf(job)).toBe('paid');
    expect(job.invoice).toEqual({ no: 'S-0005', issuedOn: TODAY, dueOn: '2027-02-28' });
    expect(deliveryNo(job.no)).toBe('D-0016');
    expect(job.lines).toEqual(lines);
  });

  test('J02 決まりにない進め方は、理由つきで断る', () => {
    const data = sampleData();
    const invoice = initialInvoice(TODAY);
    const refused: [ReturnType<typeof markSent>, string][] = [
      [completeWork(data, ORDERED_WITHOUT_SCHEDULE, TODAY, TODAY), '先に予定を決めてください'],
      [markSent(data, WAITING, TODAY), NOT_ALLOWED_NOW],
      [acceptOrder(data, ORDERED, TODAY), NOT_ALLOWED_NOW],
      [setSchedule(data, WAITING, schedule, TODAY), NOT_ALLOWED_NOW],
      [setSchedule(data, DONE, schedule, TODAY), '直すには『受注に戻す』を押してください'],
      [completeWork(data, WAITING, TODAY, TODAY), NOT_ALLOWED_NOW],
      [completeWork(data, DONE, TODAY, TODAY), NOT_ALLOWED_NOW],
      [issueInvoice(data, ORDERED, invoice, TODAY), NOT_ALLOWED_NOW],
      [issueInvoice(data, INVOICED, invoice, TODAY), NOT_ALLOWED_NOW],
      [recordPayment(data, DONE, TODAY, TODAY), NOT_ALLOWED_NOW],
      [recordPayment(data, PAID, TODAY, TODAY), NOT_ALLOWED_NOW],
      [undoSent(data, NOT_SENT), NOT_ALLOWED_NOW],
      [undoOrder(data, DONE), NOT_ALLOWED_NOW],
      [undoCompletion(data, INVOICED), NOT_ALLOWED_NOW],
      [cancelInvoice(data, PAID), NOT_ALLOWED_NOW],
      [cancelPayment(data, INVOICED), NOT_ALLOWED_NOW],
      [markSent(data, 'j999', TODAY), 'この案件は見つかりません'],
    ];
    for (const [result, reason] of refused) expect(messagesOf(result)).toEqual([reason]);
    expect(data).toEqual(sampleData());
  });

  test('J02 合計0円では、提示・受注・作業済み・請求に進めない', () => {
    const estimate = withFreeLines(sampleData(), NOT_SENT);
    expect(messagesOf(markSent(estimate, NOT_SENT, TODAY))).toEqual([NO_AMOUNT]);
    expect(messagesOf(acceptOrder(estimate, NOT_SENT, TODAY))).toEqual([NO_AMOUNT]);

    // 受注のあとで、単価を0円に直した場合
    const ordered = withFreeLines(sampleData(), ORDERED);
    expect(messagesOf(completeWork(ordered, ORDERED, TODAY, TODAY))).toEqual([NO_AMOUNT]);

    const done = sampleData();
    for (const line of jobOf(done, DONE).lines) line.unitPrice = 0;
    expect(messagesOf(issueInvoice(done, DONE, initialInvoice(TODAY), TODAY))).toEqual([NO_AMOUNT]);
  });

  test('J02 見積を伝えた記録がなくても、受注にできる', () => {
    const job = jobOf(valueOf(acceptOrder(sampleData(), NOT_SENT, TODAY)), NOT_SENT);
    expect(job).toMatchObject({ sentOn: null, orderedOn: TODAY });
  });

  test('J02 端末の日付が前に戻っても、記録の順は逆にならない', () => {
    const yesterday = '2027-01-14';
    const created = valueOf(createJob(sampleData(), jobInput(), TODAY));
    const sent = valueOf(markSent(created.data, created.jobId, yesterday));
    const ordered = valueOf(acceptOrder(sent, created.jobId, yesterday));
    expect(jobOf(ordered, created.jobId)).toMatchObject({ sentOn: TODAY, orderedOn: TODAY });
  });
});

describe('状態を戻す・直す・消す', () => {
  test('J03 1段ずつ戻すと、その段の記録だけが消える', () => {
    let data = sampleData();
    const before = jobOf(data, PAID);

    data = valueOf(cancelPayment(data, PAID));
    expect(jobOf(data, PAID)).toEqual({ ...before, paidOn: null });
    data = valueOf(cancelInvoice(data, PAID));
    expect(jobOf(data, PAID)).toEqual({ ...before, paidOn: null, invoice: null });
    data = valueOf(undoCompletion(data, PAID));
    const ordered = { ...before, paidOn: null, invoice: null, completion: null };
    expect(jobOf(data, PAID)).toEqual(ordered);
    data = valueOf(undoOrder(data, PAID));
    expect(jobOf(data, PAID)).toEqual({ ...ordered, orderedOn: null, schedule: null });
    data = valueOf(undoSent(data, PAID));
    expect(jobOf(data, PAID)).toEqual({
      ...ordered,
      orderedOn: null,
      schedule: null,
      sentOn: null,
    });
    expect(statusOf(jobOf(data, PAID))).toBe('estimating');
  });

  test('J04 取り消した請求番号・消した案件の番号は使い回さない', () => {
    let data = valueOf(issueInvoice(sampleData(), DONE, initialInvoice(TODAY), TODAY));
    expect(jobOf(data, DONE).invoice?.no).toBe('S-0005');
    data = valueOf(cancelInvoice(data, DONE));
    data = valueOf(issueInvoice(data, DONE, initialInvoice(TODAY), TODAY));
    expect(jobOf(data, DONE).invoice?.no).toBe('S-0006');

    const created = valueOf(createJob(data, jobInput(), TODAY));
    data = valueOf(deleteJob(created.data, created.jobId));
    const next = valueOf(createJob(data, jobInput(), TODAY));
    expect(jobOf(next.data, next.jobId).no).toBe('A-0017');
  });

  test('J05 直せる・消せるのは見積中と受注だけ', () => {
    const data = sampleData();
    for (const id of [NOT_SENT, WAITING, ORDERED]) {
      expect(updateJob(data, id, toJobInput(jobOf(data, id))).ok).toBe(true);
      const { jobs } = valueOf(deleteJob(data, id));
      expect(jobs).toHaveLength(14);
      expect(jobs.some((job) => job.id === id)).toBe(false);
    }
    for (const id of [DONE, INVOICED, PAID]) {
      const reason = lockedReasonOf(jobOf(data, id));
      expect(reason).toContain('『受注に戻す』');
      expect(messagesOf(updateJob(data, id, toJobInput(jobOf(data, id))))).toEqual([reason]);
      expect(messagesOf(deleteJob(data, id))).toEqual([reason]);
    }
  });

  test('J06 返事待ちの内容を変えると未提示に戻る。メモだけなら戻らない', () => {
    const data = sampleData();
    const input = toJobInput(jobOf(data, WAITING));
    const [first] = input.lines;
    const changes = [
      { customerId: 'c1' },
      { title: '別の件名' },
      { lines: [{ ...first!, unitPrice: '17000' }] },
      { lines: [{ ...first!, quantity: '3' }] },
      { lines: [first!, first!] },
    ];
    for (const change of changes) {
      const updated = valueOf(updateJob(data, WAITING, { ...input, ...change }));
      expect(updated.backToUnsent).toBe(true);
      expect(jobOf(updated.data, WAITING).sentOn).toBeNull();
    }

    const noted = valueOf(updateJob(data, WAITING, { ...input, note: '電話で確認' }));
    expect(noted.backToUnsent).toBe(false);
    expect(jobOf(noted.data, WAITING).sentOn).toBe(jobOf(data, WAITING).sentOn);
  });

  test('J07 取引先を直しても、作業済みの宛名は変わらない', () => {
    const { id, ...customer } = sampleData().customers[0]!;
    let data = valueOf(updateCustomer(sampleData(), id, { ...customer, name: '新しい名前' }));
    expect(jobOf(data, DONE).completion?.billTo.name).toBe('ホシナギ歯科医院');

    const created = valueOf(createJob(data, jobInput({ customerId: id }), TODAY));
    data = valueOf(acceptOrder(created.data, created.jobId, TODAY));
    data = valueOf(setSchedule(data, created.jobId, schedule, TODAY));
    data = valueOf(completeWork(data, created.jobId, TODAY, TODAY));
    expect(jobOf(data, created.jobId).completion?.billTo.name).toBe('新しい名前');
  });
});

describe('J08 日付の範囲', () => {
  const data = sampleData();

  // j8 は、受注日が 1月10日・予定日が 1月18日
  test.each([
    ['2027-01-09', false],
    ['2027-01-10', true],
    ['2030-12-31', true],
  ])('J08 予定日 %s', (date, accepted) => {
    expect(messagesOf(setSchedule(data, ORDERED, { ...schedule, date }, TODAY))).toEqual(
      accepted ? [] : ['受注日（1月10日）以降の日付を選んでください'],
    );
  });

  test.each([
    ['2027-01-09', false],
    ['2027-01-10', true],
    ['2027-01-15', true],
    ['2027-01-16', false],
  ])('J08 完了日 %s', (date, accepted) => {
    expect(messagesOf(completeWork(data, ORDERED, date, TODAY))).toEqual(
      accepted ? [] : ['受注日から今日までの日付を選んでください'],
    );
  });

  // j7 は、完了日が 1月14日
  test.each([
    ['2027-01-13', '2027-02-28', ['作業が終わった日から今日までの日付を選んでください']],
    ['2027-01-14', '2027-02-28', []],
    ['2027-01-15', '2027-02-28', []],
    ['2027-01-16', '2027-02-28', ['作業が終わった日から今日までの日付を選んでください']],
    ['2027-01-15', '2027-01-14', ['請求日以降、1年以内の日付を選んでください']],
    ['2027-01-15', '2027-01-15', []],
    ['2027-01-15', '2028-01-15', []],
    ['2027-01-15', '2028-01-16', ['請求日以降、1年以内の日付を選んでください']],
    ['', '', ['請求日を入力してください', '支払期限を入力してください']],
  ])('J08 請求日 %s・支払期限 %s', (issuedOn, dueOn, messages) => {
    expect(messagesOf(issueInvoice(data, DONE, { issuedOn, dueOn }, TODAY))).toEqual(messages);
  });

  // j4 は、請求日が 2026年12月26日
  test.each([
    ['2026-12-25', false],
    ['2026-12-26', true],
    ['2027-01-15', true],
    ['2027-01-16', false],
  ])('J08 入金日 %s', (date, accepted) => {
    expect(messagesOf(recordPayment(data, INVOICED, date, TODAY))).toEqual(
      accepted ? [] : ['請求日から今日までの日付を選んでください'],
    );
  });

  test('J08 完了日・入金日が空なら、入力をお願いする', () => {
    expect(messagesOf(completeWork(data, ORDERED, '', TODAY))).toEqual([
      '完了日を入力してください',
    ]);
    expect(messagesOf(recordPayment(data, INVOICED, '', TODAY))).toEqual([
      '入金日を入力してください',
    ]);
  });
});

test('J09 先の予定を今日終えるときは、今日の日付を入れて知らせる', () => {
  const data = sampleData();
  expect(initialCompletion(jobOf(data, 'j9'), TODAY)).toEqual({
    date: TODAY,
    notice: '予定日は1月16日です。今日の日付で作業済みにします',
  });
  expect(initialCompletion(jobOf(data, 'j9'), '2027-01-20')).toEqual({
    date: '2027-01-16',
    notice: null,
  });
});

describe('予定', () => {
  test('L03 空・15分きざみでない時間・逆の時間を断る', () => {
    const data = sampleData();
    const errorsOf = (changes: Partial<typeof schedule>) =>
      messagesOf(setSchedule(data, ORDERED, { ...schedule, ...changes }, TODAY));
    expect(errorsOf({ date: '', start: '', end: '', staffId: '' })).toEqual([
      '予定日を入力してください',
      '始まりの時間を入力してください',
      '終わりの時間を入力してください',
      '担当者を選んでください',
    ]);
    expect(errorsOf({ start: '15:10' })).toEqual(['時間は15分きざみで入力してください']);
    expect(errorsOf({ end: '15:00' })).toEqual(['終わりの時間は、始まりより後にしてください']);
    expect(errorsOf({ staffId: 'tanaka' })).toEqual(['担当者を選んでください']);
  });

  // 見本の今日は、佐藤が j11 で 9:00〜11:00
  test.each([
    ['sato', '10:00', '12:00', true],
    ['sato', '11:00', '12:00', false],
    ['sato', '08:00', '09:00', false],
    ['sato', '09:30', '10:00', true],
    ['suzuki', '10:00', '12:00', false],
  ])('J10 %s %s〜%s', (staffId, start, end, overlaps) => {
    const found = findOverlaps(sampleData(), ORDERED, { date: TODAY, start, end, staffId });
    expect(found.map((job) => job.id)).toEqual(overlaps ? ['j11'] : []);
  });

  test('J10 自分の予定とは比べない。作業済みの予定とは比べる', () => {
    const data = sampleData();
    const at = (date: string, staffId: string) => ({
      date,
      start: '09:00',
      end: '12:00',
      staffId,
    });
    expect(findOverlaps(data, 'j11', at(TODAY, 'sato'))).toEqual([]);
    const [done] = findOverlaps(data, ORDERED, at('2027-01-14', 'takahashi'));
    expect(done?.id).toBe(DONE);
    expect(overlapMessage(done!)).toBe(
      '高橋さんは、この日の 10:00〜12:00 に『設備点検』の予定があります',
    );
  });
});

test.each([
  ['3500', '3,500'],
  ['３５００', '3,500'],
  ['3,500', '3,500'],
  ['0', '0'],
  ['9999999', '9,999,999'],
  ['10000000', '10000000'],
  ['12.5', '12.5'],
  ['-1', '-1'],
  ['abc', 'abc'],
  ['12,00', '12,00'],
  ['', ''],
])('L11 単価「%s」は、欄を離れると「%s」になる', (typed, shown) => {
  expect(tidyUnitPrice(typed)).toBe(shown);
});
