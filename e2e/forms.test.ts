import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { focusedText, noticesOf, openPage, pathOf, press, readStored } from './browser';

const errorsOf = (page: Page) => page.locator('.err').filter({ visible: true }).allInnerTexts();
const rowsOf = (page: Page) => page.locator('.row').count();

test('L01 取引先を登録・編集し、全角と半角の違いがあっても見つける', async () => {
  const page = await openPage('/customers');
  await page.getByRole('link', { name: '取引先を登録' }).click();
  await page.getByLabel('名前').fill('テスト商店');
  await page.getByLabel('担当者').fill('ＡＢＣ係');
  await press(page, '取引先を登録');
  await expect.poll(() => pathOf(page)).toBe('/customers');
  expect(await rowsOf(page)).toBe(9);

  const search = page.getByLabel('名前・担当者で検索');
  await search.fill(' abc ');
  expect(await page.locator('.row').allInnerTexts()).toEqual(['テスト商店\nＡＢＣ係']);
  await page.getByRole('link', { name: 'テスト商店' }).click();
  await page.getByLabel('名前').fill('テスト工房');
  await press(page, '変更を保存');
  await search.fill('ﾃｽﾄ工房');
  expect(await rowsOf(page)).toBe(1);

  await search.fill('ない名前');
  expect(await page.locator('.none').innerText()).toContain(
    '「ない名前」に合う取引先はありません',
  );
  await press(page, '検索を消す');
  expect(await rowsOf(page)).toBe(9);
});

test('L01 同じ名前の取引先は、知らせるが止めない', async () => {
  const page = await openPage('/customers/new');
  await page.getByLabel('名前').fill('ミナモリ食堂');
  expect(await page.locator('form .note').innerText()).toBe('同じ名前の取引先があります');
  await press(page, '取引先を登録');
  await expect.poll(() => rowsOf(page)).toBe(9);
});

test('L02 案件を5つの状態で絞り込み、検索する', async () => {
  const page = await openPage('/jobs');
  for (const [label, count] of [
    ['見積中', 4],
    ['受注', 5],
    ['作業済み', 2],
    ['請求済み', 2],
    ['入金済み', 2],
  ] as const) {
    await press(page, `${label} ${count}件`);
    expect(await rowsOf(page)).toBe(count);
    expect(await page.locator('[aria-pressed=true]').innerText()).toContain(label);
  }
  await page.getByLabel('番号・件名・取引先名で検索').fill('ない案件');
  expect(await page.locator('.none').innerText()).toContain('条件に合う案件はありません');
  await press(page, '条件を消す');
  expect(await rowsOf(page)).toBe(15);
  expect(pathOf(page)).toBe('/jobs');
});

