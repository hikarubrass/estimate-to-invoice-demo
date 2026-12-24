import { LIMIT_MESSAGE, LIMITS, STAFF, TAX_RATE_PERCENT } from './constants';
import {
  endOfNextMonth,
  formatDate,
  isQuarterHour,
  isTimeOfDay,
  laterOf,
  oneYearAfter,
} from './date';
import {
  parseWithin,
  readDate,
  readText,
  readWholeNumber,
  withSeparators,
  type NumberRule,
} from './input';
import { totalsOf, type PricedLine } from './money';
import { invoiceNo, jobIdOf, jobNo } from './numbering';
import { failure, refuse, success } from './result';
import { lockedReasonOf, statusOf } from './status';
import type {
  AppData,
  EstimateLine,
  FieldError,
  IsoDate,
  Job,
  Result,
  Schedule,
} from './types';

export interface LineInput {
  name: string;
  quantity: string;
  unitPrice: string;
}

export interface JobInput {
  customerId: string;
  title: string;
  note: string;
  lines: LineInput[];
}

const NOT_FOUND = 'この案件は見つかりません';
const NOT_ALLOWED_NOW = 'いまの状態では、この操作はできません';
const NO_AMOUNT = '合計が0円のため進めません。見積の単価を確かめてください';

const QUANTITY: NumberRule = {
  min: 1,
  max: LIMITS.quantity,
  message: '数量は1〜999の整数で入力してください',
};
const UNIT_PRICE: NumberRule = {
  min: 0,
  max: LIMITS.unitPrice,
  message: '単価は0〜9,999,999円の整数で入力してください',
};

/** 取引先を選ぶだけで保存できる、見積の初期値 */
export function newJobInput(): JobInput {
  return {
    customerId: '',
    title: 'エアコン清掃',
    note: '',
    lines: [{ name: 'エアコン清掃（壁掛け）', quantity: '1', unitPrice: '12,000' }],
  };
}

/** 保存済みの見積を、入力の形に戻す。 */
export function toJobInput({ customerId, title, note, lines }: Job): JobInput {
  return {
    customerId,
    title,
    note,
    lines: lines.map((line) => ({
      name: line.name,
      quantity: String(line.quantity),
      unitPrice: line.unitPrice.toLocaleString('ja-JP'),
    })),
  };
}

/** 単価の欄を離れたときに、桁区切りを付ける。 */
export function tidyUnitPrice(raw: string): string {
  return withSeparators(raw, UNIT_PRICE);
}

/** 入力中の明細の数量と単価。まちがいがあるあいだは null。 */
export function pricedLineOf(line: LineInput): PricedLine | null {
  const quantity = parseWithin(line.quantity, QUANTITY);
  const unitPrice = parseWithin(line.unitPrice, UNIT_PRICE);
  return quantity === null || unitPrice === null ? null : { quantity, unitPrice };
}

export function findJob(data: AppData, jobId: string): Job | undefined {
  return data.jobs.find((job) => job.id === jobId);
}

type JobContent = Pick<Job, 'customerId' | 'title' | 'note' | 'lines'>;

function readLines(errors: FieldError[], inputs: LineInput[]): EstimateLine[] {
  if (inputs.length < 1 || inputs.length > LIMITS.lines) {
    errors.push({ field: 'lines', message: `明細は1〜${LIMITS.lines}行で入力してください` });
  }
  return inputs.map((line, index) => ({
    id: `l${index + 1}`,
    name: readText(errors, line.name, {
      field: `lines.${index}.name`,
      label: '品名',
      max: LIMITS.lineName,
      required: true,
    }),
    quantity: readWholeNumber(errors, line.quantity, `lines.${index}.quantity`, QUANTITY),
    unitPrice: readWholeNumber(errors, line.unitPrice, `lines.${index}.unitPrice`, UNIT_PRICE),
  }));
}

function readContent(data: AppData, input: JobInput): Result<JobContent> {
  // まちがいは画面の並び順で返す。先頭のまちがいへフォーカスを移すため。
  const errors: FieldError[] = [];
  if (!data.customers.some((customer) => customer.id === input.customerId)) {
    errors.push({ field: 'customerId', message: '取引先を選んでください' });
  }
  const title = readText(errors, input.title, {
    field: 'title',
    label: '件名',
    max: LIMITS.title,
    required: true,
  });
  const lines = readLines(errors, input.lines);
  const note = readText(errors, input.note, {
    field: 'note',
    label: 'メモ',
    max: LIMITS.note,
    multiLine: true,
  });
  return errors.length > 0
    ? failure(errors)
    : success({ customerId: input.customerId, title, note, lines });
}

export function createJob(
  data: AppData,
  input: JobInput,
  today: IsoDate,
): Result<{ data: AppData; jobId: string }> {
  if (data.jobs.length >= LIMITS.jobs) return refuse(LIMIT_MESSAGE);
  const content = readContent(data, input);
  if (!content.ok) return content;

  const job: Job = {
    id: jobIdOf(data.nextJobNo),
    no: jobNo(data.nextJobNo),
    ...content.value,
    createdOn: today,
    taxRatePercent: TAX_RATE_PERCENT,
    sentOn: null,
    orderedOn: null,
    schedule: null,
    completion: null,
    invoice: null,
    paidOn: null,
  };
  return success({
    jobId: job.id,
    data: {
      ...data,
      touched: true,
      nextJobNo: data.nextJobNo + 1,
      jobs: [...data.jobs, job],
    },
  });
}

