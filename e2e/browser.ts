import { chromium, type Browser, type BrowserContext, type CDPSession, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import type { AppData } from '../src/domain/types';
import { startServer } from './server';

export const STORAGE_KEY = 'estimate-to-invoice-demo';
export const TODAY = '2027-01-15';

let server: Awaited<ReturnType<typeof startServer>>;
let browser: Browser;
let contexts: BrowserContext[] = [];
let problems: string[] = [];

// 入っている Edge を使い、なければ Chrome を使う。ブラウザはダウンロードしない。
async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'msedge' });
  } catch {
    return chromium.launch({ channel: 'chrome' });
  }
}

beforeAll(async () => {
  server = await startServer();
  browser = await launch();
});

afterAll(async () => {
  await browser?.close();
  await server?.stop();
});

/** どのテストでも、エラー・CSP の違反・外への通信がないことを一緒に確かめる。 */
afterEach(async () => {
  await Promise.all(contexts.map((context) => context.close()));
  const found = problems;
  contexts = [];
  problems = [];
  expect(found).toEqual([]);
});

/** わざと起こしたエラーを、確かめの対象から外す。 */
export function ignoreProblems(): void {
  problems = [];
}

interface OpenOptions {
  width?: number;
  today?: string;
  /** 同じブラウザの別のタブとして開く。 */
  context?: BrowserContext;
  /** 最初に入れておく保存データ */
  stored?: string;
}

export function urlOf(path: string): string {
  return `${server.url}#${path}`;
}

export async function openPage(path: string, options: OpenOptions = {}): Promise<Page> {
  const { width = 1280, today = TODAY, stored } = options;
  let { context } = options;
  if (!context) {
    context = await browser.newContext({
      viewport: { width, height: width < 720 ? 740 : 800 },
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      storageState: {
        cookies: [],
        origins:
          stored === undefined
            ? []
            : [
                {
                  origin: new URL(server.url).origin,
                  localStorage: [{ name: STORAGE_KEY, value: stored }],
                },
              ],
      },
    });
    contexts.push(context);
  }
  context.setDefaultTimeout(5_000);
  const page = await context.newPage();
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(server.url) && !/^(data|blob):/.test(url)) problems.push(`通信: ${url}`);
  });
  page.on('pageerror', (error) => problems.push(`例外: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  await setToday(page, today);
  await page.goto(urlOf(path));
  await page.locator('h1').waitFor();
  return page;
}

export async function setToday(page: Page, today: string): Promise<void> {
  await page.clock.setFixedTime(new Date(`${today}T10:00:00+09:00`));
}

const sessions = new WeakMap<Page, CDPSession>();

/** ブラウザの設定で文字の大きさを変える。em の `@media` も、実際の設定と同じように切り替わる。 */
export async function setTextSize(page: Page, percent: number): Promise<void> {
  // つなぎを切ると文字の大きさが元に戻るので、画面ごとに1本をつないだままにする。
  const session = sessions.get(page) ?? (await page.context().newCDPSession(page));
  sessions.set(page, session);
  await session.send('Page.setFontSizes', { fontSizes: { standard: (16 * percent) / 100 } });
}

export async function readStored(page: Page): Promise<AppData> {
  const text = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return JSON.parse(text!) as AppData;
}

/** 窓が開いていれば窓の中の、なければ見えているボタンを押す（保存ボタンは幅によって場所が違う）。 */
export async function press(page: Page, name: string): Promise<void> {
  const dialogIsOpen = (await page.locator('dialog[open]').count()) > 0;
  const scope = dialogIsOpen ? page.locator('dialog[open]') : page.locator('body');
  if (dialogIsOpen) await page.waitForTimeout(600);
  await scope.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();
}

/** 進めるボタンと窓の主ボタンは、直前の操作から約0.5秒は受けない。受けるようになってから押す。 */
export async function pressNext(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(600);
  await press(page, name);
}

export function pathOf(page: Page): string {
  return new URL(page.url()).hash.slice(1);
}

export function focusedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    return element?.getAttribute('aria-label') ?? element?.id ?? '';
  });
}

/** 読み上げだけに知らせる欄 */
export function announcementOf(page: Page): Promise<string> {
  return page.locator('p[role=status]').innerText();
}

/** 知らせの全体が、画面を送らずに見えるか。帯や下のナビに隠れていないことも見る。 */
export async function isNoticeInView(page: Page): Promise<boolean> {
  return page
    .locator('.notices .note')
    .first()
    .evaluate((note) => {
      const { top, bottom, left } = note.getBoundingClientRect();
      return [top + 1, bottom - 1].every((y) =>
        note.contains(document.elementFromPoint(left + 10, y)),
      );
    });
}

/** 保存しようとすると失敗するようにする。 */
export async function blockSaving(page: Page) {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('いっぱいです', 'QuotaExceededError');
    };
    Object.assign(window, { restoreSaving: () => (Storage.prototype.setItem = original) });
  });
}

export async function noticesOf(page: Page): Promise<string> {
  return page.locator('.notices').innerText();
}
