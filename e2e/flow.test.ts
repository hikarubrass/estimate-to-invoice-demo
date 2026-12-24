import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { focusedText, noticesOf, openPage, pathOf, press, readStored } from './browser';

async function expectNextAction(page: Page, label: string) {
  const mainButtons = page.locator('main .btn.main').filter({ visible: true });
  await expect.poll(() => mainButtons.allInnerTexts()).toEqual([label]);
}

/** 入力の窓の題と主ボタンが、開いたボタンと同じ言葉か確かめる。 */
async function openDialog(page: Page, label: string) {
  await press(page, label);
  const dialog = page.locator('dialog');
  expect(await dialog.locator('h2').innerText()).toBe(label);
  expect(await dialog.locator('button[type=submit]').innerText()).toBe(label);
  return dialog;
}

async function submitDialog(page: Page) {
  await page.locator('dialog button[type=submit]').click();
}

const cellsOf = (page: Page) => page.locator('.sheet .item').allInnerTexts();

describe.each([360, 1280])('幅 %ipx', (width) => {
  test('J01 X05 見積から入金まで、入力し直しなしで進む', async () => {
    const page = await openPage('/', { width });
    await page.getByRole('link', { name: 'デモを試す' }).click();
    await page.getByRole('link', { name: '見積を作る' }).click();
    await page.getByLabel(/^取引先\s*必須/).selectOption({ label: 'ホシナギ歯科医院' });
    await page.getByLabel('明細1の数量').fill('3');
    await press(page, '明細を追加');
    await page.getByLabel('明細2の品名').fill('出張費');
    await page.getByLabel('明細2の単価').fill('3500');
    await press(page, '見積を保存');

    await expect.poll(() => pathOf(page)).toBe('/jobs/j16');
    expect(await page.locator('.head').innerText()).toContain('A-0016');
    expect(await page.locator('.total .g .num').innerText()).toBe('43,450円');

    await expectNextAction(page, 'お客様に見積を伝えた');
    await press(page, 'お客様に見積を伝えた');
    await expectNextAction(page, '受注にする');
    await press(page, '受注にする');

    await expectNextAction(page, '予定を決める');
    expect(await page.getByRole('button', { name: '作業済みにする' }).count()).toBe(0);
    expect(await page.getByRole('button', { name: '予定を決める' }).count()).toBe(1);
    const dialog = await openDialog(page, '予定を決める');
    await dialog.getByLabel('担当者').selectOption({ label: '高橋' });
    await submitDialog(page);

    await expectNextAction(page, '作業済みにする');
    expect(await page.locator('.next-do').innerText()).toContain('1月15日 15:00〜17:00 高橋');
    await openDialog(page, '作業済みにする');
    await submitDialog(page);

    await expectNextAction(page, '請求書を作る');
    await page.getByRole('link', { name: '納品書を見る' }).click();
    const delivered = await cellsOf(page);
    expect(await page.locator('.sheet').innerText()).toContain('D-0016');
    expect(await page.locator('.due .num').innerText()).toBe('43,450円');
    await page.getByRole('link', { name: '案件に戻る' }).click();

    await openDialog(page, '請求書を作る');
    await submitDialog(page);
    await expectNextAction(page, '入金済みにする');
    await page.getByRole('link', { name: '請求書を見る' }).click();
    const sheet = await page.locator('.sheet').innerText();
    for (const text of ['S-0005', 'ホシナギ歯科医院 御中', '2027年2月28日', '10%対象 小計']) {
      expect(sheet).toContain(text);
    }
    expect(await cellsOf(page)).toEqual(delivered);
    expect(await page.locator('.due .num').innerText()).toBe('43,450円');
    expect(await page.title()).toBe('請求書_S-0005_制作サンプル');
    await page.getByRole('link', { name: '案件に戻る' }).click();

    await openDialog(page, '入金済みにする');
    await submitDialog(page);
    await expect.poll(() => page.locator('.next-do').innerText()).toBe('入金まで完了しました');
    expect((await readStored(page)).jobs.at(-1)?.paidOn).toBe('2027-01-15');
  });
});

