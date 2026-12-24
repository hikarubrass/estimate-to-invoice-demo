import type { EstimateLine, Job } from './types';

export type PricedLine = Pick<EstimateLine, 'quantity' | 'unitPrice'>;

export interface Totals {
  subtotal: number;
  tax: number;
  total: number;
}

export function lineAmount(line: PricedLine): number {
  return line.quantity * line.unitPrice;
}

/** 消費税の1円未満は、明細ごとではなく、小計に対して1回だけ切り捨てる。 */
export function calculateTotals(lines: readonly PricedLine[], taxRatePercent: number): Totals {
  const subtotal = lines.reduce((sum, line) => sum + lineAmount(line), 0);
  const tax = Math.floor((subtotal * taxRatePercent) / 100);
  return { subtotal, tax, total: subtotal + tax };
}

export function totalsOf(job: Pick<Job, 'lines' | 'taxRatePercent'>): Totals {
  return calculateTotals(job.lines, job.taxRatePercent);
}

export function formatYen(amount: number): string {
  return `${amount.toLocaleString('ja-JP')}円`;
}
