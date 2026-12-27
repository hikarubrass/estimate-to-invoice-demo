import type { ReactNode } from 'react';
import { COMPANY_NAME } from '../../domain/constants';
import { formatLongDate } from '../../domain/date';
import { findJob } from '../../domain/jobs';
import { lineAmount, totalsOf } from '../../domain/money';
import { deliveryNo } from '../../domain/numbering';
import type { BillTo, Job } from '../../domain/types';
import { useApp } from '../context';
import { BackLink, Notices, PageHead, usePageHeading } from '../parts/Page';
import { TotalList, Yen, amountClassOf } from '../parts/Yen';
import { NotFoundPage } from './NotFoundPage';

type DocumentKind = 'delivery' | 'invoice';

const NAMES: Record<DocumentKind, string> = { delivery: '納品書', invoice: '請求書' };
const NOT_SHOWN = '見本のため記載していません';

interface Sheet {
  name: string;
  no: string;
  billTo: BillTo;
  /** 右上に並べる、番号と日付 */
  facts: [label: string, value: string][];
  subtotalLabel: string;
}

function sheetOf(job: Job, kind: DocumentKind): Sheet | null {
  const { completion, invoice } = job;
  if (!completion) return null;
  if (kind === 'delivery') {
    const no = deliveryNo(job.no);
    return {
      name: NAMES.delivery,
      no,
      billTo: completion.billTo,
      facts: [
        ['納品書番号', no],
        ['納品日', formatLongDate(completion.on)],
      ],
      subtotalLabel: '小計',
    };
  }
  if (!invoice) return null;
  return {
    name: NAMES.invoice,
    no: invoice.no,
    billTo: completion.billTo,
    facts: [
      ['請求番号', invoice.no],
      ['請求日', formatLongDate(invoice.issuedOn)],
      ['支払期限', formatLongDate(invoice.dueOn)],
      ['作業日', formatLongDate(completion.on)],
    ],
    subtotalLabel: `${job.taxRatePercent}%対象 小計`,
  };
}

export function DocumentPage({ jobId, kind }: { jobId: string; kind: DocumentKind }) {
  const { snapshot } = useApp();
  const job = findJob(snapshot.data, jobId);
  if (!job) return <NotFoundPage />;
  const sheet = sheetOf(job, kind);
  if (sheet) return <SheetPage job={job} kind={kind} sheet={sheet} />;
  return (
    <>
      <PageHead title={NAMES[kind]} lead={`まだ${NAMES[kind]}は作られていません`} />
      <a className="btn" href={`#/jobs/${job.id}`}>
        案件に戻る
      </a>
    </>
  );
}

function SheetPage({ job, kind, sheet }: { job: Job; kind: DocumentKind; sheet: Sheet }) {
  const { name, no, billTo, facts, subtotalLabel } = sheet;
  // ページ名は、PDF に保存するときの名前の候補になる。
  const heading = usePageHeading(`${name}_${no}_制作サンプル`, { exactTitle: true });
  const totals = totalsOf(job);
  const isInvoice = kind === 'invoice';
  return (
    <>
      <BackLink href={`#/jobs/${job.id}`} label="案件に戻る" />
      <Notices />
      <div className="docpage">
        <div className="doc-tools">
          <button type="button" className="btn main wide" onClick={() => window.print()}>
            印刷・PDFにする
          </button>
          <p>
            印刷の画面で「PDFに保存」を選べます。URLや日付が入るときは「ヘッダーとフッター」を外してください
          </p>
        </div>
        <article className="sheet">
          <h1 ref={heading} tabIndex={-1}>
            {name}
          </h1>
          <div className="parties">
            <div className="to-box">
              <p className="to">
                {billTo.name} <span className="nb">{billTo.honorific}</span>
              </p>
              {billTo.address && <p className="addr">{billTo.address}</p>}
            </div>
            <dl className="meta">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="num">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="from">
              <b>{COMPANY_NAME}</b>
              {isInvoice && `登録番号: ${NOT_SHOWN}`}
            </div>
          </div>
          <p>件名: {job.title}</p>
          <p className={`due ${amountClassOf(totals.total) ?? ''}`.trim()}>
            <span>合計（税込）</span>
            <Yen amount={totals.total} />
          </p>
          <SheetTable job={job}>
            <TotalList totals={totals} subtotalLabel={subtotalLabel} />
            {isInvoice && <p>振込先: {NOT_SHOWN}</p>}
            <p>
              この様式は見本です。法律・税務の要件を満たすことを示すものではありません。
            </p>
          </SheetTable>
        </article>
      </div>
    </>
  );
}

/**
 * 合計欄と断りも、表の最後の1行に入れる。表が次のページに続くと見出しが繰り返されるので、
 * 合計欄だけが送られたページにも「制作サンプル」の表示が出る。
 * せまい画面では CSS で縦に積む。表として読み上げられなくなるのを防ぐため、role を書いておく。
 */
function SheetTable({ job, children }: { job: Job; children: ReactNode }) {
  return (
    <table role="table">
      <thead role="rowgroup">
        <tr className="sample" role="row">
          <th role="columnheader" colSpan={4}>
            制作サンプル・架空の会社です
          </th>
        </tr>
        <tr className="cols" role="row">
          {['品名', '数量', '単価', '金額'].map((label) => (
            <th role="columnheader" key={label}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {job.lines.map((line) => (
          <tr className="item" role="row" key={line.id}>
            <td role="cell">{line.name}</td>
            <td role="cell">{line.quantity}</td>
            <td role="cell">{line.unitPrice.toLocaleString('ja-JP')}</td>
            <td role="cell">{lineAmount(line).toLocaleString('ja-JP')}</td>
          </tr>
        ))}
        <tr className="last" role="row">
          <td role="cell" colSpan={4}>
            {children}
          </td>
        </tr>
      </tbody>
    </table>
  );
}
