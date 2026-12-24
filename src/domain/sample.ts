import { TAX_RATE_PERCENT } from './constants';
import { addDays, endOfNextMonth } from './date';
import { customerIdOf, invoiceNo, jobIdOf, jobNo } from './numbering';
import type { AppData, Customer, EstimateLine, IsoDate, Job } from './types';

const CUSTOMER_NAMES = [
  'ホシナギ歯科医院',
  'ミナモリ食堂',
  'トウカゼ保育園',
  'カゼノネ不動産管理',
  'ユメトビ美容室',
  'アオツムギ整骨院',
  'ハルノワキ学習塾',
  '見本 花子',
] as const;

const PRICE_LIST = {
  wall: ['エアコン清掃（壁掛け）', 12_000],
  ceiling: ['エアコン清掃（天井型）', 28_000],
  inspection: ['設備点検', 18_000],
  outdoor: ['室外機清掃', 6_000],
  filter: ['フィルター交換', 2_450],
  travel: ['出張費', 3_500],
} as const;

type Item = keyof typeof PRICE_LIST;

/** 日付は、今日を0とした日数で書く。いつ開いても、ホームの枠が埋まって見える。 */
interface SampleJob {
  customer: (typeof CUSTOMER_NAMES)[number];
  title: string;
  items: Partial<Record<Item, number>>;
  created: number;
  sent?: number;
  ordered?: number;
  work?: { day: number; staffId: string; start?: string; end?: string; done?: true };
  invoiced?: number;
  paid?: number;
}

const SAMPLE_JOBS: SampleJob[] = [
  {
    customer: 'ハルノワキ学習塾',
    title: '教室のエアコン清掃',
    items: { wall: 2, outdoor: 2 },
    created: -95,
    sent: -94,
    ordered: -90,
    work: { day: -82, staffId: 'sato', done: true },
    invoiced: -80,
    paid: -30,
  },
  {
    // 請求の翌月末は、請求日から最長でも61日。いつ開いても期限切れになる。
    customer: 'カゼノネ不動産管理',
    title: '共用部のエアコン清掃',
    items: { ceiling: 3, travel: 1 },
    created: -85,
    sent: -84,
    ordered: -80,
    work: { day: -72, staffId: 'suzuki', done: true },
    invoiced: -70,
  },
  {
    customer: 'ユメトビ美容室',
    title: '設備点検',
    items: { inspection: 1, filter: 1 },
    created: -65,
    sent: -64,
    ordered: -60,
    work: { day: -52, staffId: 'takahashi', done: true },
    invoiced: -50,
    paid: -15,
  },
  {
    // 請求の翌月末は、請求日から最短でも28日。いつ開いても期限前になる。
    customer: 'トウカゼ保育園',
    title: '設備点検',
    items: { inspection: 1, travel: 1 },
    created: -35,
    sent: -34,
    ordered: -30,
    work: { day: -22, staffId: 'sato', done: true },
    invoiced: -20,
  },
  {
    customer: 'ミナモリ食堂',
    title: '室外機の清掃',
    items: { outdoor: 2, travel: 1 },
    created: -20,
    sent: -19,
    ordered: -16,
    work: { day: -9, staffId: 'suzuki', done: true },
  },
  {
    customer: 'カゼノネ不動産管理',
    title: '共用部の設備点検',
    items: { inspection: 2 },
    created: -13,
    sent: -12,
  },
  {
    customer: 'ホシナギ歯科医院',
    title: '設備点検',
    items: { inspection: 1, filter: 3 },
    created: -12,
    sent: -11,
    ordered: -8,
    work: { day: -1, staffId: 'takahashi', done: true },
  },
  {
    customer: 'カゼノネ不動産管理',
    title: '空室のエアコン清掃',
    items: { wall: 3 },
    created: -10,
    sent: -9,
    ordered: -5,
    work: { day: 3, staffId: 'takahashi' },
  },
  {
    customer: 'ハルノワキ学習塾',
    title: '自習室のエアコン清掃',
    items: { wall: 4, travel: 1 },
    created: -9,
    sent: -8,
    ordered: -4,
    work: { day: 1, staffId: 'sato' },
  },
  {
    customer: 'トウカゼ保育園',
    title: '保育室のエアコン清掃',
    items: { wall: 5, outdoor: 5 },
    created: -7,
    sent: -6,
  },
  {
    customer: 'ユメトビ美容室',
    title: '店内のエアコン清掃',
    items: { ceiling: 1, filter: 1 },
    created: -6,
    sent: -5,
    ordered: -3,
    work: { day: 0, staffId: 'sato', start: '09:00', end: '11:00' },
  },
  {
    customer: 'アオツムギ整骨院',
    title: '施術室のエアコン清掃',
    items: { wall: 2, travel: 1 },
    created: -5,
    sent: -4,
    ordered: -2,
    work: { day: 0, staffId: 'suzuki', start: '13:00', end: '15:00' },
  },
  {
    customer: '見本 花子',
    title: '自宅のエアコン清掃',
    items: { wall: 1, filter: 1 },
    created: -4,
    sent: -3,
    ordered: -1,
  },
  {
    customer: 'ミナモリ食堂',
    title: '厨房まわりのエアコン清掃',
    items: { ceiling: 2, travel: 1 },
    created: -3,
    sent: -2,
  },
  {
    customer: 'ホシナギ歯科医院',
    title: '院内のエアコン清掃',
    items: { wall: 3, travel: 1 },
    created: -1,
  },
];

