import { staffName } from './constants';
import { totalsOf } from './money';
import { STATUS_LABELS, statusOf } from './status';
import type { AppData, IsoDate, Job } from './types';

const BOM = '\uFEFF';

// 表計算ソフトは、これらで始まる値を式として実行することがある。
const LOOKS_LIKE_FORMULA = /^(?:[\t\r\n]|\s*[=+\-@＝＋－−＠])/;

const COLUMNS: [header: string, valueOf: (job: Job, customerName: string) => string | number][] = [
  ['案件番号', (job) => job.no],
  ['取引先', (job, customerName) => job.completion?.billTo.name ?? customerName],
  ['件名', (job) => job.title],
  ['状態', (job) => STATUS_LABELS[statusOf(job)]],
  ['小計', (job) => totalsOf(job).subtotal],
  ['消費税', (job) => totalsOf(job).tax],
  ['合計', (job) => totalsOf(job).total],
  ['見積提示日', (job) => job.sentOn ?? ''],
  ['受注日', (job) => job.orderedOn ?? ''],
  ['作業予定日', (job) => job.schedule?.date ?? ''],
  ['担当者', (job) => (job.schedule ? staffName(job.schedule.staffId) : '')],
  ['作業完了日', (job) => job.completion?.on ?? ''],
  ['請求番号', (job) => job.invoice?.no ?? ''],
  ['請求日', (job) => job.invoice?.issuedOn ?? ''],
  ['支払期限', (job) => job.invoice?.dueOn ?? ''],
  ['入金日', (job) => job.paidOn ?? ''],
];

export function csvCell(value: string | number): string {
  const text =
    typeof value === 'string' && LOOKS_LIKE_FORMULA.test(value) ? `'${value}` : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

/** 全案件を番号順に書き出す。文字化けしないように、先頭に BOM を付ける。 */
export function jobsToCsv(data: AppData): string {
  const customerNames = new Map(data.customers.map(({ id, name }) => [id, name]));
  const rows = data.jobs.map((job) =>
    COLUMNS.map(([, valueOf]) => valueOf(job, customerNames.get(job.customerId) ?? '')),
  );
  return (
    BOM +
    [COLUMNS.map(([header]) => header), ...rows]
      .map((row) => `${row.map(csvCell).join(',')}\r\n`)
      .join('')
  );
}

export function csvFileName(today: IsoDate): string {
  return `制作サンプル_案件一覧_${today}.csv`;
}
