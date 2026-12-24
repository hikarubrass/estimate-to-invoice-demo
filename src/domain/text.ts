const LINE_BREAKS_AND_TABS = /\r\n|[\n\r\t\v\f\u0085\u2028\u2029]/g;
const OTHER_CONTROLS = /\p{Cc}/gu;
// 文字の向きを変える記号。名前や件名を、別の文字に見せかけることができる。
const DIRECTION_MARKS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const HAS_VISIBLE_CHARACTER = /[^\s\p{Cf}]/u;

export function cleanSingleLine(raw: string): string {
  return raw
    .replace(LINE_BREAKS_AND_TABS, ' ')
    .replace(OTHER_CONTROLS, '')
    .replace(DIRECTION_MARKS, '')
    .trim();
}

export function cleanMultiLine(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(LINE_BREAKS_AND_TABS, ' '))
    .join('\n')
    .replace(OTHER_CONTROLS, (character) => (character === '\n' ? character : ''))
    .replace(DIRECTION_MARKS, '')
    .trim();
}

export function isBlank(text: string): boolean {
  return !HAS_VISIBLE_CHARACTER.test(text);
}

// Firefox 125 より前には Intl.Segmenter がない。
const segmenter = typeof Intl.Segmenter === 'undefined' ? null : new Intl.Segmenter('ja');

/** 見た目の1文字を1と数える。絵文字や濁点の組み合わせを、2文字以上に数えない。 */
export function countCharacters(text: string): number {
  return segmenter ? [...segmenter.segment(text)].length : [...text].length;
}

export function isLongerThan(text: string, max: number): boolean {
  // 見た目の文字数が length を超えることはない。ほとんどの文字は、数えずに済む。
  return text.length > max && countCharacters(text) > max;
}

/** 全角と半角・大文字と小文字・前後の空白の違いをなくす。 */
export function normalizeForSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase().trim();
}