/** 案件1件を変える操作の共通の形。断られたときは、元のデータに触れない。 */
function changeJob(
  data: AppData,
  jobId: string,
  change: (job: Job) => Result<Job>,
): Result<AppData> {
  const job = findJob(data, jobId);
  if (!job) return refuse(NOT_FOUND);
  const changed = change(job);
  if (!changed.ok) return changed;
  return success({
    ...data,
    touched: true,
    jobs: data.jobs.map((other) => (other.id === jobId ? changed.value : other)),
  });
}

function hasAmount(job: Job): boolean {
  return totalsOf(job).total >= 1;
}

function isSameOffer(a: JobContent, b: JobContent): boolean {
  return (
    a.customerId === b.customerId &&
    a.title === b.title &&
    JSON.stringify(a.lines.map(offerOf)) === JSON.stringify(b.lines.map(offerOf))
  );
}

function offerOf({ name, quantity, unitPrice }: EstimateLine) {
  return [name, quantity, unitPrice];
}

/** `backToUnsent` は、返事待ちの内容が変わり、お客様に未提示の状態に戻したとき true。 */
export function updateJob(
  data: AppData,
  jobId: string,
  input: JobInput,
): Result<{ data: AppData; backToUnsent: boolean }> {
  let backToUnsent = false;
  const changed = changeJob(data, jobId, (job) => {
    const locked = lockedReasonOf(job);
    if (locked) return refuse(locked);
    const content = readContent(data, input);
    if (!content.ok) return content;

    backToUnsent =
      statusOf(job) === 'estimating' && job.sentOn !== null && !isSameOffer(job, content.value);
    return success({
      ...job,
      ...content.value,
      sentOn: backToUnsent ? null : job.sentOn,
    });
  });
  return changed.ok ? success({ data: changed.value, backToUnsent }) : changed;
}

export function deleteJob(data: AppData, jobId: string): Result<AppData> {
  const job = findJob(data, jobId);
  if (!job) return refuse(NOT_FOUND);
  const locked = lockedReasonOf(job);
  if (locked) return refuse(locked);
  return success({
    ...data,
    touched: true,
    jobs: data.jobs.filter((other) => other.id !== jobId),
  });
}

export function markSent(data: AppData, jobId: string, today: IsoDate): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (job.sentOn || job.orderedOn) return refuse(NOT_ALLOWED_NOW);
    if (!hasAmount(job)) return refuse(NO_AMOUNT);
    // 端末の日付が戻ることがある（時差のある移動など）。日付の順が逆にならないようにする。
    return success({ ...job, sentOn: laterOf(today, job.createdOn) });
  });
}

export function undoSent(data: AppData, jobId: string): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (!job.sentOn || job.orderedOn) return refuse(NOT_ALLOWED_NOW);
    return success({ ...job, sentOn: null });
  });
}

/** 口頭の受注もあるので、見積を伝えた記録がなくても受注にできる。 */
export function acceptOrder(data: AppData, jobId: string, today: IsoDate): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (job.orderedOn) return refuse(NOT_ALLOWED_NOW);
    if (!hasAmount(job)) return refuse(NO_AMOUNT);
    return success({ ...job, orderedOn: laterOf(today, job.sentOn ?? job.createdOn) });
  });
}

export function undoOrder(data: AppData, jobId: string): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (statusOf(job) !== 'ordered') return refuse(NOT_ALLOWED_NOW);
    return success({ ...job, orderedOn: null, schedule: null });
  });
}

export function initialSchedule(job: Job, today: IsoDate): Schedule {
  return job.schedule ?? { date: today, start: '15:00', end: '17:00', staffId: '' };
}

function readTime(errors: FieldError[], raw: string, field: string, label: string): void {
  if (!isTimeOfDay(raw)) {
    errors.push({ field, message: `${label}を入力してください` });
  } else if (!isQuarterHour(raw)) {
    errors.push({ field, message: '時間は15分きざみで入力してください' });
  }
}

function checkSchedule(input: Schedule, orderedOn: IsoDate, today: IsoDate): FieldError[] {
  const errors: FieldError[] = [];
  readDate(errors, input.date, {
    field: 'date',
    label: '予定日',
    from: orderedOn,
    outOfRange: `受注日（${formatDate(orderedOn, today)}）以降の日付を選んでください`,
  });
  const beforeTimes = errors.length;
  readTime(errors, input.start, 'start', '始まりの時間');
  readTime(errors, input.end, 'end', '終わりの時間');
  if (errors.length === beforeTimes && input.end <= input.start) {
    errors.push({ field: 'end', message: '終わりの時間は、始まりより後にしてください' });
  }
  if (!STAFF.some((staff) => staff.id === input.staffId)) {
    errors.push({ field: 'staffId', message: '担当者を選んでください' });
  }
  return errors;
}

