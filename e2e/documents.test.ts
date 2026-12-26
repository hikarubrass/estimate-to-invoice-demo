import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import type { AppData } from '../src/domain/types';
import {
  focusedText,
  ignoreProblems,
  noticesOf,
  openPage,
  pathOf,
  press,
  readStored,
  urlOf,
} from './browser';

const ALL_PATHS = [
  '/',
  '/home',
  '/customers',
  '/customers/new',
  '/customers/c1',
  '/jobs',
  '/jobs?status=done',
  '/jobs/new',
  '/jobs/j1',
  '/jobs/j15',
  '/jobs/j15/edit',
  '/jobs/j1/delivery',
  '/jobs/j1/invoice',
  '/schedule',
  '/schedule?week=2027-01-04',
  '/data',
];

// 前後の空白と文字の向きを変える記号は、画面から保存すると取り除かれる。単体のテストで確かめる。
const DANGEROUS_TEXTS = [
  '<img src=x onerror=alert(1)>',
  '"><script>alert(1)</script>',
  '=1+1',
  '+1',
  '-1',
  '@SUM(A1)',
  '＝1+1',
  'a"b,c',
  '🧹',
];

async function sampleData(): Promise<AppData> {
  const page = await openPage('/home');
  return { ...(await readStored(page)), touched: true };
}

function withLines(data: AppData, count: number, name = '点検'): string {
  const [first, ...others] = data.jobs;
  const lines = Array.from({ length: count }, (_, index) => ({
    id: `l${index + 1}`,
    name,
    quantity: 1,
    unitPrice: 1000,
  }));
  return JSON.stringify({ ...data, jobs: [{ ...first, lines }, ...others] });
}

async function pdfPagesOf(page: Page): Promise<{ count: number; isA4Portrait: boolean }> {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
  return {
    count: [...pdf.matchAll(/\/Type \/Page\b(?!s)/g)].length,
    isA4Portrait:
      boxes.length > 0 &&
      boxes.every(([, width, height]) => Math.round(+width!) === 595 && Math.round(+height!) === 842),
  };
}

describe('U03 印刷', () => {
  test.each(['delivery', 'invoice'])('U03 %s は、品名が1行なら10行まで1ページ', async (kind) => {
    const data = await sampleData();
    const pages: number[] = [];
    for (let count = 1; count <= 20; count += 1) {
      const page = await openPage(`/jobs/j1/${kind}`, { stored: withLines(data, count) });
      const { count: pageCount, isA4Portrait } = await pdfPagesOf(page);
      expect(isA4Portrait).toBe(true);
      pages.push(pageCount);
    }
    expect(pages.slice(0, 10)).toEqual(Array(10).fill(1));
    expect(Math.max(...pages)).toBeLessThanOrEqual(2);
  });

  test('U03 40字の品名10行でも、行と合計欄は途中で切れない', async () => {
    const stored = withLines(await sampleData(), 10, 'あ'.repeat(40));
    const page = await openPage('/jobs/j1/invoice', { stored });
    expect((await pdfPagesOf(page)).count).toBeLessThanOrEqual(2);
    await page.emulateMedia({ media: 'print' });
    const breaks = await page
      .locator('.sheet tr')
      .evaluateAll((rows) => rows.map((row) => getComputedStyle(row).breakInside));
    expect(new Set(breaks)).toEqual(new Set(['avoid']));
    // 見出しの組だけが、2ページ目以降にも繰り返される。制作サンプルの表示もこの中に置く。
    const repeated = page.locator('.sheet thead');
    expect(await repeated.evaluate((head) => getComputedStyle(head).display)).toBe(
      'table-header-group',
    );
    expect(await repeated.innerText()).toContain('制作サンプル・架空の会社です');
    expect(await page.locator('main .btn').filter({ visible: true }).count()).toBe(0);
    expect(await page.locator('.nav').isVisible()).toBe(false);
  });
});

