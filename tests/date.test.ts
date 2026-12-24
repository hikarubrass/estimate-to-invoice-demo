import { afterEach, describe, expect, test } from 'vitest';
import {
  addDays,
  daysBetween,
  endOfNextMonth,
  formatDate,
  formatDateWithWeekday,
  formatLongDate,
  isIsoDate,
  mondayOf,
  oneYearAfter,
  todayOf,
} from '../src/domain/date';

const originalTimeZone = process.env.TZ;

afterEach(() => {
  process.env.TZ = originalTimeZone;
});

test.each([
  ['2026-12-10', '2027-01-31'],
  ['2027-01-31', '2027-02-28'],
  ['2028-01-31', '2028-02-29'],
  ['2026-12-31', '2027-01-31'],
  ['2026-11-30', '2026-12-31'],
])('C03 請求日 %s の支払期限は、翌月末の %s', (issuedOn, dueOn) => {
  expect(endOfNextMonth(issuedOn)).toBe(dueOn);
});

describe('C04 今日の日付', () => {
  test.each(['Asia/Tokyo', 'America/Los_Angeles'])('C04 %s の 0:05 と 23:55', (timeZone) => {
    process.env.TZ = timeZone;
    for (const [year, month, day] of [
      [2026, 12, 31],
      [2027, 1, 1],
      [2028, 2, 29],
    ] as const) {
      const expected = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      expect(todayOf(new Date(year, month - 1, day, 0, 5))).toBe(expected);
      expect(todayOf(new Date(year, month - 1, day, 23, 55))).toBe(expected);
    }
  });

  test('C04 同じ瞬間でも、端末の場所で日付が変わる', () => {
    const now = new Date('2027-01-14T15:05:00Z');
    process.env.TZ = 'Asia/Tokyo';
    expect(todayOf(now)).toBe('2027-01-15');
    process.env.TZ = 'America/Los_Angeles';
    expect(todayOf(now)).toBe('2027-01-14');
  });

  test('C04 夏時間が始まる日をまたいでも、日数がずれない', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(addDays('2027-03-13', 2)).toBe('2027-03-15');
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2);
  });
});

test('L09 書類はいつも年つき、画面は今日と年が違うときだけ年つき', () => {
  expect(formatLongDate('2027-01-31')).toBe('2027年1月31日');
  expect(formatDate('2027-01-31', '2026-12-24')).toBe('2027年1月31日');
  expect(formatDate('2027-01-31', '2027-01-15')).toBe('1月31日');
  expect(formatDate('2026-12-24', '2027-01-15')).toBe('2026年12月24日');
});

test('J08 1年後は同じ日。2月29日の1年後は2月28日', () => {
  expect(oneYearAfter('2027-01-15')).toBe('2028-01-15');
  expect(oneYearAfter('2028-02-29')).toBe('2029-02-28');
});

test('J08 ない日付や違う形は、日付として扱わない', () => {
  expect(isIsoDate('2028-02-29')).toBe(true);
  for (const value of ['', '2027-02-29', '2027-13-01', '2027-1-1', '12027-01-01', 'abc']) {
    expect(isIsoDate(value)).toBe(false);
  }
});

test('L06 週は月曜始まり', () => {
  expect(formatDateWithWeekday('2027-01-15', '2027-01-15')).toBe('1月15日（金）');
  expect(mondayOf('2027-01-15')).toBe('2027-01-11');
  expect(mondayOf('2027-01-11')).toBe('2027-01-11');
  expect(mondayOf('2027-01-17')).toBe('2027-01-11');
  expect(mondayOf('2027-01-01')).toBe('2026-12-28');
});
