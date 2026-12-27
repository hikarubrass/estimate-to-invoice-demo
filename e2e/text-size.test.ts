import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import type { AppData } from '../src/domain/types';
import { openPage, readStored, setTextSize } from './browser';

const WIDTHS = [320, 390, 430, 768, 1280];
const PERCENTS = [100, 125, 150, 200];
const COMBINATIONS = WIDTHS.flatMap((width) => PERCENTS.map((percent) => ({ width, percent })));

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
});
