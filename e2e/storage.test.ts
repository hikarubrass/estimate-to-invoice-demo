import type { Page } from 'playwright-core';
import { expect, test } from 'vitest';
import {
  announcementOf,
  noticesOf,
  openPage,
  pathOf,
  press,
  pressNext,
  readStored,
  setToday,
  STORAGE_KEY,
} from './browser';

const CONFLICT = '別のタブで内容が変わりました。最新の内容を確かめてから、もう一度入力してください';
const NOT_SAVED = '保存できませんでした。この画面を閉じると、変更は消えます';
const LOAD_FAILED = '保存されていたデータを読み込めなかったため、最初の状態で始めました';

const headOf = (page: Page) => page.locator('.head').innerText();

async function blockSaving(page: Page) {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('いっぱいです', 'QuotaExceededError');
    };
    Object.assign(window, { restoreSaving: () => (Storage.prototype.setItem = original) });
  });
}

async function restoreSaving(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { restoreSaving: () => void }).restoreSaving();
  });
}

async function openInSameBrowser(page: Page, path: string, today?: string) {
  return openPage(path, { context: page.context(), today });
}

test('P01 P03 変更は残り、3日後には見本の日付の知らせが出る', async () => {
  const page = await openPage('/jobs/j15');
  await press(page, 'お客様に見積を伝えた');
  await page.reload();
  expect(await page.locator('.next-do').innerText()).toContain('お客様の返事を待っています');

  const later = await openInSameBrowser(page, '/home', '2027-01-18');
  expect(await headOf(later)).toContain('1月18日（月）');
  expect(await noticesOf(later)).toContain('見本の日付は1月15日のものです');
  expect((await readStored(later)).baseDate).toBe('2027-01-15');
  await press(later, '最初の状態に戻す');
  await press(later, '最初の状態に戻す');
  await expect.poll(() => noticesOf(later)).toContain('最初の状態に戻しました');
  expect((await readStored(later)).baseDate).toBe('2027-01-18');
});

test('P02 変更していなければ、見本が新しい今日に合う', async () => {
  const page = await openPage('/home');
  await setToday(page, '2027-01-16');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => headOf(page)).toContain('1月16日（土）');
  expect((await readStored(page)).baseDate).toBe('2027-01-16');

  const later = await openInSameBrowser(page, '/home', '2027-01-18');
  expect(await later.locator('.slip').first().innerText()).toContain('2件');
  expect(await noticesOf(later)).toBe('');
  expect((await readStored(later)).baseDate).toBe('2027-01-18');
});

test('P02 入力の画面を開いているあいだは、日付が変わっても入力を消さない', async () => {
  const page = await openPage('/jobs/new');
  await page.getByLabel(/^件名\s*必須/).fill('日をまたぐ見積');
  await setToday(page, '2027-01-16');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
  expect(await page.getByLabel(/^件名\s*必須/).inputValue()).toBe('日をまたぐ見積');
  await press(page, '見積を保存');
  await expect.poll(() => headOf(page)).toContain('日をまたぐ見積');
});

test('P04 最初の状態に戻すと、番号も最初に戻る', async () => {
  const page = await openPage('/jobs/j15');
  await press(page, 'この案件を消す');
  await press(page, 'この案件を消す');
  await expect.poll(() => pathOf(page)).toBe('/jobs');
  await page.getByRole('link', { name: 'データ' }).click();

  await press(page, '最初の状態に戻す');
  await press(page, 'やめる');
  expect((await readStored(page)).jobs).toHaveLength(14);

  await press(page, '最初の状態に戻す');
  await press(page, '最初の状態に戻す');
  await expect.poll(() => noticesOf(page)).toContain('最初の状態に戻しました');
  const { jobs, nextJobNo, touched } = await readStored(page);
  expect([jobs.length, nextJobNo, touched]).toEqual([15, 16, false]);
});

test.each([
  ['空文字', ''],
  ['途中で切れた JSON', '{'],
  ['項目の不足', '{"schemaVersion":1}'],
  ['新しすぎる版', '{"schemaVersion":999}'],
])('P05 壊れた保存データ（%s）でも、見本で始まる', async (_, stored) => {
  const page = await openPage('/jobs/j15', { stored });
  const read = () => page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  expect(await noticesOf(page)).toContain(LOAD_FAILED);
  expect(await read()).toBe(stored);
  await press(page, 'お客様に見積を伝えた');
  await expect.poll(async () => (await readStored(page)).jobs.length).toBe(15);
  expect(await noticesOf(page)).not.toContain(LOAD_FAILED);
});

