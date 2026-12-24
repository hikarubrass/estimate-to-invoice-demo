import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import {
  announcementOf,
  blockSaving,
  focusedText,
  isNoticeInView,
  noticesOf,
  openPage,
  pathOf,
  press,
  pressNext,
  readStored,
  urlOf,
} from './browser';

async function expectNextAction(page: Page, label: string) {
  const mainButtons = page.locator('main .btn.main').filter({ visible: true });
  await expect.poll(() => mainButtons.allInnerTexts()).toEqual([label]);
}

/** 入力の窓の題と主ボタンが、開いたボタンと同じ言葉か確かめる。 */
async function openDialog(page: Page, label: string) {
  await pressNext(page, label);
  const dialog = page.locator('dialog');
  expect(await dialog.locator('h2').innerText()).toBe(label);
  expect(await dialog.locator('button[type=submit]').innerText()).toBe(label);
  return dialog;
}

async function submitDialog(page: Page) {
  await press(page, await page.locator('dialog button[type=submit]').innerText());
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
    await pressNext(page, 'お客様に見積を伝えた');
    await expectNextAction(page, '受注にする');
    await pressNext(page, '受注にする');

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
    await page.locator('.next-do').getByRole('link', { name: '納品書を見る' }).click();
    const delivered = await cellsOf(page);
    expect(await page.locator('.sheet').innerText()).toContain('D-0016');
    expect(await page.locator('.due .num').innerText()).toBe('43,450円');
    await page.getByRole('link', { name: '案件に戻る' }).click();

    await openDialog(page, '請求書を作る');
    await submitDialog(page);
    await expectNextAction(page, '入金済みにする');
    await page.locator('.next-do').getByRole('link', { name: '請求書を見る' }).click();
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
    await expect.poll(() => page.locator('.next-do p').innerText()).toBe('入金まで完了しました');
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

describe('J12 2度押し', () => {
  /** 1回目で画面が変わるので、名前では探さずに同じ場所を2回押す。 */
  async function clickTwice(page: Page, label: string, interval: number) {
    const button = page.getByRole('button', { name: label, exact: true }).filter({ visible: true });
    const { x, y, width, height } = (await button.first().boundingBox())!;
    const [left, top] = [x + width / 2, y + height / 2];
    await page.mouse.click(left, top);
    await page.waitForTimeout(interval);
    await page.mouse.click(left, top);
    await page.waitForTimeout(100);
  }

  test.each([0, 150, 300])('J12 %iミリ秒の間をあけて押しても、1段だけ進む', async (interval) => {
    const page = await openPage('/jobs/j15', { width: 360 });
    await clickTwice(page, 'お客様に見積を伝えた', interval);
    expect((await readStored(page)).jobs[14]).toMatchObject({
      sentOn: '2027-01-15',
      orderedOn: null,
    });
    await page.waitForTimeout(600);
    await clickTwice(page, '受注にする', interval);
    expect(await page.locator('dialog').count()).toBe(0);
    expect((await readStored(page)).jobs[14]?.orderedOn).toBe('2027-01-15');
    await pressNext(page, '予定を決める');
    await page.locator('dialog').waitFor();
  });

  test.each([0, 150, 300])(
    'J12 %iミリ秒の間をあけて「見積を保存」や窓のボタンを押しても、1回分だけ進む',
    async (interval) => {
      const form = await openPage('/jobs/new');
      await form.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
      await clickTwice(form, '見積を保存', interval);
      const { jobs } = await readStored(form);
      expect(jobs).toHaveLength(16);
      expect(jobs.at(-1)?.sentOn).toBeNull();

      const page = await openPage('/jobs/j9');
      await clickTwice(page, '作業済みにする', interval);
      expect(await page.locator('dialog').isVisible()).toBe(true);
      expect((await readStored(page)).jobs[8]?.completion).toBeNull();
      await page.waitForTimeout(600);
      const submit = page.locator('dialog button[type=submit]');
      const { x, y, width, height } = (await submit.boundingBox())!;
      await page.mouse.click(x + width / 2, y + height / 2);
      await page.waitForTimeout(interval);
      await page.mouse.click(x + width / 2, y + height / 2);
      await page.waitForTimeout(100);
      const saved = (await readStored(page)).jobs[8];
      expect(saved?.completion?.on).toBe('2027-01-15');
      expect(saved?.invoice).toBeNull();
      expect(await page.locator('dialog').count()).toBe(0);
    },
  );

  test('J12 「ほかの操作」の「受注にする」でも、次の窓は開かない', async () => {
    const page = await openPage('/jobs/j15');
    await press(page, '受注にする');
    await press(page, '予定を決める');
    expect(await page.locator('dialog').count()).toBe(0);
  });

  test.each([0, 150, 300])(
    'J12 保存した直後は「ほかの操作」の「受注にする」を受けず、%iミリ秒の2度押しでもどの窓も開かない',
    async (interval) => {
      const page = await openPage('/jobs/new');
      await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
      await press(page, '見積を保存');
      await press(page, '受注にする');
      expect((await readStored(page)).jobs.at(-1)?.orderedOn).toBeNull();
      await page.waitForTimeout(600);
      await clickTwice(page, '受注にする', interval);
      expect((await readStored(page)).jobs.at(-1)?.orderedOn).toBe('2027-01-15');
      expect(await page.locator('dialog').count()).toBe(0);
      // 少し待てば、同じ場所の「見積中に戻す」も押せる。
      await pressNext(page, '見積中に戻す');
      expect(await page.getByRole('dialog', { name: '見積中に戻す' }).count()).toBe(1);
    },
  );

  test('J12 「見積を保存」の2度押しで、案件は1件だけでき、段は進まない', async () => {
    const page = await openPage('/jobs/new');
    await page.getByLabel(/^取引先\s*必須/).selectOption({ index: 1 });
    await press(page, '見積を保存');
    await press(page, 'お客様に見積を伝えた');
    const { jobs } = await readStored(page);
    expect(jobs).toHaveLength(16);
    expect(jobs.at(-1)?.sentOn).toBeNull();
    await pressNext(page, 'お客様に見積を伝えた');
    await expectNextAction(page, '受注にする');
  });

  test('J12 窓が開いた直後の主ボタンは受けず、窓の決定の2度押しでも次は開かない', async () => {
    const page = await openPage('/jobs/j9');
    await press(page, '作業済みにする');
    const submit = page.locator('dialog button[type=submit]');
    await submit.click();
    await page.keyboard.press('Enter');
    expect(await page.locator('dialog').isVisible()).toBe(true);
    expect((await readStored(page)).jobs[8]?.completion).toBeNull();

    await submitDialog(page);
    await press(page, '請求書を作る');
    expect(await page.locator('dialog').count()).toBe(0);
    expect((await readStored(page)).jobs[8]?.completion?.on).toBe('2027-01-15');
  });

  test('J12 Enter の2度押しでも1段だけ進み、フォーカスは外れない', async () => {
    const page = await openPage('/jobs/j15');
    await page.locator('.next-do .btn.main').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    expect((await readStored(page)).jobs[14]?.orderedOn).toBeNull();
    const next = page.locator('.next-do .btn.main');
    expect(await next.innerText()).toBe('受注にする');
    expect(await next.isEnabled()).toBe(true);
    expect(await next.evaluate((button) => button === document.activeElement)).toBe(true);
  });
});

describe('J12 キーの押しっぱなし', () => {
  /** 約3秒押したままにする。0.5秒の決まりが過ぎたあとも、くり返しが届く。 */
  async function holdKey(page: Page, key: string) {
    for (let times = 0; times < 30; times += 1) {
      await page.keyboard.down(key);
      await page.waitForTimeout(100);
    }
    await page.keyboard.up(key);
    await page.waitForTimeout(100);
  }

  test.each(['Enter', 'Space'])('J12 %s を押し続けても、1段だけ進む', async (key) => {
    const page = await openPage('/jobs/j15');
    await page.locator('.next-do .btn.main').focus();
    await holdKey(page, key);
    expect((await readStored(page)).jobs[14]).toMatchObject({
      sentOn: '2027-01-15',
      orderedOn: null,
    });
    // 離して押し直せば、次へ進む。
    await page.waitForTimeout(600);
    await page.keyboard.press(key);
    expect((await readStored(page)).jobs[14]?.orderedOn).toBe('2027-01-15');
  });

  test('J12 窓を開いた Enter を押し続けても、入力欄から決定されない', async () => {
    const page = await openPage('/jobs/j9');
    await page.locator('.next-do .btn.main').focus();
    await holdKey(page, 'Enter');
    expect(await page.locator('dialog').isVisible()).toBe(true);
    expect((await readStored(page)).jobs[8]?.completion).toBeNull();
    await page.keyboard.press('Enter');
    await page.locator('dialog').waitFor({ state: 'detached' });
    expect((await readStored(page)).jobs[8]?.completion?.on).toBe('2027-01-15');
  });

  test.each(['Enter', 'Space'])('J12 窓の主ボタンで %s を押し続けても、1段だけ進む', async (key) => {
    const page = await openPage('/jobs/j9');
    await press(page, '作業済みにする');
    await page.waitForTimeout(600);
    await page.locator('dialog button[type=submit]').focus();
    await holdKey(page, key);
    const saved = (await readStored(page)).jobs[8];
    expect(saved?.completion?.on).toBe('2027-01-15');
    expect(saved?.invoice).toBeNull();
    expect(await page.locator('dialog').count()).toBe(0);
  });

  test('J12 文字の入力では、押し続けるとこれまでどおり続けて入る', async () => {
    const page = await openPage('/jobs/new');
    const title = page.getByLabel(/^件名\s*必須/);
    await title.fill('');
    for (const key of ['a', 'Space']) {
      for (let times = 0; times < 3; times += 1) await page.keyboard.down(key);
      await page.keyboard.up(key);
    }
    expect(await title.inputValue()).toBe('aaa   ');
    const memo = page.locator('textarea');
    await memo.focus();
    for (let times = 0; times < 3; times += 1) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    expect(await memo.inputValue()).toBe('\n\n\n');
  });
});

describe('J13 作った書類をすぐ開く', () => {
  test.each([
    ['j9', '作業済みにする', '納品書を見る', '/jobs/j9/delivery'],
    ['j7', '請求書を作る', '請求書を見る', '/jobs/j7/invoice'],
  ])('J13 %s を「%s」の直後に、画面を送らずに「%s」が見える', async (id, action, label, path) => {
    const page = await openPage(`/jobs/${id}`, { width: 360 });
    await press(page, action);
    await submitDialog(page);
    const link = page.locator('.next-do').getByRole('link', { name: label });
    await link.waitFor();
    const { top, bottom, navTop } = await link.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      bottom: element.getBoundingClientRect().bottom,
      navTop: document.querySelector('.nav')!.getBoundingClientRect().top,
    }));
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(navTop);
    await link.click();
    await expect.poll(() => pathOf(page)).toBe(path);
  });

  test('J13 入金済みでも開ける。書類がない段では出さない', async () => {
    const paid = await openPage('/jobs/j1');
    await paid.locator('.next-do').getByRole('link', { name: '請求書を見る' }).click();
    await expect.poll(() => pathOf(paid)).toBe('/jobs/j1/invoice');
    for (const id of ['j15', 'j14', 'j13', 'j9']) {
      const page = await openPage(`/jobs/${id}`);
      expect(await page.locator('.next-do a').count()).toBe(0);
    }
  });
});