describe('L03 まちがいの知らせ', () => {
  test('L03 取引先と見積', async () => {
    const customer = await openPage('/customers/new', { width: 360 });
    await press(customer, '取引先を登録');
    expect(await errorsOf(customer)).toEqual(['名前を入力してください']);
    expect(await focusedText(customer)).toBe('f-name');
    await customer.getByLabel('名前').fill('あ'.repeat(61));
    await customer.getByLabel('電話').fill('0'.repeat(21));
    await press(customer, '取引先を登録');
    expect(await errorsOf(customer)).toEqual([
      '名前は60文字までで入力してください',
      '電話は20文字までで入力してください',
    ]);
    expect(await customer.getByLabel('電話').inputValue()).toHaveLength(21);

    const estimate = await openPage('/jobs/new', { width: 360 });
    await estimate.getByLabel(/^件名\s*必須/).fill('');
    await estimate.getByLabel('明細1の数量').fill('1.5');
    await estimate.getByLabel('明細1の品名').fill('あ'.repeat(41));
    await press(estimate, '見積を保存');
    expect(await errorsOf(estimate)).toEqual([
      '取引先を選んでください',
      '件名を入力してください',
      '品名は40文字までで入力してください',
      '数量は1〜999の整数で入力してください',
    ]);
    expect(await focusedText(estimate)).toBe('f-customerId');
    expect(await estimate.locator('.line .amt').innerText()).toContain('−');

    const quantity = estimate.getByLabel('明細1の数量');
    const errorId = await quantity.getAttribute('aria-describedby');
    expect(await estimate.locator(`[id="${errorId}"]`).innerText()).toContain('数量は');
  });

  test.each([
    [
      'j13',
      '予定を決める',
      ['日付', '始まり', '終わり'],
      [
        '予定日を入力してください',
        '始まりの時間を入力してください',
        '終わりの時間を入力してください',
        '担当者を選んでください',
      ],
    ],
    ['j11', '作業済みにする', ['完了日'], ['完了日を入力してください']],
    [
      'j5',
      '請求書を作る',
      ['請求日', '支払期限'],
      ['請求日を入力してください', '支払期限を入力してください'],
    ],
    ['j4', '入金済みにする', ['入金日'], ['入金日を入力してください']],
  ])('L03 %s の「%s」の窓', async (id, label, fields, messages) => {
    const page = await openPage(`/jobs/${id}`, { width: 360 });
    await press(page, label);
    for (const field of fields) await page.locator('dialog').getByLabel(field).fill('');
    await press(page, label);
    expect(await errorsOf(page)).toEqual(messages);
    expect(await page.locator('dialog').isVisible()).toBe(true);
    const first = page.locator('dialog').getByLabel(fields[0]!);
    expect(await first.evaluate((input) => input === document.activeElement)).toBe(true);
  });
});

test('L04 U06 明細は1〜20行。フォーカスは次に使う所へ移る', async () => {
  const page = await openPage('/jobs/new');
  const total = page.locator('.side .g .num');
  const removeOnly = page.getByRole('button', { name: '明細1を削除（最後の1行は消せません）' });
  expect(await removeOnly.isDisabled()).toBe(true);

  for (let line = 2; line <= 20; line += 1) {
    await press(page, '明細を追加');
    expect(await focusedText(page)).toBe(`f-lines-${line - 1}-name`);
    await page.getByLabel(`明細${line}の単価`).fill('100');
  }
  expect(await total.innerText()).toBe('15,290円');
  expect(await page.getByRole('button', { name: '明細を追加' }).isDisabled()).toBe(true);

  await press(page, '明細1を削除');
  expect(await focusedText(page)).toBe('明細1を削除');
  expect(await total.innerText()).toBe('2,090円');
  await press(page, '明細19を削除');
  expect(await focusedText(page)).toBe('add-line');
  while ((await page.locator('.line').count()) > 1) await press(page, '明細1を削除');
  expect(await focusedText(page)).toBe('add-line');
});

test('L04 まちがいのある行を消すと、後ろの行のまちがいは番号ごとずれる', async () => {
  const page = await openPage('/jobs/new');
  await press(page, '明細を追加');
  await press(page, '明細を追加');
  await page.getByLabel('明細3の品名').fill('点検');
  await press(page, '見積を保存');
  await press(page, '明細2を削除');
  expect(await page.getByLabel('明細2の単価').getAttribute('aria-invalid')).toBe('true');
  expect(await page.getByLabel('明細2の品名').getAttribute('aria-invalid')).toBeNull();
});