test.each(['delivery', 'invoice'])(
  'U03 %s の合計欄と断りは表の最後の行にあり、最後の明細と一緒に送られる',
  async (kind) => {
    const page = await openPage(`/jobs/j1/${kind}`);
    await page.emulateMedia({ media: 'print' });
    const sheet = page.locator('.sheet');
    expect(await sheet.locator('tfoot').count()).toBe(0);
    expect(await sheet.locator('table').evaluate((table) => table.nextSibling)).toBeNull();
    const last = sheet.locator('tbody tr').last();
    expect(await last.innerText()).toMatch(/合計[^]*この様式は見本です/);
    const lastItem = sheet.locator('.item').last();
    expect(await lastItem.evaluate((row) => getComputedStyle(row).breakAfter)).toBe('avoid');
  },
);

test.each(['delivery', 'invoice'])(
  'U13 スマホの幅の %s も、表として読め、表の並びで印刷される',
  async (kind) => {
    const page = await openPage(`/jobs/j1/${kind}`, { width: 360 });
    const table = page.getByRole('table');
    expect(await table.getByRole('columnheader').allInnerTexts()).toEqual(
      expect.arrayContaining(['品名', '数量', '単価', '金額']),
    );
    const firstRow = table.getByRole('row').filter({ hasText: 'エアコン清掃（壁掛け）' });
    expect(await firstRow.getByRole('cell').count()).toBe(4);

    await page.emulateMedia({ media: 'print' });
    const tops = await firstRow
      .getByRole('cell')
      .evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
  },
);

test('X01 タグや記号を入れても、どの画面でも文字のまま出る', async () => {
  const data = await sampleData();
  for (const text of DANGEROUS_TEXTS) {
    for (const customer of data.customers) customer.name = text;
    for (const job of data.jobs) {
      job.title = text;
      for (const line of job.lines) line.name = text;
      if (job.completion) job.completion.billTo.name = text;
    }
    const page = await openPage('/home', { stored: JSON.stringify(data) });
    const alerts: string[] = [];
    page.on('dialog', async (dialog) => {
      alerts.push(dialog.message());
      await dialog.dismiss();
    });
    for (const path of ['/home', '/customers', '/jobs', '/jobs/j1', '/jobs/j1/invoice']) {
      await page.goto(urlOf(path));
      await expect.poll(() => page.locator('main').textContent()).toContain(text);
      expect(await page.locator('main img, main script').count()).toBe(0);
    }
    expect(alerts).toEqual([]);
  }
});