test('J07 取引先の名前か敬称を変えたときだけ、書類の宛名のことを知らせる', async () => {
  const page = await openPage('/jobs/j7');
  const notice = page.getByText('書類の宛名は、作業済みにしたときの名前です');
  expect(await notice.count()).toBe(0);
  const customerId = (await readStored(page)).jobs[6]!.customerId;

  const customer = await openPage(`/customers/${customerId}`, { context: page.context() });
  await customer.getByLabel('電話').fill('');
  await press(customer, '変更を保存');
  await expect.poll(() => pathOf(customer)).toBe('/customers');
  expect(await notice.count()).toBe(0);

  await customer.goto(urlOf(`/customers/${customerId}`));
  await customer.getByLabel('敬称').selectOption('様');
  await press(customer, '変更を保存');
  await expect
    .poll(() => notice.allInnerTexts())
    .toEqual([
      '書類の宛名は、作業済みにしたときの名前です（いまの取引先名: ホシナギ歯科医院 様）',
    ]);

  await expect.poll(() => pathOf(customer)).toBe('/customers');
  await customer.goto(urlOf(`/customers/${customerId}`));
  await customer.getByLabel('名前').fill('新しい名前');
  await press(customer, '変更を保存');
  await expect
    .poll(() => notice.innerText())
    .toBe('書類の宛名は、作業済みにしたときの名前です（いまの取引先名: 新しい名前 様）');
});

