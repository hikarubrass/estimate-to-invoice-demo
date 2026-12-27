import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import type { AppData } from '../src/domain/types';
import { openPage, readStored, setTextSize } from './browser';

const WIDTHS = [320, 390, 430, 768, 1280];
const PERCENTS = [100, 125, 150, 200];
const COMBINATIONS = WIDTHS.flatMap((width) => PERCENTS.map((percent) => ({ width, percent })));

const FORM_PATHS = ['/jobs/new', '/jobs/j15/edit'];
const SHEET_PATHS = ['/jobs/j1/delivery', '/jobs/j1/invoice'];
const PATHS = [
  '/',
  '/home',
  '/customers',
  '/customers/new',
  '/customers/c1',
  '/jobs',
  '/jobs/j1',
  '/jobs/j2',
  '/jobs/j5',
  '/jobs/j8',
  '/jobs/j13',
  '/jobs/j15',
  '/jobs/j15/invoice',
  '/schedule',
  '/data',
  '/unknown',
  ...FORM_PATHS,
  ...SHEET_PATHS,
];
/** 明細1行の合計を変えた見本。どの案件も同じ金額になる。 */
async function dataWith(unitPrice: number, quantity: number, lines = 1): Promise<string> {
  const page = await openPage('/home');
  const data: AppData = { ...(await readStored(page)), touched: true };
  for (const job of data.jobs) {
    job.lines = Array.from({ length: lines }, (_, index) => ({
      id: `l${index + 1}`,
      name: 'エアコン清掃（天井型）',
      quantity,
      unitPrice,
    }));
  }
  return JSON.stringify(data);
}
const AMOUNTS: [label: string, unitPrice: number, quantity: number, lines?: number][] = [
  ['合計990,000円', 900_000, 1],
  ['合計1,088,999,891円', 9_999_999, 99],
  ['合計219,779,978,022円', 9_999_999, 999, 20],
];

/** 幅と文字の大きさの全部の組み合わせで測り、見つけたものを並べて返す。 */
async function findAt<Args>(
  page: Page,
  measure: (args: Args) => string[],
  args: Args,
  combinations = COMBINATIONS,
): Promise<string[]> {
  const found: string[] = [];
  for (const { width, percent } of combinations) {
    await page.setViewportSize({ width, height: width < 720 ? 740 : 800 });
    await setTextSize(page, percent);
    const results = await page.evaluate(measure as (args: unknown) => string[], args);
    found.push(...results.map((result) => `幅${width}・${percent}%: ${result}`));
  }
  return found;
}

/** 画面・窓・枠からはみ出したもの */
function outsiders(): string[] {
  const found: string[] = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) found.push(`画面が${root.scrollWidth - root.clientWidth}px`);
  const dialog = document.querySelector('dialog[open]');
  if (dialog && dialog.scrollWidth > dialog.clientWidth) found.push('窓');
  const range = document.createRange();
  const texts = document.createTreeWalker(dialog ?? document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode;
    const parent = text.parentElement!;
    if (!text.textContent!.trim() || parent.closest('.vh, .skip, select, textarea, .copies')) continue;
    const name = parent.closest('.line label, .line .amt > span');
    if (name && getComputedStyle(name).clipPath !== 'none') continue;
    range.selectNodeContents(text);
    const { right, left, width } = range.getBoundingClientRect();
    if (!width) continue;
    const frame = parent.closest(
      '.btn, .link, td, th, .due, .next-do, .stamps li, .sheet, .slip, .note, .sum-bar, ' +
        '.nav a, .weeks > *, .peek li, dialog, main',
    );
    const box = (frame ?? root).getBoundingClientRect();
    if (right > Math.min(box.right, root.clientWidth) + 0.5 || left < box.left - 0.5) {
      found.push(`「${text.textContent!.trim()}」`);
    }
  }
  return found;
}

