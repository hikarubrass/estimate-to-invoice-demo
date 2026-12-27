import { formatYen, type Totals } from '../../domain/money';

export function Yen({ amount }: { amount: number }) {
  return <span className="num">{formatYen(amount)}</span>;
}

/** 桁の多い金額が、せまい画面に収まるようにする。100億円以上は1段小さくする。 */
export function amountClassOf(amount: number): 'large' | 'large long' | undefined {
  if (amount >= 10_000_000_000) return 'large long';
  return amount >= 1_000_000_000 ? 'large' : undefined;
}

export function TotalList({
  totals,
  subtotalLabel = '小計',
}: {
  totals: Totals;
  subtotalLabel?: string;
}) {
  return (
    <dl className={`total ${amountClassOf(totals.total) ?? ''}`.trim()}>
      <dt>{subtotalLabel}</dt>
      <dd>
        <Yen amount={totals.subtotal} />
      </dd>
      <dt>消費税</dt>
      <dd>
        <Yen amount={totals.tax} />
      </dd>
      <dt className="g">合計</dt>
      <dd className="g">
        <Yen amount={totals.total} />
      </dd>
    </dl>
  );
}