test('X03 絞り込み中でも、全案件を16列の CSV に書き出す', async () => {
  const data = await sampleData();
  DANGEROUS_TEXTS.forEach((text, index) => {
    data.jobs[index]!.title = text;
  });
  const page = await openPage('/jobs?status=done', { stored: JSON.stringify(data) });
  await page.getByRole('link', { name: 'データ' }).click();
  const downloading = page.waitForEvent('download');
  await press(page, 'CSVを書き出す');
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('制作サンプル_案件一覧_2027-01-15.csv');

  const text = await readFile(await download.path(), 'utf8');
  expect(text.startsWith('\uFEFF"案件番号"')).toBe(true);
  expect(text.endsWith('\r\n')).toBe(true);
  expect(text.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  const rows = text
    .slice(1)
    .trimEnd()
    .split('\r\n')
    .map((row) => [...row.matchAll(/"((?:[^"]|"")*)"/g)].map(([, cell]) => cell!));
  expect(rows).toHaveLength(16);
  expect(rows.every((row) => row.length === 16)).toBe(true);
  expect(rows[3]![2]).toBe("'=1+1");
  expect(rows[8]![2]).toBe('a""b,c');

  await page.getByRole('link', { name: '案件', exact: true }).click();
  const shownTotals = await page.locator('.row .num').allInnerTexts();
  const csvTotals = rows.slice(1).map((row) => `${Number(row[6]).toLocaleString('en-US')}円`);
  const amounts = shownTotals.filter((shown) => shown.endsWith('円'));
  expect(amounts).toEqual(csvTotals.reverse());
});

test('X07 U01 サブフォルダに置いて、どの URL を直接開いても同じ画面が出る', async () => {
  for (const width of [360, 768, 1280]) {
    const first = await openPage('/', { width });
    for (const path of ALL_PATHS) {
      const page = await openPage(path, { width, context: first.context() });
      const heading = await page.locator('h1').innerText();
      expect(heading).not.toBe('ページが見つかりません');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} 幅${width}`).toBeLessThanOrEqual(0);
      await page.reload();
      expect(await page.locator('h1').innerText()).toBe(heading);
      await page.close();
    }
  }
});

test('X08 開けない URL には、理由と戻る所を出す', async () => {
  for (const path of ['/unknown', '/jobs/%', '/jobs/j999', '/customers/c999', '/jobs/j999/invoice']) {
    const page = await openPage(path);
    expect(await page.locator('h1').innerText()).toBe('ページが見つかりません');
    await page.locator('main').getByRole('link', { name: 'ホームへ' }).click();
    await expect.poll(() => pathOf(page)).toBe('/home');
  }
  const page = await openPage('/jobs/j5/invoice');
  expect(await page.locator('main').innerText()).toContain('まだ請求書は作られていません');
  await page.getByRole('link', { name: '案件に戻る' }).click();
  await expect.poll(() => pathOf(page)).toBe('/jobs/j5');
});

test('U06 画面の移動と「本文へ移動」で、見出しへフォーカスが移る', async () => {
  const page = await openPage('/home');
  const headingIsFocused = () =>
    page.evaluate(() => document.activeElement === document.querySelector('h1'));
  expect(await headingIsFocused()).toBe(false);

  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  expect(await headingIsFocused()).toBe(true);
  expect(pathOf(page)).toBe('/home');

  await page.getByRole('link', { name: '取引先', exact: true }).click();
  await expect.poll(headingIsFocused).toBe(true);
  expect(await page.title()).toBe('取引先｜見積から請求まで｜制作サンプル');
});

test.each([360, 999, 1000])('U12 幅 %ipx のホームの早見', async (width) => {
  const page = await openPage('/home', { width });
  const glance = page.getByRole('list', { name: '今やること' });
  if (width >= 1000) {
    expect(await glance.isVisible()).toBe(false);
    return;
  }
  const counts = await glance.locator('.num').allInnerTexts();
  expect(counts.map((count) => count.replace(/\s/g, ''))).toEqual(['2件', '3件', '2件', '2件']);
  expect(await glance.innerText()).toContain('期限切れ1');
  for (const [label, target] of [
    ['今日の作業', 'today-work'],
    ['返事待ち', 'awaiting-reply'],
    ['未請求', 'not-invoiced'],
    ['入金待ち', 'awaiting-payment'],
  ] as const) {
    await glance.getByRole('button', { name: label }).click();
    expect(await focusedText(page)).toBe(target);
    expect(pathOf(page)).toBe('/home');
  }
});

test('U05 窓を閉じると、開いたボタンへフォーカスが戻る', async () => {
  const page = await openPage('/jobs/j13');
  const opener = page.getByRole('button', { name: '予定を決める' });
  await opener.focus();
  await page.keyboard.press('Enter');
  await page.locator('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });
  expect(await opener.evaluate((button) => button === document.activeElement)).toBe(true);
});

test('U08 動きを減らす設定では、動きが止まる', async () => {
  const page = await openPage('/jobs/j13');
  await press(page, '予定を決める');
  const moving = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('*')].filter((element) => {
          const { animationName, transitionDuration } = getComputedStyle(element);
          return animationName !== 'none' || parseFloat(transitionDuration) > 0;
        }).length,
    );
  expect(await moving()).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await moving()).toBe(0);
});

describe('X10 公開の決めごと', () => {
  test('X10 書き出した HTML に、CSP と noindex がある', async () => {
    const page = await openPage('/');
    const contentOf = (selector: string) => page.locator(selector).getAttribute('content');
    expect(await contentOf('meta[name=robots]')).toContain('noindex');
    expect(await contentOf('meta[http-equiv=Content-Security-Policy]')).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
        "connect-src 'none'; base-uri 'none'; form-action 'none'",
    );
  });

  test('X10 共有したときの表示に、公開先の URL と架空のデモだという説明がある', async () => {
    const page = await openPage('/');
    const contentOf = (property: string) =>
      page.locator(`meta[property="${property}"]`).getAttribute('content');
    const publicUrl = 'https://hikarubrass.github.io/estimate-to-invoice-demo/';
    expect(await page.locator('link[rel=canonical]').getAttribute('href')).toBe(publicUrl);
    expect(await contentOf('og:url')).toBe(publicUrl);
    expect(await contentOf('og:title')).toContain('制作サンプル');
    expect(await contentOf('og:description')).toContain('すべて架空です');
    expect(await contentOf('og:image')).toBe(`${publicUrl}og.png`);

    const image = await readFile(new URL('../dist/og.png', import.meta.url));
    const size = [image.readUInt32BE(16), image.readUInt32BE(20)];
    expect(size).toEqual([1200, 630]);
    expect([await contentOf('og:image:width'), await contentOf('og:image:height')]).toEqual(
      size.map(String),
    );
  });

  test('X10 外への通信と、HTML に書いたスクリプトを止める', async () => {
    const page = await openPage('/');
    const stopped = await page.evaluate(async () => {
      const directives: string[] = [];
      document.addEventListener('securitypolicyviolation', (event) =>
        directives.push(event.effectiveDirective),
      );
      await fetch('https://example.invalid/').catch(() => undefined);
      const script = document.createElement('script');
      script.textContent = 'document.title = "動いた"';
      document.body.append(script);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return directives;
    });
    expect(stopped).toEqual(['connect-src', 'script-src-elem']);
    expect(await page.title()).not.toBe('動いた');
    ignoreProblems();
  });

  test('X10 どの画面にも、制作サンプルの表示がある', async () => {
    const page = await openPage('/');
    for (const path of [...ALL_PATHS, '/unknown']) {
      await page.goto(urlOf(path));
      const band = page.locator('.band');
      expect(await band.isVisible()).toBe(true);
      expect(await band.innerText()).toContain('制作サンプル・架空の会社です');
    }
  });

  test('X10 入口と、入力・データの画面で、実在の情報を入れないように案内する', async () => {
    const text = '実在の人や会社の情報は入れないでください';
    const entry = await openPage('/');
    expect(await entry.locator('main').innerText()).toContain(text);
    for (const path of ['/customers/new', '/customers/c1', '/data']) {
      const page = await openPage(path);
      expect(await noticesOf(page)).toContain(
        `${text}。入力はこのブラウザの中だけに保存されます。`,
      );
    }
  });
});

describe('X07 無い URL を開いたとき', () => {
  test.each(['no-such-page', 'deep/no/such/page.html'])(
    'X07 X10 %s で、崩れない案内が出て、デモの入口に戻れる',
    async (missing) => {
      const page = await openPage('/', { width: 360 });
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      const response = await page.goto(urlOf('/').replace('#/', missing));
      expect(response!.status()).toBe(404);
      expect(await page.locator('h1').innerText()).toBe('ページが見つかりません');
      expect(await page.locator('.band').innerText()).toBe('制作サンプル・架空の会社です');
      expect(await page.locator('meta[name=robots]').getAttribute('content')).toBe('noindex');
      // CSP が style を止めると、帯の色がつかない。
      expect(
        await page.locator('.band').evaluate((band) => getComputedStyle(band).backgroundColor),
      ).toBe('rgb(31, 74, 64)');
      // 出てよいのは、404 で返ったという知らせだけ。
      expect(errors.filter((text) => !text.includes('status of 404'))).toEqual([]);
      ignoreProblems();

      await page.getByRole('link', { name: 'デモの入口へ' }).click();
      await page.getByRole('link', { name: 'デモを試す' }).waitFor();
      expect(page.url().replace(/#.*$/, '')).toBe(urlOf('').replace('#', ''));
    },
  );
});

describe('U14 文字だけを大きくする', () => {
  async function openWithFontSize(path: string, percent: number) {
    const page = await openPage(path, { width: 360 });
    await page.evaluate((size) => {
      document.documentElement.style.fontSize = `${size}%`;
    }, percent);
    return page;
  }
  const overflowOf = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

  test.each([
    [100, 4],
    [150, 2],
    [175, 2],
    [200, 2],
  ])('U14 文字が%iパーセントのとき、ホームの早見は%i列になり、はみ出さない', async (percent, columns) => {
    const page = await openWithFontSize('/home', percent);
    const boxes = await page.locator('.peek button').evaluateAll((buttons) =>
      buttons.map((button) => ({
        top: Math.round(button.getBoundingClientRect().top),
        isOverflowing: button.scrollWidth > button.clientWidth,
      })),
    );
    expect(boxes.filter(({ top }) => top === boxes[0]!.top)).toHaveLength(columns);
    expect(boxes.some(({ isOverflowing }) => isOverflowing)).toBe(false);
    expect(await overflowOf(page)).toBe(0);
  });

  test('U14 150% で、どの画面もはみ出さない', async () => {
    for (const path of ALL_PATHS) {
      const page = await openWithFontSize(path, 150);
      expect(await overflowOf(page), path).toBe(0);
      const cut = await page
        .locator('.stamps .l, .stamps .s')
        .evaluateAll((labels) => labels.filter((label) => label.scrollWidth > label.clientWidth));
      expect(cut, path).toHaveLength(0);
    }
  });
});

describe('U14 文字だけを大きくした入力欄', () => {
  const enlarge = (page: Page, percent: number) =>
    page.evaluate((size) => {
      document.documentElement.style.fontSize = `${size}%`;
    }, percent);

  test.each([
    [100, 1],
    [130, 2],
    [150, 2],
  ])('U14 文字が%iパーセントのとき、予定の窓の時間は%i段に並び、はみ出さない', async (percent, rows) => {
    const page = await openPage('/jobs/j13', { width: 360 });
    await enlarge(page, percent);
    await press(page, '予定を決める');
    const boxes = await page.locator('dialog .span input').evaluateAll((inputs) =>
      inputs.map((input) => {
        const { top, right } = input.getBoundingClientRect();
        return {
          top,
          isOutside: right > input.closest('form')!.getBoundingClientRect().right + 0.5,
          isCut: input.scrollWidth > input.clientWidth,
        };
      }),
    );
    expect(new Set(boxes.map(({ top }) => top)).size).toBe(rows);
    expect(boxes.some(({ isOutside, isCut }) => isOutside || isCut)).toBe(false);
  });

  test.each([100, 150])('U14 文字が%iパーセントでも、選ぶ前の言葉が切れない', async (percent) => {
    /** 選ぶ欄の言葉の幅を、同じ書体で測って、欄の中の幅と比べる。 */
    const shownIn = (page: Page, label: string | RegExp) =>
      page.getByLabel(label).evaluate((element) => {
        const select = element as HTMLSelectElement;
        const style = getComputedStyle(select);
        const pen = document.createElement('canvas').getContext('2d')!;
        pen.font = style.font;
        const text = select.selectedOptions[0]!.text;
        const room =
          select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return { text, fits: pen.measureText(text).width <= room };
      });
    const form = await openPage('/jobs/new', { width: 360 });
    await enlarge(form, percent);
    expect(await shownIn(form, /^取引先\s*必須/)).toEqual({ text: '取引先を選ぶ', fits: true });
    const detail = await openPage('/jobs/j13', { width: 360 });
    await enlarge(detail, percent);
    await press(detail, '予定を決める');
    expect(await shownIn(detail, '担当者')).toEqual({ text: '担当者を選ぶ', fits: true });
  });
});

test('U01 上限の金額でも、「次にすること」からはみ出さない', async () => {
  const data = await sampleData();
  data.jobs[4]!.lines = Array.from({ length: 20 }, (_, index) => ({
    id: `l${index + 1}`,
    name: '点検',
    quantity: 999,
    unitPrice: 9_999_999,
  }));
  const page = await openPage('/jobs/j5', { width: 360, stored: JSON.stringify(data) });
  const amount = page.locator('.next-do .big');
  expect(await amount.innerText()).toBe('219,779,978,022円');
  expect(await amount.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
});

test('U15 取引先の欄は、広い画面でも640pxまで', async () => {
  for (const path of ['/customers/new', '/customers/c1']) {
    const wide = await openPage(path);
    const narrow = await openPage(path, { width: 360 });
    for (const label of ['名前', '敬称', '担当者', '電話', '住所', 'メモ']) {
      expect(Math.round((await wide.getByLabel(label).boundingBox())!.width)).toBe(640);
      const { x, width } = (await narrow.getByLabel(label).boundingBox())!;
      expect(x + width).toBeLessThanOrEqual(360);
    }
  }
});
