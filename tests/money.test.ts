import { describe, expect, test } from 'vitest';
import { calculateTotals, formatYen, type PricedLine } from '../src/domain/money';

const line = (quantity: number, unitPrice: number): PricedLine => ({ quantity, unitPrice });

describe('C01 小計・消費税・合計', () => {
  test.each<[string, PricedLine[], number, number, number]>([
    ['ふつうの見積', [line(3, 12_000), line(1, 3_500)], 39_500, 3_950, 43_450],
    ['端数が0.5円', [line(1, 3_333), line(2, 1_111)], 5_555, 555, 6_110],
    ['明細ごとには切り捨てない', Array(3).fill(line(1, 1_005)), 3_015, 301, 3_316],
    ['端数が0.9円', [line(1, 9)], 9, 0, 9],
    ['端数が0.4円', [line(1, 23_894)], 23_894, 2_389, 26_283],
    ['0円の行がある', [line(1, 0), line(1, 10)], 10, 1, 11],
    ['1行の上限', [line(999, 9_999_999)], 9_989_999_001, 998_999_900, 10_988_998_901],
    [
      '全体の上限',
      Array(20).fill(line(999, 9_999_999)),
      199_799_980_020,
      19_979_998_002,
      219_779_978_022,
    ],
  ])('C01 %s', (_, lines, subtotal, tax, total) => {
    expect(calculateTotals(lines, 10)).toEqual({ subtotal, tax, total });
  });

  test('C01 金額は桁を区切って見せる', () => {
    expect(formatYen(219_779_978_022)).toBe('219,779,978,022円');
  });
});