test('J03 1段ずつ戻し、確認の窓に実際に消えるものだけを出す', async () => {
  const page = await openPage('/jobs/j1');
  const steps = [
    ['入金を取り消す', '「入金済み」から「請求済み」', ['入金日（2026年12月16日）']],
    [
      '請求を取り消す',
      '「請求済み」から「作業済み」',
      ['請求番号（S-0001）', '請求日（2026年10月27日）', '支払期限（2026年11月30日）'],
    ],
    ['受注に戻す', '「作業済み」から「受注」', ['完了日（2026年10月25日）', '書類に写した宛名']],
    [
      '見積中に戻す',
      '「受注」から「見積中」',
      ['受注日（2026年10月17日）', '予定（2026年10月25日 10:00〜12:00 佐藤）'],
    ],
    ['「伝えた」を取り消す', '「返事待ち」から「未提示」', ['提示日（2026年10月13日）']],
  ] as const;
  for (const [label, change, losses] of steps) {
    const dialog = await openDialog(page, label);
    expect(await dialog.innerText()).toContain(`状態が${change}に戻ります。次のものが消えます。`);
    expect(await dialog.locator('li').allInnerTexts()).toEqual(losses);
    expect(await focusedText(page)).toBe('');
    await submitDialog(page);
    await dialog.waitFor({ state: 'detached' });
  }
  await expectNextAction(page, 'お客様に見積を伝えた');
});

test('J03 予定のない受注を戻すときは、予定を書かない', async () => {
  const page = await openPage('/jobs/j13');
  const dialog = await openDialog(page, '見積中に戻す');
  expect(await dialog.locator('li').allInnerTexts()).toEqual(['受注日（1月14日）']);
});

test('J05 消せるのは受注まで。「やめる」と Esc では変わらない', async () => {
  const page = await openPage('/jobs/j15');
  const dialog = await openDialog(page, 'この案件を消す');
  expect(await dialog.innerText()).toContain('A-0015「院内のエアコン清掃」');
  await press(page, 'やめる');
  await dialog.waitFor({ state: 'detached' });
  await openDialog(page, 'この案件を消す');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  expect((await readStored(page)).jobs).toHaveLength(15);

  await openDialog(page, 'この案件を消す');
  await submitDialog(page);
  await expect.poll(() => pathOf(page)).toBe('/jobs');
  expect(await noticesOf(page)).toContain('A-0015「院内のエアコン清掃」を消しました');
  expect((await readStored(page)).jobs).toHaveLength(14);

  const paid = await openPage('/jobs/j1');
  expect(await paid.locator('.lock').innerText()).toBe(
    '直すには『入金を取り消す』『請求を取り消す』『受注に戻す』の順に押してください',
  );
  expect(await paid.getByText('この案件を消す').count()).toBe(0);
  const edit = await openPage('/jobs/j1/edit');
  expect(await noticesOf(edit)).toContain('直すには');
});

test('J06 返事待ちの金額を変えると、未提示に戻した知らせが出る', async () => {
  const page = await openPage('/jobs/j6/edit');
  await page.getByLabel('明細1の単価').fill('17,000');
  await press(page, '見積を保存');
  await expect
    .poll(() => noticesOf(page))
    .toContain('内容を変えたので、お客様に未提示の状態に戻しました');
  await expectNextAction(page, 'お客様に見積を伝えた');
});

test('J09 明日の予定を、今日の日付で作業済みにする', async () => {
  const page = await openPage('/jobs/j9');
  const dialog = await openDialog(page, '作業済みにする');
  expect(await dialog.getByLabel('完了日').inputValue()).toBe('2027-01-15');
  expect(await dialog.innerText()).toContain(
    '予定日は1月16日です。今日の日付で作業済みにします',
  );
  await submitDialog(page);
  await expectNextAction(page, '請求書を作る');
});

test('J11 予定が重なったら、時間を直すか、このまま登録するかを選ぶ', async () => {
  const page = await openPage('/jobs/j13');
  const dialog = await openDialog(page, '予定を決める');
  await dialog.getByLabel('始まり').fill('10:00');
  await dialog.getByLabel('終わり').fill('12:00');
  await dialog.getByLabel('担当者').selectOption({ label: '佐藤' });
  await submitDialog(page);

  const warning = dialog.locator('.note.care');
  expect(await warning.innerText()).toBe(
    '佐藤さんは、この日の 9:00〜11:00 に『店内のエアコン清掃』の予定があります',
  );
  const buttons = dialog.locator('.acts button');
  expect(await buttons.allInnerTexts()).toEqual(['時間を直す', 'このまま登録する']);
  await press(page, '時間を直す');
  expect(await focusedText(page)).toBe('f-start');
  expect(await dialog.getByLabel('始まり').inputValue()).toBe('10:00');
  expect((await readStored(page)).jobs[12]?.schedule).toBeNull();

  await dialog.getByLabel('担当者').selectOption({ label: '高橋' });
  expect(await warning.count()).toBe(0);
  expect(await buttons.allInnerTexts()).toEqual(['予定を決める', 'やめる']);

  await dialog.getByLabel('担当者').selectOption({ label: '佐藤' });
  await submitDialog(page);
  await press(page, 'このまま登録する');
  await expectNextAction(page, '作業済みにする');
  expect((await readStored(page)).jobs[12]?.schedule?.staffId).toBe('sato');
});