test('P06 保存できなくても入力は残り、次に保存できたときに全部残る', async () => {
  const page = await openPage('/jobs/new');
  await blockSaving(page);
  await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
  await press(page, '見積を保存');
  await expect.poll(() => noticesOf(page)).toContain(NOT_SAVED);
  expect(await headOf(page)).toContain('A-0016');
  expect(await announcementOf(page)).toBe(NOT_SAVED);

  await restoreSaving(page);
  await pressNext(page, 'お客様に見積を伝えた');
  await expect.poll(() => noticesOf(page)).not.toContain(NOT_SAVED);
  expect((await readStored(page)).jobs.at(-1)).toMatchObject({
    no: 'A-0016',
    sentOn: '2027-01-15',
  });
});

test('P07 別のタブで進めると、こちらの一覧と詳細も変わる', async () => {
  const detail = await openPage('/jobs/j15');
  const list = await openInSameBrowser(detail, '/jobs?status=ordered');
  const other = await openInSameBrowser(detail, '/jobs/j15');
  await press(other, 'お客様に見積を伝えた');
  await pressNext(other, '受注にする');
  await expect.poll(() => detail.locator('.next-do').innerText()).toContain('予定を決める');
  await expect.poll(() => list.locator('.row').count()).toBe(6);
});

test('P08 両方のタブで直すと、後の保存を止める', async () => {
  const first = await openPage('/jobs/j15/edit');
  const second = await openInSameBrowser(first, '/jobs/j15/edit');
  const title = second.getByLabel(/^件名\s*必須/);
  await title.fill('後から直した件名');
  await first.getByLabel(/^件名\s*必須/).fill('先に直した件名');
  await press(first, '見積を保存');
  await expect.poll(() => pathOf(first)).toBe('/jobs/j15');

  await press(second, '見積を保存');
  await expect.poll(() => noticesOf(second)).toContain(CONFLICT);
  expect(await title.inputValue()).toBe('後から直した件名');
  expect((await readStored(second)).jobs[14]?.title).toBe('先に直した件名');

  await press(second, '最新を読み込む');
  await expect.poll(() => title.inputValue()).toBe('先に直した件名');
  await title.fill('もう一度直した件名');
  await press(second, '見積を保存');
  await expect.poll(() => headOf(second)).toContain('もう一度直した件名');
});

test('P08 窓を開いているあいだに別のタブで進むと、窓の中で知らせる', async () => {
  const first = await openPage('/jobs/j9');
  await press(first, '作業済みにする');
  const second = await openInSameBrowser(first, '/jobs/j15');
  await press(second, 'お客様に見積を伝えた');
  await press(first, '作業済みにする');
  await expect.poll(() => first.locator('dialog').innerText()).toContain(CONFLICT);
  expect((await readStored(first)).jobs[8]?.completion).toBeNull();
});

test('P09 別のタブで最初の状態に戻したあとも、上書きしない', async () => {
  const first = await openPage('/jobs/j15/edit');
  await first.getByLabel(/^件名\s*必須/).fill('書きかけ');
  const second = await openInSameBrowser(first, '/data');
  await press(second, '最初の状態に戻す');
  await press(second, '最初の状態に戻す');
  await expect.poll(() => noticesOf(second)).toContain('最初の状態に戻しました');
  await press(first, '見積を保存');
  await expect.poll(() => noticesOf(first)).toContain(CONFLICT);
  expect((await readStored(first)).jobs[14]?.title).toBe('院内のエアコン清掃');
});

test('P11 保存に失敗したタブは、別のタブの内容を上書きしない', async () => {
  const failed = await openPage('/jobs/j15');
  const other = await openInSameBrowser(failed, '/jobs/j14');
  await blockSaving(failed);
  await press(failed, 'お客様に見積を伝えた');
  await expect.poll(() => noticesOf(failed)).toContain(NOT_SAVED);
  await pressNext(other, '受注にする');
  await expect.poll(async () => (await readStored(other)).jobs[13]?.orderedOn).toBe('2027-01-15');

  await restoreSaving(failed);
  await pressNext(failed, '受注にする');
  await expect.poll(() => noticesOf(failed)).toContain(CONFLICT);
  const saved = await readStored(failed);
  expect([saved.jobs[13]?.orderedOn, saved.jobs[14]?.sentOn]).toEqual(['2027-01-15', null]);

  await press(failed, '最新を読み込む');
  await press(failed, 'お客様に見積を伝えた');
  await expect.poll(async () => (await readStored(failed)).jobs[14]?.sentOn).toBe('2027-01-15');
  expect(await noticesOf(failed)).toBe('');
});