describe('L05 書きかけで離れる', () => {
  const question = '保存していない入力があります。このまま移動しますか？';

  test('L05 リンクとブラウザの戻る', async () => {
    const page = await openPage('/home');
    await page.getByRole('link', { name: '見積を作る' }).click();
    const title = page.getByLabel(/^件名\s*必須/);
    await title.fill('書きかけ');
    const dialog = page.locator('dialog');

    const attempts = [
      () => page.getByRole('link', { name: '取引先', exact: true }).click(),
      () => page.goBack(),
    ];
    for (const leave of attempts) {
      await leave();
      await dialog.waitFor();
      expect(await dialog.locator('h2').innerText()).toBe(question);
      await press(page, 'やめる');
      await dialog.waitFor({ state: 'detached' });
      expect(pathOf(page)).toBe('/jobs/new');
      expect(await title.inputValue()).toBe('書きかけ');
    }

    await page.goBack();
    await press(page, '移動する');
    await expect.poll(() => pathOf(page)).toBe('/home');
    await page.goForward();
    await expect.poll(() => pathOf(page)).toBe('/jobs/new');
    expect(await title.inputValue()).toBe('エアコン清掃');
    await title.fill('もう一度');
    await page.getByRole('link', { name: '取引先', exact: true }).click();
    await press(page, '移動する');
    await expect.poll(() => pathOf(page)).toBe('/customers');
    await page.goBack();
    await expect.poll(() => pathOf(page)).toBe('/jobs/new');
  });

  test('L05 再読み込みでは、ブラウザの標準の確認が出る', async () => {
    const page = await openPage('/jobs/new');
    await page.getByLabel(/^件名\s*必須/).fill('書きかけ');
    const types: string[] = [];
    page.on('dialog', async (dialog) => {
      types.push(dialog.type());
      await dialog.accept();
    });
    await page.reload();
    expect(types).toEqual(['beforeunload']);
    await page.reload();
    expect(types).toHaveLength(1);
  });

  test('L05 変えていなければ、確かめずに移る', async () => {
    const page = await openPage('/jobs/new');
    await page.getByRole('link', { name: '案件', exact: true }).click();
    await expect.poll(() => pathOf(page)).toBe('/jobs');
  });
});

test('L06 作業予定の週を動かす', async () => {
  const page = await openPage('/schedule');
  const days = () => page.locator('.slip h2').allInnerTexts();
  expect((await days())[0]).toBe('1月11日（月）');
  expect(await page.locator('.slip.today').innerText()).toContain('店内のエアコン清掃');
  await press(page, '次の週');
  expect((await days())[0]).toBe('1月18日（月）');
  expect(await page.locator('.slip').first().innerText()).toContain('空室のエアコン清掃');
  await press(page, '今週');
  await press(page, '前の週');
  expect((await days())[6]).toBe('1月10日（日）');
});

test('L07 取引先を選ぶだけで、13,200円の見積ができる', async () => {
  const page = await openPage('/jobs/new');
  await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
  await press(page, '見積を保存');
  await expect.poll(() => page.locator('.next-do .big').innerText()).toBe('13,200円');
});

describe('L08 見積の途中で取引先を登録する', () => {
  async function openFromEstimate() {
    const page = await openPage('/home', { width: 360 });
    await page.getByRole('link', { name: '見積を作る' }).click();
    await press(page, '明細を追加');
    await page.getByLabel('明細2の品名').fill('出張費');
    await page.getByLabel('明細2の単価').fill('3500');
    await page.getByRole('link', { name: '新しい取引先を登録' }).click();
    expect(await noticesOf(page)).toContain('登録すると、書きかけの見積に戻ります');
    return page;
  }

  test('L08 登録すると、その取引先を選んだ見積に戻り、そのまま保存できる', async () => {
    const page = await openFromEstimate();
    await page.getByLabel('名前').fill('テスト商店');
    await press(page, '取引先を登録');
    await expect.poll(() => pathOf(page)).toBe('/jobs/new');
    expect(await page.locator('select option:checked').innerText()).toBe('テスト商店');
    expect(await page.getByLabel('明細2の品名').inputValue()).toBe('出張費');
    await press(page, '見積を保存');
    await expect.poll(() => pathOf(page)).toBe('/jobs/j16');
    expect(await page.locator('.head').innerText()).toContain('テスト商店 御中');
  });

  test('L08 「やめる」と戻るでも、書きかけのまま戻る', async () => {
    const page = await openFromEstimate();
    await press(page, 'やめる');
    await expect.poll(() => pathOf(page)).toBe('/jobs/new');
    expect(await page.getByLabel('明細2の品名').inputValue()).toBe('出張費');
    await page.getByRole('link', { name: '新しい取引先を登録' }).click();
    await page.goBack();
    await expect.poll(() => pathOf(page)).toBe('/jobs/new');
    expect(await page.getByLabel('明細2の品名').inputValue()).toBe('出張費');
  });

  test('L08 ホームへ移るときは確かめる。やめても見積は残る', async () => {
    const page = await openFromEstimate();
    await page.getByRole('link', { name: 'ホーム' }).click();
    await page.locator('dialog').waitFor();
    await press(page, 'やめる');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await press(page, 'やめる');
    await expect.poll(() => pathOf(page)).toBe('/jobs/new');
    expect(await page.getByLabel('明細2の品名').inputValue()).toBe('出張費');
  });
});

