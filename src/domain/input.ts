import { isIsoDate } from './date';
import { cleanMultiLine, cleanSingleLine, isBlank, isLongerThan } from './text';
import type { FieldError, IsoDate } from './types';

interface TextRule {
  field: string;
  label: string;
  max: number;
  required?: boolean;
  multiLine?: boolean;
}

export function readText(errors: FieldError[], raw: string, rule: TextRule): string {
  const text = rule.multiLine ? cleanMultiLine(raw) : cleanSingleLine(raw);
  if (rule.required && isBlank(text)) {
    errors.push({ field: rule.field, message: `${rule.label}を入力してください` });
  } else if (isLongerThan(text, rule.max)) {
    errors.push({
      field: rule.field,
      message: `${rule.label}は${rule.max}文字までで入力してください`,
    });
  }
  return text;
}

/** 全角の数字と桁区切りを受け付ける。小数・マイナス・`1e3` などは null。 */
export function parseWholeNumber(raw: string): number | null {
  const text = raw
    .trim()
    .replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replaceAll('，', ',');
  return /^(\d+|\d{1,3}(,\d{3})+)$/.test(text) ? Number(text.replaceAll(',', '')) : null;
}

export interface NumberRule {
  min: number;
  max: number;
  message: string;
}

export function parseWithin(raw: string, { min, max }: NumberRule): number | null {
  const value = parseWholeNumber(raw);
  return value !== null && value >= min && value <= max ? value : null;
}

/** 桁区切りを付ける。読み取れない値と範囲の外の値は、打ったまま返す。 */
export function withSeparators(raw: string, rule: NumberRule): string {
  return parseWithin(raw, rule)?.toLocaleString('ja-JP') ?? raw;
}

export function readWholeNumber(
  errors: FieldError[],
  raw: string,
  field: string,
  rule: NumberRule,
): number {
  const value = parseWithin(raw, rule);
  if (value === null) errors.push({ field, message: rule.message });
  return value ?? rule.min;
}

interface DateRule {
  field: string;
  label: string;
  from: IsoDate;
  to?: IsoDate;
  outOfRange: string;
}

export function readDate(errors: FieldError[], raw: string, rule: DateRule): IsoDate {
  if (!isIsoDate(raw)) {
    errors.push({ field: rule.field, message: `${rule.label}を入力してください` });
  } else if (raw < rule.from || (rule.to !== undefined && raw > rule.to)) {
    errors.push({ field: rule.field, message: rule.outOfRange });
  }
  return raw;
}
