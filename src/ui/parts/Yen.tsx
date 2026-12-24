import { formatYen, type Totals } from '../../domain/money';

export function Yen({ amount }: { amount: number }) {
  return <span className="num">{formatYen(amount)}</span>;
}

/** 100億円以上は、せまい画面に収まるように1段小さくする。 */
export function isLongAmount(amount: number): boolean {
  return amount >= 10_000_000_000;
}

export function TotalList({
  totals,
  subtotalLabel = '小計',
}: {
  totals: Totals;
  subtotalLabel?: string;
}) {
  return (
    <dl className={isLongAmount(totals.total) ? 'total long' : 'total'}>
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
