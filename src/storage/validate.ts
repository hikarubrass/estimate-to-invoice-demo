import { LIMITS, STAFF, TAX_RATE_PERCENT } from '../domain/constants';
import { isIsoDate, isQuarterHour, oneYearAfter } from '../domain/date';
import { totalsOf } from '../domain/money';
import { customerIdOf, invoiceNo, jobIdOf, jobNo } from '../domain/numbering';
import { cleanMultiLine, cleanSingleLine, isBlank, isLongerThan } from '../domain/text';
import type {
  AppData,
  BillTo,
  Completion,
  Customer,
  EstimateLine,
  Honorific,
  Invoice,
  IsoDate,
  Job,
  Schedule,
} from '../domain/types';

// 保存データは、見る人や同じ公開先の別のページが書き換えられる。
// 画面と計算が前提にしていることを、ここで全部確かめ、1つでも外れたら使わない。
class InvalidData extends Error {}

function check(condition: boolean): asserts condition {
  if (!condition) throw new InvalidData();
}

type Fields = Record<string, unknown>;

function readObject(value: unknown): Fields {
  check(typeof value === 'object' && value !== null && !Array.isArray(value));
  return value as Fields;
}

function readList<T>(value: unknown, max: number, readItem: (item: unknown) => T): T[] {
  check(Array.isArray(value) && value.length <= max);
  return value.map(readItem);
}

function readNullable<T>(value: unknown, read: (value: unknown) => T): T | null {
  return value === null ? null : read(value);
}

function readString(value: unknown): string {
  check(typeof value === 'string');
  return value;
}

function readInteger(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): number {
  check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}

function readDate(value: unknown): IsoDate {
  const date = readString(value);
  check(isIsoDate(date));
  return date;
}

function readOptionalText(value: unknown, max: number): string {
  const text = readString(value);
  check(cleanSingleLine(text) === text && !isLongerThan(text, max));
  return text;
}

function readRequiredText(value: unknown, max: number): string {
  const text = readOptionalText(value, max);
  check(!isBlank(text));
  return text;
}

function readNote(value: unknown): string {
  const text = readString(value);
  check(cleanMultiLine(text) === text && !isLongerThan(text, LIMITS.note));
  return text;
}

function readHonorific(value: unknown): Honorific {
  check(value === '御中' || value === '様');
  return value;
}

function readBillTo(fields: Fields): BillTo {
  return {
    name: readRequiredText(fields.name, LIMITS.customerName),
    honorific: readHonorific(fields.honorific),
    address: readOptionalText(fields.address, LIMITS.address),
  };
}

function readCustomer(value: unknown): Customer {
  const fields = readObject(value);
  return {
    id: readRequiredText(fields.id, 20),
    ...readBillTo(fields),
    contact: readOptionalText(fields.contact, LIMITS.contact),
    phone: readOptionalText(fields.phone, LIMITS.phone),
    note: readNote(fields.note),
  };
}

function readLine(value: unknown): EstimateLine {
  const fields = readObject(value);
  return {
    id: readRequiredText(fields.id, 20),
    name: readRequiredText(fields.name, LIMITS.lineName),
    quantity: readInteger(fields.quantity, 1, LIMITS.quantity),
    unitPrice: readInteger(fields.unitPrice, 0, LIMITS.unitPrice),
  };
}

function readSchedule(value: unknown): Schedule {
  const fields = readObject(value);
  const schedule = {
    date: readDate(fields.date),
    start: readString(fields.start),
    end: readString(fields.end),
    staffId: readString(fields.staffId),
  };
  check(isQuarterHour(schedule.start) && isQuarterHour(schedule.end));
  check(schedule.start < schedule.end);
  check(STAFF.some((staff) => staff.id === schedule.staffId));
  return schedule;
}

function readCompletion(value: unknown): Completion {
  const fields = readObject(value);
  return { on: readDate(fields.on), billTo: readBillTo(readObject(fields.billTo)) };
}

function readInvoice(value: unknown): Invoice {
  const fields = readObject(value);
  return {
    no: readString(fields.no),
    issuedOn: readDate(fields.issuedOn),
    dueOn: readDate(fields.dueOn),
  };
}

