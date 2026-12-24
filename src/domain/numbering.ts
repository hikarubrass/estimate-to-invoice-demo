function withPrefix(prefix: string, value: number): string {
  return `${prefix}-${String(value).padStart(4, '0')}`;
}

export function customerIdOf(value: number): string {
  return `c${value}`;
}

export function jobIdOf(value: number): string {
  return `j${value}`;
}

export function jobNo(value: number): string {
  return withPrefix('A', value);
}

export function invoiceNo(value: number): string {
  return withPrefix('S', value);
}

/** 納品書の番号は、案件番号の A を D に変えたもの。 */
export function deliveryNo(no: string): string {
  return no.replace(/^A/, 'D');
}
