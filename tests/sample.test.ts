import { describe, expect, test } from 'vitest';
import { addDays } from '../src/domain/date';
import { countByStatus, overdueText, overviewOf, searchJobs } from '../src/domain/overview';
import { totalsOf } from '../src/domain/money';
import { createSampleData } from '../src/domain/sample';
import { parseStoredData } from '../src/storage/validate';
import { TODAY, jobOf, sampleData } from './helpers';

const TOTALS = [
  39_600, 96_250, 22_495, 23_650, 17_050, 39_600, 27_885, 39_600, 56_650, 99_000, 33_495, 30_250,
  15_895, 65_450, 43_450,
];

describe('C05 見本のデータ', () => {
  test.each([
    '2026-12-10',
    '2026-12-31',
    TODAY,
    '2027-01-31',
    '2028-01-31',
    '2028-02-29',
  ])('C05 %s に開いたとき', (today) => {
    const data = createSampleData(today);
    expect(data.customers).toHaveLength(8);
    expect(data.jobs.map((job) => totalsOf(job).total)).toEqual(TOTALS);
    expect(countByStatus(data.jobs)).toEqual({
      estimating: 4,
      ordered: 5,
      done: 2,
      invoiced: 2,
      paid: 2,
    });

    const overview = overviewOf(data, today);
    const ids = (jobs: { id: string }[]) => jobs.map((job) => job.id);
    expect(ids(overview.todaysWork)).toEqual(['j11', 'j12']);
    expect(ids(overview.awaitingReply.jobs)).toEqual(['j6', 'j10', 'j14']);
    expect(ids(overview.notInvoiced.jobs)).toEqual(['j5', 'j7']);
    expect(ids(overview.awaitingPayment.jobs)).toEqual(['j2', 'j4']);
    expect(overview.awaitingReply.total).toBe(204_050);
    expect(overview.notInvoiced.total).toBe(44_935);
    expect(overview.awaitingPayment.total).toBe(119_900);

    // 読み込みの検査は、日付の順も全部見ている。
    expect(parseStoredData(JSON.stringify(data))).toEqual(data);
  });

  test('C05 次の番号は A-0016・S-0005', () => {
    expect(sampleData()).toMatchObject({ nextJobNo: 16, nextInvoiceNo: 5, nextCustomerNo: 9 });
  });
});

test('C06 2027年のどの日に開いても、ホームの枠が埋まり、期限切れは A-0002 の1件', () => {
  let days = 0;
  for (let today = '2027-01-01'; today <= '2027-12-31'; today = addDays(today, 1)) {
    const data = createSampleData(today);
    const { todaysWork, awaitingReply, notInvoiced, awaitingPayment } = overviewOf(data, today);
    expect([
      todaysWork.length,
      awaitingReply.jobs.length,
      notInvoiced.jobs.length,
      awaitingPayment.jobs.length,
    ]).toEqual([2, 3, 2, 2]);
    const overdue = data.jobs.filter((job) => overdueText(job, today) !== null);
    expect(overdue.map((job) => job.no)).toEqual(['A-0002']);
    days += 1;
  }
  expect(days).toBe(365);
});

test('C07 期限切れは、期限の次の日から。入金済みは知らせない', () => {
  const invoiced = jobOf(sampleData(), 'j4');
  const { dueOn } = invoiced.invoice!;
  expect(overdueText(invoiced, addDays(dueOn, -1))).toBeNull();
  expect(overdueText(invoiced, dueOn)).toBeNull();
  expect(overdueText(invoiced, addDays(dueOn, 1))).toBe('期限を1日過ぎています');
  expect(overdueText({ ...invoiced, paidOn: dueOn }, addDays(dueOn, 1))).toBeNull();
});

test('L02 番号・件名・取引先名で検索し、状態で絞り込む', () => {
  const data = sampleData();
  const found = (query: string, status: Parameters<typeof searchJobs>[2] = null) =>
    searchJobs(data, query, status).map((job) => job.no);
  expect(found('')).toHaveLength(15);
  expect(found('').slice(0, 2)).toEqual(['A-0015', 'A-0014']);
  expect(found('ａ－０００６')).toEqual(['A-0006']);
  expect(found('設備点検')).toEqual(['A-0007', 'A-0006', 'A-0004', 'A-0003']);
  expect(found('ﾐﾅﾓﾘ', 'estimating')).toEqual(['A-0014']);
  expect(found('', 'ordered')).toHaveLength(5);
  expect(found('ない案件')).toEqual([]);
});