function readJob(value: unknown): Job {
  const fields = readObject(value);
  const job: Job = {
    id: readRequiredText(fields.id, 20),
    no: readString(fields.no),
    customerId: readString(fields.customerId),
    title: readRequiredText(fields.title, LIMITS.title),
    note: readNote(fields.note),
    createdOn: readDate(fields.createdOn),
    taxRatePercent: readInteger(fields.taxRatePercent, TAX_RATE_PERCENT, TAX_RATE_PERCENT),
    lines: readList(fields.lines, LIMITS.lines, readLine),
    sentOn: readNullable(fields.sentOn, readDate),
    orderedOn: readNullable(fields.orderedOn, readDate),
    schedule: readNullable(fields.schedule, readSchedule),
    completion: readNullable(fields.completion, readCompletion),
    invoice: readNullable(fields.invoice, readInvoice),
    paidOn: readNullable(fields.paidOn, readDate),
  };
  check(job.lines.length >= 1);
  checkOrderOfEvents(job);
  return job;
}

/** 前の段階の記録がないまま先に進んでいないか、日付の順が逆でないかを確かめる。 */
function checkOrderOfEvents(job: Job): void {
  const { createdOn, sentOn, orderedOn, schedule, completion, invoice, paidOn } = job;
  if (sentOn) check(sentOn >= createdOn);
  if (orderedOn) check(orderedOn >= (sentOn ?? createdOn));
  if (schedule) check(orderedOn !== null && schedule.date >= orderedOn);
  if (completion) {
    check(orderedOn !== null && schedule !== null && completion.on >= orderedOn);
    check(totalsOf(job).total >= 1);
  }
  if (invoice) {
    check(completion !== null && invoice.issuedOn >= completion.on);
    check(invoice.dueOn >= invoice.issuedOn && invoice.dueOn <= oneYearAfter(invoice.issuedOn));
  }
  if (paidOn) check(invoice !== null && paidOn >= invoice.issuedOn);
}

/** 番号の形と重なりを確かめる。これから付ける番号が、使った番号と重ならないことも見る。 */
function checkNumbers(numbers: string[], next: number, format: (value: number) => string): void {
  check(new Set(numbers).size === numbers.length);
  for (const no of numbers) {
    const value = Number(no.replace(/^\D+/, ''));
    check(Number.isSafeInteger(value) && value >= 1 && value < next && format(value) === no);
  }
}

function readAppData(value: unknown): AppData {
  const fields = readObject(value);
  check(fields.schemaVersion === 1);
  check(typeof fields.touched === 'boolean');
  const data: AppData = {
    schemaVersion: 1,
    revision: readInteger(fields.revision, 0),
    baseDate: readDate(fields.baseDate),
    touched: fields.touched,
    nextCustomerNo: readInteger(fields.nextCustomerNo, 1),
    nextJobNo: readInteger(fields.nextJobNo, 1),
    nextInvoiceNo: readInteger(fields.nextInvoiceNo, 1),
    customers: readList(fields.customers, LIMITS.customers, readCustomer),
    jobs: readList(fields.jobs, LIMITS.jobs, readJob),
  };

  const { customers, jobs } = data;
  const customerIds = customers.map((customer) => customer.id);
  checkNumbers(customerIds, data.nextCustomerNo, customerIdOf);
  checkNumbers(jobs.map((job) => job.id), data.nextJobNo, jobIdOf);
  checkNumbers(jobs.map((job) => job.no), data.nextJobNo, jobNo);
  checkNumbers(
    jobs.flatMap((job) => (job.invoice ? [job.invoice.no] : [])),
    data.nextInvoiceNo,
    invoiceNo,
  );
  check(jobs.every((job) => customerIds.includes(job.customerId)));
  return data;
}

/** 保存されていた文字を読む。使えないデータは null。 */
export function parseStoredData(text: string): AppData | null {
  try {
    return readAppData(JSON.parse(text));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof InvalidData) return null;
    throw error;
  }
}