function sampleCustomers(): Customer[] {
  return CUSTOMER_NAMES.map((name, index) => ({
    id: customerIdOf(index + 1),
    name,
    honorific: name === '見本 花子' ? '様' : '御中',
    contact: 'ご担当者',
    // 電話と住所は、実在しない形にする。
    phone: `000-0000-${String(index + 1).padStart(4, '0')}`,
    address: `見本県見本市そら町1-${index + 1}`,
    note: '',
  }));
}

function sampleLines(items: SampleJob['items']): EstimateLine[] {
  return (Object.entries(items) as [Item, number][]).map(([item, quantity], index) => {
    const [name, unitPrice] = PRICE_LIST[item];
    return { id: `l${index + 1}`, name, quantity, unitPrice };
  });
}

/** 初めて開いたときに入っている見本。`revision` は、保存のときに決まる。 */
export function createSampleData(today: IsoDate): AppData {
  const day = (offset: number) => addDays(today, offset);
  const dayOrNull = (offset: number | undefined) => (offset === undefined ? null : day(offset));
  const customers = sampleCustomers();
  let nextInvoiceNo = 1;

  const jobs = SAMPLE_JOBS.map((sample, index): Job => {
    const customer = customers[CUSTOMER_NAMES.indexOf(sample.customer)]!;
    const { work, invoiced } = sample;
    const { name, honorific, address } = customer;
    return {
      id: jobIdOf(index + 1),
      no: jobNo(index + 1),
      customerId: customer.id,
      title: sample.title,
      note: '',
      createdOn: day(sample.created),
      taxRatePercent: TAX_RATE_PERCENT,
      lines: sampleLines(sample.items),
      sentOn: dayOrNull(sample.sent),
      orderedOn: dayOrNull(sample.ordered),
      schedule: work
        ? {
            date: day(work.day),
            start: work.start ?? '10:00',
            end: work.end ?? '12:00',
            staffId: work.staffId,
          }
        : null,
      completion: work?.done
        ? { on: day(work.day), billTo: { name, honorific, address } }
        : null,
      invoice:
        invoiced === undefined
          ? null
          : {
              no: invoiceNo(nextInvoiceNo++),
              issuedOn: day(invoiced),
              dueOn: endOfNextMonth(day(invoiced)),
            },
      paidOn: dayOrNull(sample.paid),
    };
  });

  return {
    schemaVersion: 1,
    revision: 0,
    baseDate: today,
    touched: false,
    nextCustomerNo: customers.length + 1,
    nextJobNo: jobs.length + 1,
    nextInvoiceNo,
    customers,
    jobs,
  };
}
