import { describe, expect, test } from 'vitest';
import { createCustomer, hasSameName, searchCustomers } from '../src/domain/customers';
import { createJob, type LineInput } from '../src/domain/jobs';
import { cleanMultiLine, cleanSingleLine, countCharacters } from '../src/domain/text';
import { TODAY, jobInput, messagesOf, sampleData, valueOf } from './helpers';

const QUANTITY = '数量は1〜999の整数で入力してください';
const UNIT_PRICE = '単価は0〜9,999,999円の整数で入力してください';

function saveLine(changes: Partial<LineInput>) {
  const line = { name: '清掃', quantity: '1', unitPrice: '1000', ...changes };
  return createJob(sampleData(), jobInput({ lines: [line] }), TODAY);
}

const newCustomer = {
  name: 'テスト商店',
  honorific: '御中',
  contact: '',
  phone: '',
  address: '',
  note: '',
} as const;

describe('C02 数字の入力', () => {
  test.each([
    ['1', 1],
    ['999', 999],
    ['３', 3],
    [' 12 ', 12],
  ])('C02 数量「%s」は通る', (quantity, expected) => {
    const { data } = valueOf(saveLine({ quantity }));
    expect(data.jobs.at(-1)?.lines[0]?.quantity).toBe(expected);
  });

  test.each(['', '0', '1000', '1.5', '-1', '1e3', '0x10', '1,2', '三', 'Infinity'])(
    'C02 数量「%s」は断る',
    (quantity) => {
      expect(messagesOf(saveLine({ quantity }))).toEqual([QUANTITY]);
    },
  );

  test.each([
    ['0', 0],
    ['9999999', 9_999_999],
    ['9,999,999', 9_999_999],
    ['１２，０００', 12_000],
  ])('C02 単価「%s」は通る', (unitPrice, expected) => {
    const { data } = valueOf(saveLine({ unitPrice }));
    expect(data.jobs.at(-1)?.lines[0]?.unitPrice).toBe(expected);
  });

  test.each(['', '10000000', '10,000,000', '-1', '1.5', '1e3', '9'.repeat(400)])(
    'C02 単価「%s」は断る',
    (unitPrice) => {
      expect(messagesOf(saveLine({ unitPrice }))).toEqual([UNIT_PRICE]);
    },
  );
});

describe('文字の入力', () => {
  test('L03 空の欄は、画面の並び順で全部知らせる', () => {
    const input = jobInput({
      customerId: '',
      title: ' ',
      lines: [{ name: '\u200b', quantity: '', unitPrice: '' }],
    });
    const result = createJob(sampleData(), input, TODAY);
    expect(result).toEqual({
      ok: false,
      errors: [
        { field: 'customerId', message: '取引先を選んでください' },
        { field: 'title', message: '件名を入力してください' },
        { field: 'lines.0.name', message: '品名を入力してください' },
        { field: 'lines.0.quantity', message: QUANTITY },
        { field: 'lines.0.unitPrice', message: UNIT_PRICE },
      ],
    });
  });

  test('L03 上限の文字数は通り、1文字でも長いと断る', () => {
    const data = sampleData();
    expect(messagesOf(createCustomer(data, { ...newCustomer, name: 'あ'.repeat(60) }))).toEqual([]);
    expect(messagesOf(createCustomer(data, { ...newCustomer, name: 'あ'.repeat(61) }))).toEqual([
      '名前は60文字までで入力してください',
    ]);
    expect(messagesOf(createCustomer(data, { ...newCustomer, name: '' }))).toEqual([
      '名前を入力してください',
    ]);
    expect(messagesOf(createJob(data, jobInput({ title: 'あ'.repeat(61) }), TODAY))).toEqual([
      '件名は60文字までで入力してください',
    ]);
  });

  test('L03 絵文字も見た目の1文字を1と数える', () => {
    expect(countCharacters('👨‍👩‍👧')).toBe(1);
    const name = '👨‍👩‍👧'.repeat(60);
    expect(messagesOf(createCustomer(sampleData(), { ...newCustomer, name }))).toEqual([]);
  });

  test('X01 改行・制御文字・文字の向きを変える記号を整える', () => {
    expect(cleanSingleLine(' 清掃\r\n点検\t\u0000\u202e交換\u2066 ')).toBe('清掃 点検 交換');
    expect(cleanMultiLine(' 1行目\r\n2行目\t続き\u0007\u202e ')).toBe('1行目\n2行目 続き');
  });

  test('X01 HTMLに見える文字は、変えずにそのまま持つ', () => {
    const title = '<img src=x onerror=alert(1)>';
    const { data } = valueOf(createJob(sampleData(), jobInput({ title }), TODAY));
    expect(data.jobs.at(-1)?.title).toBe(title);
  });
});

describe('取引先', () => {
  test('L01 全角と半角・大文字と小文字が違っても見つかる', () => {
    const { data } = valueOf(
      createCustomer(sampleData(), { ...newCustomer, name: 'ＡＢＣカフェ', contact: 'ﾃｽﾄ係' }),
    );
    const found = (query: string) => searchCustomers(data, query).map(({ name }) => name);
    expect(found(' abcｶﾌｪ ')).toEqual(['ＡＢＣカフェ']);
    expect(found('テスト')).toEqual(['ＡＢＣカフェ']);
    expect(found('')).toHaveLength(9);
    expect(found('ない名前')).toEqual([]);
  });

  test('L01 同じ名前は知らせるが、登録は止めない', () => {
    const data = sampleData();
    expect(hasSameName(data, ' ミナモリ食堂 ')).toBe(true);
    expect(hasSameName(data, 'ミナモリ食堂', 'c2')).toBe(false);
    expect(hasSameName(data, '')).toBe(false);
    expect(createCustomer(data, { ...newCustomer, name: 'ミナモリ食堂' }).ok).toBe(true);
  });

  test('P10 取引先は100件、案件は200件まで', () => {
    const limit = 'このデモで登録できるのは案件200件・取引先100件までです';
    let data = sampleData();
    while (data.customers.length < 100) data = valueOf(createCustomer(data, newCustomer)).data;
    while (data.jobs.length < 200) data = valueOf(createJob(data, jobInput(), TODAY)).data;
    expect(messagesOf(createCustomer(data, newCustomer))).toEqual([limit]);
    expect(messagesOf(createJob(data, jobInput(), TODAY))).toEqual([limit]);
  });
});