describe('L10 窓とブラウザの「戻る」', () => {
  async function openFromList() {
    const page = await openPage('/jobs');
    await page.getByRole('link', { name: /A-0013/ }).click();
    await press(page, '予定を決める');
    await page.locator('dialog').waitFor();
    return page;
  }
  const isClosed = (page: Page) => page.locator('dialog').waitFor({ state: 'detached' });
  /** 足した履歴が取り除かれるのを待って、1回だけ戻る。 */
  async function goBackOnce(page: Page) {
    await page.waitForTimeout(200);
    await page.goBack();
  }

  test('L10 「戻る」は窓だけを閉じ、何も保存しない。もう一度で一覧へ', async () => {
    const page = await openFromList();
    for (let times = 0; times < 2; times += 1) {
      await page.locator('dialog').getByLabel('担当者').selectOption({ label: '高橋' });
      await page.goBack();
      await isClosed(page);
      expect(pathOf(page)).toBe('/jobs/j13');
      expect((await readStored(page)).jobs[12]?.schedule).toBeNull();
      if (times === 0) await pressNext(page, '予定を決める');
    }
    await goBackOnce(page);
    await expect.poll(() => pathOf(page)).toBe('/jobs');
  });

  test.each(['やめる', 'Esc', '決定', '最新を読み込む'])(
    'L10 「%s」で閉じたあとは、1回の「戻る」で一覧へ',
    async (way) => {
      const page = await openFromList();
      if (way === 'やめる') await press(page, 'やめる');
      if (way === 'Esc') await page.keyboard.press('Escape');
      if (way === '決定') {
        await page.locator('dialog').getByLabel('担当者').selectOption({ label: '高橋' });
        await submitDialog(page);
      }
      if (way === '最新を読み込む') {
        const other = await openPage('/jobs/j15', { context: page.context() });
        await press(other, 'お客様に見積を伝えた');
        await page.waitForTimeout(200);
        await press(page, '予定を決める');
        await press(page, '最新を読み込む');
      }
      await isClosed(page);
      expect(pathOf(page)).toBe('/jobs/j13');
      await goBackOnce(page);
      await expect.poll(() => pathOf(page)).toBe('/jobs');
    },
  );

  test('L10 案件を消したあとに戻っても、消した案件の画面は出ない', async () => {
    const page = await openPage('/home');
    await page.getByRole('link', { name: '案件', exact: true }).click();
    await page.getByRole('link', { name: /A-0015/ }).click();
    await press(page, 'この案件を消す');
    await submitDialog(page);
    await expect.poll(() => pathOf(page)).toBe('/jobs');
    for (const path of ['/jobs', '/home']) {
      await goBackOnce(page);
      await expect.poll(() => pathOf(page)).toBe(path);
      expect(await page.locator('h1').innerText()).not.toBe('ページが見つかりません');
    }
  });

  test.each(['できる', 'できない'])(
    'L10 スマホで案件を消すと、一覧が一番上から見え、知らせも見える（保存%sとき）',
    async (saving) => {
      const page = await openPage('/jobs', { width: 360 });
      await page.getByRole('link', { name: /A-0015/ }).click();
      if (saving === 'できない') await blockSaving(page);
      await press(page, 'この案件を消す');
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
      await submitDialog(page);
      await expect.poll(() => pathOf(page)).toBe('/jobs');
      // 履歴の片づけと、ブラウザが位置を戻すのは、あとから終わる。
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(await noticesOf(page)).toContain(
        saving === 'できる' ? 'を消しました' : '保存できませんでした',
      );
      expect(await isNoticeInView(page)).toBe(true);
      await page.goBack();
      expect(await page.locator('h1').innerText()).toBe('案件');
    },
  );

  // ブラウザが前の位置へ送る順番は、ブラウザによって違う。手元で動かせない順番を、まねて確かめる。
  test.each([
    ['popstate のあと', false, 0],
    ['止める設定に関わらず', true, 1],
  ])(
    'L10 ブラウザが前の位置へ送るのが「%s」でも、消したあとの一覧は一番上から見える',
    async (_, ignoresSetting, moves) => {
      const page = await openPage('/jobs', { width: 360 });
      await page.getByRole('link', { name: /A-0015/ }).click();
      await press(page, 'この案件を消す');
      // アプリのあとに登録するので、アプリの処理が終わってから動く。
      await page.evaluate((always) => {
        document.documentElement.dataset.moves = '0';
        window.addEventListener('popstate', () => {
          if (!always && window.history.scrollRestoration === 'manual') return;
          window.scrollTo(0, 300);
          document.documentElement.dataset.moves = '1';
        });
      }, ignoresSetting);
      await submitDialog(page);
      await expect.poll(() => pathOf(page)).toBe('/jobs');
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.documentElement.dataset.moves)).toBe(`${moves}`);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(await isNoticeInView(page)).toBe(true);
    },
  );

  test('L10 スマホで窓をやめると、見ていた位置のまま残る', async () => {
    const page = await openPage('/jobs', { width: 360 });
    await page.getByRole('link', { name: /A-0015/ }).click();
    for (const close of [() => press(page, 'やめる'), () => page.goBack()]) {
      await press(page, 'この案件を消す');
      const before = await page.evaluate(() => window.scrollY);
      expect(before).toBeGreaterThan(100);
      await close();
      await isClosed(page);
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
    }
  });

  test.each(['やめる', '戻る', '再読み込み', '再読み込みして戻る'])(
    'L10 窓を「%s」で終えたあとも、一覧へ戻ると前に見ていた位置から見える',
    async (way) => {
      const page = await openPage('/jobs', { width: 360 });
      const scrollY = () => page.evaluate(() => window.scrollY);
      const headingIs = (text: string) =>
        expect.poll(() => page.locator('h1').innerText()).toBe(text);
      await page.evaluate(() => window.scrollTo(0, 300));
      // 送った位置を変えないように、画面の中のリンクをそのまま押す。
      const follow = (path: string) =>
        page.evaluate(
          (hash) => document.querySelector<HTMLElement>(`a[href="${hash}"]`)!.click(),
          `#${path}`,
        );
      await follow('/jobs/j13');
      await press(page, '予定を決める');
      if (way === 'やめる') await press(page, 'やめる');
      if (way === '戻る') await page.goBack();
      if (way.startsWith('再読み込み')) await page.reload();
      await isClosed(page);
      await page.waitForTimeout(200);
      // 位置を戻す動きは、窓を終えた時点でブラウザに任せる設定に戻っている。
      expect(await page.evaluate(() => window.history.scrollRestoration)).toBe('auto');
      if (way === '再読み込みして戻る') await goBackOnce(page);

      if (!way.startsWith('再読み込み')) {
        await goBackOnce(page);
        await headingIs('案件');
        await expect.poll(scrollY).toBe(300);
      }
      await follow('/jobs');
      await headingIs('案件');
      await page.evaluate(() => window.scrollTo(0, 400));
      await follow('/jobs/j8');
      await expect.poll(() => pathOf(page)).toBe('/jobs/j8');
      await goBackOnce(page);
      await headingIs('案件');
      await expect.poll(scrollY).toBe(400);
    },
  );

  test('L10 書きかけの確認の窓も閉じ、入力は残る', async () => {
    const page = await openPage('/jobs');
    await page.getByRole('link', { name: '見積を作る' }).click();
    const title = page.getByLabel(/^件名\s*必須/);
    await title.fill('書きかけ');
    await page.goBack();
    await page.locator('dialog').waitFor();
    await goBackOnce(page);
    await isClosed(page);
    expect(pathOf(page)).toBe('/jobs/new');
    expect(await title.inputValue()).toBe('書きかけ');
    await goBackOnce(page);
    await press(page, '移動する');
    await expect.poll(() => pathOf(page)).toBe('/jobs');
  });

  test('L10 データの画面の窓も、「戻る」で閉じる', async () => {
    const page = await openPage('/home');
    await page.getByRole('link', { name: 'データ' }).click();
    await press(page, '最初の状態に戻す');
    await page.goBack();
    await isClosed(page);
    expect(pathOf(page)).toBe('/data');
  });
});

test('L12 請求日を変えると支払期限も動く。期限を直したあとは動かさない', async () => {
  const page = await openPage('/jobs/j5');
  await press(page, '請求書を作る');
  const dialog = page.locator('dialog');
  const dueOn = dialog.getByLabel('支払期限');
  expect(await dueOn.inputValue()).toBe('2027-02-28');
  await dialog.getByLabel('請求日').fill('2026-12-31');
  expect(await dueOn.inputValue()).toBe('2027-01-31');
  await dueOn.fill('2027-02-10');
  await dialog.getByLabel('請求日').fill('2027-01-10');
  expect(await dueOn.inputValue()).toBe('2027-02-10');
});

test('U06 状態を進めると、読み上げに知らせる', async () => {
  const page = await openPage('/jobs/j14');
  await press(page, '受注にする');
  await expect.poll(() => announcementOf(page)).toBe('受注。変更を保存しました');
});
