import type { ReactNode } from 'react';
import { Yen } from './Yen';

interface SlipProps {
  title: string;
  count?: number;
  total?: number;
  className?: string;
  /** ほかの所からフォーカスを移すための目印 */
  headingId?: string;
  children: ReactNode;
}

/** 伝票に見立てた枠。見出しのマスの右に、件数と合計を出す。 */
export function Slip({ title, count, total, className, headingId, children }: SlipProps) {
  return (
    <section className={className ? `slip ${className}` : 'slip'}>
      <div className="cap">
        <h2 id={headingId} tabIndex={headingId ? -1 : undefined}>
          {title}
        </h2>
        {count !== undefined && (
          <p>
            <span className="num">{count}件</span>
            {total !== undefined && (
              <span className="sum">
                <Yen amount={total} />
              </span>
            )}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}