test('P06 続けて保存に失敗したときも、毎回そのことを読み上げる', async () => {
  const page = await openPage('/jobs/j15');
  await press(page, 'お客様に見積を伝えた');
  await expect.poll(() => announcementOf(page)).toBe('見積中。変更を保存しました');
  await blockSaving(page);
  // 同じ文でも読み直されるように、知らせるたびに中身を入れ替える。
  const spokenElement = () => page.locator('p[role=status] span').elementHandle();

  await pressNext(page, '受注にする');
  await expect.poll(() => announcementOf(page)).toBe(NOT_SAVED);
  const first = await spokenElement();
  await press(page, '見積中に戻す');
  await press(page, '見積中に戻す');
  await page.locator('dialog').waitFor({ state: 'detached' });
  expect(await announcementOf(page)).toBe(NOT_SAVED);
  expect(await first!.evaluate((element) => element.isConnected)).toBe(false);

  await page.getByRole('link', { name: '取引先', exact: true }).click();
  await page.getByRole('link', { name: '取引先を登録' }).click();
  await page.getByLabel('名前').fill('テスト商店');
  await press(page, '取引先を登録');
  await expect.poll(() => pathOf(page)).toBe('/customers');
  expect(await announcementOf(page)).toBe(NOT_SAVED);
});

/** 別のタブで1回保存して、いま開いている画面を古くする。 */
async function saveInAnotherTab(page: Page) {
  const other = await openInSameBrowser(page, '/jobs/j15');
  await press(other, 'お客様に見積を伝えた');
  await expect.poll(async () => (await readStored(other)).jobs[14]?.sentOn).toBe('2027-01-15');
}

test('P08 取引先の編集でも、後の保存を止める', async () => {
  const page = await openPage('/customers/c1');
  await page.getByLabel('名前').fill('後から直した名前');
  await saveInAnotherTab(page);
  await press(page, '変更を保存');
  await expect.poll(() => noticesOf(page)).toContain(CONFLICT);
  expect(await page.getByLabel('名前').inputValue()).toBe('後から直した名前');
  expect((await readStored(page)).customers[0]?.name).toBe('ホシナギ歯科医院');
});

test('P08 新しい見積でも、後の保存を止める', async () => {
  const page = await openPage('/jobs/new');
  await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
  await saveInAnotherTab(page);
  await press(page, '見積を保存');
  await expect.poll(() => noticesOf(page)).toContain(CONFLICT);
  expect((await readStored(page)).jobs).toHaveLength(15);
});

test('P08 見積の途中で取引先を登録しても、その前の別のタブの変更を見逃さない', async () => {
  const page = await openPage('/jobs/new');
  await page.getByLabel(/^件名\s*必須/).fill('書きかけの見積');
  await saveInAnotherTab(page);
  await page.getByRole('link', { name: '新しい取引先を登録' }).click();
  await page.getByLabel('名前').fill('テスト商店');
  await press(page, '取引先を登録');
  await expect.poll(() => pathOf(page)).toBe('/jobs/new');
  await press(page, '見積を保存');
  await expect.poll(() => noticesOf(page)).toContain(CONFLICT);
  expect((await readStored(page)).jobs).toHaveLength(15);
});

test.each([
  ['正しい入力', '15:00', 'takahashi'],
  ['担当者が空', '15:00', ''],
  ['ほかの予定と重なる入力', '09:00', 'sato'],
])('P12 予定の窓を開いたまま別のタブで戻すと、%sでも行き違いを知らせる', async (_, start, staff) => {
  const page = await openPage('/jobs/j13');
  await press(page, '予定を決める');
  const dialog = page.locator('dialog');
  await dialog.getByLabel('始まり').fill(start);
  await dialog.getByLabel('担当者').selectOption(staff);
  const other = await openInSameBrowser(page, '/jobs/j13');
  await press(other, '見積中に戻す');
  await press(other, '見積中に戻す');
  await expect.poll(async () => (await readStored(other)).jobs[12]?.orderedOn).toBeNull();

  await press(page, '予定を決める');
  await expect.poll(() => dialog.innerText()).toContain(CONFLICT);
  expect(await dialog.locator('.err, .note.care').count()).toBe(0);
  expect(await dialog.innerText()).not.toContain('いまの状態では、この操作はできません');
  expect((await readStored(page)).jobs[12]?.schedule).toBeNull();
  await press(page, '最新を読み込む');
  await dialog.waitFor({ state: 'detached' });
  expect(await page.locator('.next-do').innerText()).toContain('受注にする');
});