/** 1文字ずつ縦に並んだもの */
function stacked(): string[] {
  const found: string[] = [];
  const range = document.createRange();
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode;
    const parent = node.parentElement!;
    const text = node.textContent!.trim();
    if (text.length < 2 || parent.closest('.vh')) continue;
    const name = parent.closest('.line label, .line .amt > span');
    if (name && getComputedStyle(name).clipPath !== 'none') continue;
    range.selectNodeContents(node);
    const tops = [...range.getClientRects()].filter(({ width }) => width).map(({ top }) => top);
    if (new Set(tops).size >= text.length) found.push(`「${text}」`);
  }
  return found;
}

describe('U14 U01 文字の大きさと画面の幅', () => {
  test('U14 単価・数量の欄の数字が切れない', async () => {
    const page = await openPage('/jobs/new', { width: 320 });
    const cut = () =>
      [...document.querySelectorAll<HTMLInputElement>('.line input.r')].flatMap((input) =>
        input.scrollWidth > input.clientWidth
          ? [`${input.value}が${input.scrollWidth - input.clientWidth}px`]
          : [],
      );
    const found: string[] = [];
    for (const price of ['12,000', '900,000', '9,999,999']) {
      await page.getByLabel(/の\s*単価/).fill(price);
      await page.getByLabel(/の\s*数量/).fill('999');
      found.push(...(await findAt(page, cut, null)));
    }
    expect(found.join('\n')).toBe('');
  });

  test('U14 明細の欄は、Tab の順に、左から右・上から下へ並ぶ', async () => {
    const page = await openPage('/jobs/j15/edit', { width: 320 });
    const backward = () => {
      const boxes = [...document.querySelectorAll('.line')].flatMap((line) =>
        [...line.querySelectorAll('input, button')].map((part) => part.getBoundingClientRect()),
      );
      return boxes.flatMap((box, index) => {
        const last = boxes[index - 1];
        if (!last || box.top >= last.bottom || box.left >= last.right) return [];
        return [`${index + 1}つ目`];
      });
    };
    expect((await findAt(page, backward, null)).join('\n')).toBe('');
  });

  test.each(AMOUNTS)('U14 %sのとき、保存ボタンが画面の中にあり、帯が内容を隠さない', async (_, ...amount) => {
    const stored = await dataWith(...amount);
    const page = await openPage('/jobs/j15/edit', { width: 320, stored });
    await page.getByLabel(/^件名/).fill('件名');
    const hidden = () => {
      const button = [...document.querySelectorAll<HTMLElement>('[type=submit]')].find(
        (candidate) => candidate.offsetWidth,
      )!;
      const box = button.getBoundingClientRect();
      const found: string[] = [];
      const isInside = box.left >= 0 && box.right <= document.documentElement.clientWidth;
      const inSide = button.closest('.side');
      if (!isInside) found.push('保存ボタンが画面の外');
      if (button.scrollWidth > button.clientWidth) found.push('保存ボタンの文字');
      if (inSide) return found;

      if (!button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))) {
        found.push('保存ボタンが隠れる');
      }
      const top = document.querySelector('.sum-bar')!.getBoundingClientRect().top;
      window.scrollTo(0, 0);
      const fields = 'main input, main select, main textarea, main .form button';
      for (const part of document.querySelectorAll<HTMLElement>(fields)) {
        if (!part.offsetWidth || part.matches(':disabled')) continue;
        part.focus();
        const over = Math.round(part.getBoundingClientRect().bottom - top);
        if (over > 0) found.push(`${part.id || part.textContent}が${over}px隠れる`);
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      const last = Math.round(document.querySelector('.form')!.getBoundingClientRect().bottom - top);
      if (last > 0) found.push(`最後の内容が${last}px隠れる`);
      return found;
    };
    expect((await findAt(page, hidden, null)).join('\n')).toBe('');
  });

  test('U14 U01 見本のデータで、どの画面もはみ出さない', async () => {
    const found: string[] = [];
    for (const path of PATHS) {
      const page = await openPage(path, { width: 320 });
      found.push(...(await findAt(page, outsiders, null)).map((text) => `${path} ${text}`));
      await page.close();
    }
    expect(found.join('\n')).toBe('');
  });

  test.each(AMOUNTS)('U14 U01 %sのとき、どの画面もはみ出さない', async (_, ...amount) => {
    const stored = await dataWith(...amount);
    const found: string[] = [];
    for (const path of ['/home', '/jobs', '/jobs/j5', '/jobs/j15', ...FORM_PATHS, ...SHEET_PATHS]) {
      const page = await openPage(path, { width: 320, stored });
      found.push(...(await findAt(page, outsiders, null)).map((text) => `${path} ${text}`));
      await page.close();
    }
    expect(found.join('\n')).toBe('');
  });

  test('U14 番号・日付・小計などが、1文字ずつ縦に並ばない', async () => {
    const found: string[] = [];
    for (const path of PATHS) {
      const page = await openPage(path, { width: 320 });
      found.push(...(await findAt(page, stacked, null)).map((text) => `${path} ${text}`));
      await page.close();
    }
    expect(found.join('\n')).toBe('');
  });

  test('U14 進み具合の丸から、日付が出ない', async () => {
    const found: string[] = [];
    const outside = () =>
      [...document.querySelectorAll('.stamps .s')].flatMap((stamp) => {
        const circle = stamp.getBoundingClientRect();
        const range = document.createRange();
        return [...stamp.querySelectorAll('span')].flatMap((part) => {
          range.selectNodeContents(part);
          const text = range.getBoundingClientRect();
          // 文字の上下には、書体が持つ空きがある。見える高さは文字の大きさの8割ほど。
          const height = parseFloat(getComputedStyle(part).fontSize) * 0.8;
          const middle = Math.abs(text.top + text.height / 2 - circle.top - circle.height / 2);
          const reach = Math.hypot(text.width / 2, middle + height / 2);
          return reach > circle.width / 2 ? [`${part.textContent}`] : [];
        });
      });
    for (const path of ['/jobs/j1', '/jobs/j5']) {
      const page = await openPage(path, { width: 320 });
      found.push(...(await findAt(page, outside, null)));
    }
    expect(found.join('\n')).toBe('');
  });

  test('U14 文字の設定を大きくして、前より小さくなる文字がなく、200%では下限以上', async () => {
    const large = await dataWith(9_999_999, 99);
    const targets: [path: string, selector: string, floor: number, stored?: string][] = [
      ['/jobs/j5', '.next-do .big', 1],
      ['/jobs/j5', '.next-do .big', 0.7, large],
      ['/jobs/j15/edit', '.sum-bar .num', 0.8125],
      ['/jobs/j15/edit', '.phone-total dd.g', 0.8125],
      ['/jobs/j15/edit', '.phone-total dd', 0.7],
      ['/jobs/j15/edit', '.line .amt .num', 0.7],
      ['/jobs/j5', '.read .a', 0.7],
      ['/home', '.cap .sum', 0.7],
      ['/home', '.row .y', 0.7],
      ['/jobs/j1/invoice', '.due .num', 0.7],
      ['/jobs/j1/invoice', '.item td', 0.7],
    ];
    const sizeOf = (selector: string) =>
      parseFloat(getComputedStyle(document.querySelector(selector)!).fontSize);
    for (const [path, selector, floor, stored] of targets) {
      const page = await openPage(path, { width: 320, stored });
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: 740 });
        let last = 0;
        for (const percent of PERCENTS) {
          await setTextSize(page, percent);
          const size = await page.evaluate(sizeOf, selector);
          expect(size, `${selector} 幅${width}・${percent}%`).toBeGreaterThanOrEqual(last);
          last = size;
        }
        expect(last, `${selector} 幅${width}`).toBeGreaterThanOrEqual(floor * 32 - 0.01);
      }
      await page.close();
    }
  });

  test('U14 合計が、小計より小さく見えない', async () => {
    const smaller = () =>
      [...document.querySelectorAll('.total')].flatMap((list) => {
        const [subtotal, tax, total] = [...list.querySelectorAll('dd')].map((amount) =>
          parseFloat(getComputedStyle(amount).fontSize),
        );
        return total! < Math.max(subtotal!, tax!) ? [`${total}px`] : [];
      });
    const page = await openPage('/jobs/j15/edit', { width: 320 });
    expect((await findAt(page, smaller, null)).join('\n')).toBe('');
  });
});