/** 予定を決める・直す。時間の重なりは止めずに、画面が `findOverlaps` で確かめて知らせる。 */
export function setSchedule(
  data: AppData,
  jobId: string,
  input: Schedule,
  today: IsoDate,
): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (!job.orderedOn || job.completion) return refuse(lockedReasonOf(job) ?? NOT_ALLOWED_NOW);
    const errors = checkSchedule(input, job.orderedOn, today);
    if (errors.length > 0) return failure(errors);
    const { date, start, end, staffId } = input;
    return success({ ...job, schedule: { date, start, end, staffId } });
  });
}

/** 完了日の初期値。先の予定を今日の日付で終えるときは、知らせも返す。 */
export function initialCompletion(
  job: Job,
  today: IsoDate,
): { date: IsoDate; notice: string | null } {
  const planned = job.schedule?.date;
  if (!planned) return { date: today, notice: null };
  if (planned <= today) return { date: planned, notice: null };
  return {
    date: today,
    notice: `予定日は${formatDate(planned, today)}です。今日の日付で作業済みにします`,
  };
}

export function completeWork(
  data: AppData,
  jobId: string,
  completedOn: IsoDate,
  today: IsoDate,
): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (!job.orderedOn || job.completion) return refuse(NOT_ALLOWED_NOW);
    if (!job.schedule) return refuse('先に予定を決めてください');
    if (!hasAmount(job)) return refuse(NO_AMOUNT);
    const customer = data.customers.find((other) => other.id === job.customerId);
    if (!customer) return refuse('取引先を選んでください');

    const errors: FieldError[] = [];
    readDate(errors, completedOn, {
      field: 'completedOn',
      label: '完了日',
      from: job.orderedOn,
      to: today,
      outOfRange: '受注日から今日までの日付を選んでください',
    });
    if (errors.length > 0) return failure(errors);

    const { name, honorific, address } = customer;
    return success({
      ...job,
      completion: { on: completedOn, billTo: { name, honorific, address } },
    });
  });
}

export function undoCompletion(data: AppData, jobId: string): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (statusOf(job) !== 'done') return refuse(NOT_ALLOWED_NOW);
    return success({ ...job, completion: null });
  });
}

export interface InvoiceInput {
  issuedOn: IsoDate;
  dueOn: IsoDate;
}

export function initialInvoice(today: IsoDate): InvoiceInput {
  return { issuedOn: today, dueOn: endOfNextMonth(today) };
}

export function issueInvoice(
  data: AppData,
  jobId: string,
  input: InvoiceInput,
  today: IsoDate,
): Result<AppData> {
  const issued = changeJob(data, jobId, (job) => {
    if (!job.completion || job.invoice) return refuse(NOT_ALLOWED_NOW);
    if (!hasAmount(job)) return refuse(NO_AMOUNT);

    const errors: FieldError[] = [];
    readDate(errors, input.issuedOn, {
      field: 'issuedOn',
      label: '請求日',
      from: job.completion.on,
      to: today,
      outOfRange: '作業が終わった日から今日までの日付を選んでください',
    });
    const issuedOnIsValid = errors.length === 0;
    readDate(errors, input.dueOn, {
      field: 'dueOn',
      label: '支払期限',
      // 請求日がまちがっているあいだは、比べる相手がないので範囲を見ない。
      from: issuedOnIsValid ? input.issuedOn : input.dueOn,
      to: issuedOnIsValid ? oneYearAfter(input.issuedOn) : input.dueOn,
      outOfRange: '請求日以降、1年以内の日付を選んでください',
    });
    if (errors.length > 0) return failure(errors);

    return success({
      ...job,
      invoice: {
        no: invoiceNo(data.nextInvoiceNo),
        issuedOn: input.issuedOn,
        dueOn: input.dueOn,
      },
    });
  });
  return issued.ok
    ? success({ ...issued.value, nextInvoiceNo: data.nextInvoiceNo + 1 })
    : issued;
}

/** 取り消した請求番号は使い回さない。次に作る請求書は、新しい番号になる。 */
export function cancelInvoice(data: AppData, jobId: string): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (statusOf(job) !== 'invoiced') return refuse(NOT_ALLOWED_NOW);
    return success({ ...job, invoice: null });
  });
}

export function recordPayment(
  data: AppData,
  jobId: string,
  paidOn: IsoDate,
  today: IsoDate,
): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (!job.invoice || job.paidOn) return refuse(NOT_ALLOWED_NOW);
    const errors: FieldError[] = [];
    readDate(errors, paidOn, {
      field: 'paidOn',
      label: '入金日',
      from: job.invoice.issuedOn,
      to: today,
      outOfRange: '請求日から今日までの日付を選んでください',
    });
    return errors.length > 0 ? failure(errors) : success({ ...job, paidOn });
  });
}

export function cancelPayment(data: AppData, jobId: string): Result<AppData> {
  return changeJob(data, jobId, (job) => {
    if (!job.paidOn) return refuse(NOT_ALLOWED_NOW);
    return success({ ...job, paidOn: null });
  });
}
