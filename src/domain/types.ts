/** `YYYY-MM-DD` */
export type IsoDate = string;
/** `HH:mm` */
export type TimeOfDay = string;

export type Honorific = '御中' | '様';

export interface Customer {
  id: string;
  name: string;
  honorific: Honorific;
  contact: string;
  phone: string;
  address: string;
  note: string;
}

export interface EstimateLine {
  id: string;
  name: string;
  quantity: number;
  /** 税抜・円 */
  unitPrice: number;
}

export interface Schedule {
  date: IsoDate;
  start: TimeOfDay;
  end: TimeOfDay;
  staffId: string;
}

export type BillTo = Pick<Customer, 'name' | 'honorific' | 'address'>;

export interface Completion {
  on: IsoDate;
  /** あとで取引先を直しても書類が変わらないように、完了したときの宛名を写しておく。 */
  billTo: BillTo;
}

export interface Invoice {
  no: string;
  issuedOn: IsoDate;
  dueOn: IsoDate;
}

export interface Job {
  id: string;
  no: string;
  customerId: string;
  title: string;
  /** 社内用。書類には出さない。 */
  note: string;
  createdOn: IsoDate;
  taxRatePercent: number;
  lines: EstimateLine[];
  sentOn: IsoDate | null;
  orderedOn: IsoDate | null;
  schedule: Schedule | null;
  completion: Completion | null;
  invoice: Invoice | null;
  paidOn: IsoDate | null;
}

export interface AppData {
  schemaVersion: 1;
  /** 保存のたびに1つ増える。ほかのタブとの行き違いを見つけるのに使う。 */
  revision: number;
  /** 見本の日付の基準にした日 */
  baseDate: IsoDate;
  /** 見る人が内容を変えたか。変えるまでは、見本の日付を毎日合わせ直す。 */
  touched: boolean;
  nextCustomerNo: number;
  nextJobNo: number;
  nextInvoiceNo: number;
  customers: Customer[];
  jobs: Job[];
}

export interface FieldError {
  /** 入力欄の名前。明細は `lines.0.quantity` の形。欄に結び付かないものは `form`。 */
  field: string;
  message: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; errors: FieldError[] };
