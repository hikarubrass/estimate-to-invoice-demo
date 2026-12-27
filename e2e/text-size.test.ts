import type { Page } from 'playwright-core';
import { describe, expect, test } from 'vitest';
import { openPage, setTextSize } from './browser';

const WIDTHS = [320, 390, 430, 768, 1280];
const PERCENTS = [100, 125, 150, 200];
const COMBINATIONS = WIDTHS.flatMap((width) => PERCENTS.map((percent) => ({ width, percent })));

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
});
