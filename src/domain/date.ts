import type { IsoDate, TimeOfDay } from './types';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

// 日付の計算は、時差と夏時間のない UTC の上だけで行う。
// 端末の時刻を UTC に直して日付を取ると、日本では朝9時まで前日になる。
function toUtc(date: IsoDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function fromUtc(time: number): IsoDate {
  return new Date(time).toISOString().slice(0, 10);
}

function partsOf(date: IsoDate): { year: number; month: number; day: number } {
  const [year = 0, month = 0, day = 0] = date.split('-').map(Number);
  return { year, month, day };
}

/** 見る人の端末の日付 */
export function todayOf(now: Date): IsoDate {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = toUtc(value);
  return !Number.isNaN(time) && fromUtc(time) === value;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtc(toUtc(date) + days * DAY_IN_MS);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return (toUtc(to) - toUtc(from)) / DAY_IN_MS;
}

export function endOfNextMonth(date: IsoDate): IsoDate {
  const { year, month } = partsOf(date);
  // Date.UTC の月は0から数え、日の0は前の月の末日になる。
  return fromUtc(Date.UTC(year, month + 1, 0));
}

/** 1年後の同じ日。2月29日の1年後は2月28日。 */
export function oneYearAfter(date: IsoDate): IsoDate {
  const { year, month, day } = partsOf(date);
  const lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
  return fromUtc(Date.UTC(year + 1, month - 1, Math.min(day, lastDay)));
}

export function laterOf(a: IsoDate, b: IsoDate): IsoDate {
  return a > b ? a : b;
}

/** 書類の日付。いつも年を付ける。 */
export function formatLongDate(date: IsoDate): string {
  const { year, month, day } = partsOf(date);
  return `${year}年${month}月${day}日`;
}

/** 画面の日付。年が今日と違うときだけ年を付ける。 */
export function formatDate(date: IsoDate, today: IsoDate): string {
  const { year, month, day } = partsOf(date);
  return year === partsOf(today).year ? `${month}月${day}日` : formatLongDate(date);
}

function weekdayOf(date: IsoDate): number {
  return new Date(toUtc(date)).getUTCDay();
}

/** `12月24日（木）` */
export function formatDateWithWeekday(date: IsoDate, today: IsoDate): string {
  return `${formatDate(date, today)}（${'日月火水木金土'[weekdayOf(date)]}）`;
}

/** その日を含む週の、月曜日 */
export function mondayOf(date: IsoDate): IsoDate {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export function isQuarterHour(time: TimeOfDay): boolean {
  return /^([01]\d|2[0-3]):(00|15|30|45)$/.test(time);
}

export function isTimeOfDay(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/** `09:00`・`11:00` → `9:00〜11:00` */
export function formatTimeRange(start: TimeOfDay, end: TimeOfDay): string {
  return `${start.replace(/^0/, '')}〜${end.replace(/^0/, '')}`;
}
