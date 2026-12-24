import { expect, test } from 'vitest';
import { csvCell, csvFileName, jobsToCsv } from '../src/domain/csv';
import { updateCustomer } from '../src/domain/customers';
import { createJob } from '../src/domain/jobs';
import { TODAY, jobInput, sampleData, valueOf } from './helpers';

test.each([
  ['=1+1', `"'=1+1"`],
  ['+1', `"'+1"`],
  ['-1', `"'-1"`],
  ['@SUM(A1)', `"'@SUM(A1)"`],
  ['＝1+1', `"'＝1+1"`],
  ['＋1', `"'＋1"`],
  ['－1', `"'－1"`],
  ['−1', `"'−1"`],
  ['＠SUM(A1)', `"'＠SUM(A1)"`],
  [' =1+1', `"' =1+1"`],
  ['\t1', `"'\t1"`],
  ['\r1', `"'\r1"`],
  ['a"b,c', '"a""b,c"'],
  ['1-1', '"1-1"'],
  ['', '""'],
])('X02 「%s」を、式として動かない値にする', (value, cell) => {
  expect(csvCell(value)).toBe(cell);
});

test('X02 金額は、桁区切りも記号も付けない', () => {
  expect(csvCell(219_779_978_022)).toBe('"219779978022"');
  expect(csvCell(-1)).toBe('"-1"');
});

test('X03 BOM・CRLF・16列で、全案件を番号順に書き出す', () => {
  const csv = jobsToCsv(sampleData());
  expect(csv.startsWith('\uFEFF"案件番号","取引先"')).toBe(true);
  expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);

  const rows = csv.slice(1).trimEnd().split('\r\n');
  expect(rows).toHaveLength(16);
  expect(rows.every((row) => row.split('","').length === 16)).toBe(true);
  expect(rows[1]).toBe(
    '"A-0001","ハルノワキ学習塾","教室のエアコン清掃","入金済み","36000","3600","39600",' +
      '"2026-10-13","2026-10-17","2026-10-25","佐藤","2026-10-25","S-0001","2026-10-27",' +
      '"2026-11-30","2026-12-16"',
  );
  expect(rows[15]).toBe(
    '"A-0015","ホシナギ歯科医院","院内のエアコン清掃","見積中","39500","3950","43450",' +
      '"","","","","","","","",""',
  );
});

test('X03 作業済み以降は書類の宛名、それより前は今の取引先名', () => {
  const { id, ...customer } = sampleData().customers[0]!;
  const data = valueOf(updateCustomer(sampleData(), id, { ...customer, name: '新しい名前' }));
  const rows = jobsToCsv(data).split('\r\n');
  expect(rows[7]).toContain('"A-0007","ホシナギ歯科医院"');
  expect(rows[15]).toContain('"A-0015","新しい名前"');
});

test('X02 入力した式も、書き出すと文字になる', () => {
  const { data } = valueOf(
    createJob(sampleData(), jobInput({ title: '=HYPERLINK("https://example.invalid")' }), TODAY),
  );
  expect(jobsToCsv(data)).toContain(`"'=HYPERLINK(""https://example.invalid"")"`);
});

test('X03 ファイル名に日付が入る', () => {
  expect(csvFileName(TODAY)).toBe('制作サンプル_案件一覧_2027-01-15.csv');
});