test.each([
  ['2026-12-24', '12月24日（木）', '支払期限 2027年1月31日', '2027年1月31日'],
  ['2027-01-15', '1月15日（金）', '支払期限 1月31日', '2027年1月31日'],
])('L09 今日が %s のときの日付', async (today, heading, due, onSheet) => {
  const page = await openPage('/home', { today });
  expect(await page.locator('.head').innerText()).toContain(heading);
  expect(await page.locator('main').innerText()).toContain(due);
  await page.getByRole('link', { name: /設備点検.*支払期限/s }).click();
  expect(await page.locator('.next-do').innerText()).toContain(due.replace(' ', 'は'));
  await page.locator('.next-do').getByRole('link', { name: '請求書を見る' }).click();
  expect(await page.locator('.sheet').innerText()).toContain(onSheet);
});

test('P10 上限の件数でも動き、201件目は断る', async () => {
  const seed = await openPage('/home');
  const data = await readStored(seed);
  const [job] = data.jobs.slice(-1);
  data.touched = true;
  for (let no = 16; no <= 200; no += 1) {
    data.jobs.push({ ...job!, id: `j${no}`, no: `A-${String(no).padStart(4, '0')}` });
  }
  data.nextJobNo = 201;
  for (let no = 9; no <= 100; no += 1) data.customers.push({ ...data.customers[0]!, id: `c${no}` });
  data.nextCustomerNo = 101;

  const page = await openPage('/jobs', { stored: JSON.stringify(data) });
  expect(await rowsOf(page)).toBe(200);
  const startedAt = performance.now();
  await page.getByLabel('番号・件名・取引先名で検索').fill('A-0150');
  await expect.poll(() => rowsOf(page)).toBe(1);
  expect(performance.now() - startedAt).toBeLessThan(2_000);

  const limit = 'このデモで登録できるのは案件200件・取引先100件までです';
  await page.getByRole('link', { name: '見積を作る' }).click();
  await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
  await press(page, '見積を保存');
  await expect.poll(() => noticesOf(page)).toContain(limit);
  const customer = await openPage('/customers/new', { stored: JSON.stringify(data) });
  await customer.getByLabel('名前').fill('101件目');
  await press(customer, '取引先を登録');
  await expect.poll(() => noticesOf(customer)).toContain(limit);
});

describe('L11 単価の桁区切り', () => {
  test('L11 欄を離れたときだけ付ける。読み取れない値は、打ったまま残す', async () => {
    const page = await openPage('/jobs/new');
    const price = page.getByLabel('明細1の単価');
    for (const [typed, shown] of [
      ['3500', '3,500'],
      ['３５００', '3,500'],
      ['3,500', '3,500'],
      ['', ''],
      ['abc', 'abc'],
      ['10000000', '10000000'],
    ] as const) {
      await price.fill(typed);
      expect(await price.inputValue()).toBe(typed);
      await price.blur();
      expect(await price.inputValue()).toBe(shown);
    }
  });

  test('L11 形が変わっただけなら、書きかけにしない', async () => {
    const page = await openPage('/jobs/j15/edit');
    const price = page.getByLabel('明細1の単価');
    await price.focus();
    await price.blur();
    await page.getByRole('link', { name: '案件', exact: true }).click();
    await expect.poll(() => pathOf(page)).toBe('/jobs');

    await page.goBack();
    // 打っている途中（欄を離れる前）に戻っても、数が同じなら確かめない。
    const saved = await price.inputValue();
    await price.fill(saved.replaceAll(',', ''));
    expect(await price.inputValue()).not.toBe(saved);
    await page.goForward();
    await expect.poll(() => pathOf(page)).toBe('/jobs');
    expect(await page.locator('dialog').count()).toBe(0);
  });
});
