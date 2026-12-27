import { useEffect, useState, type ReactNode } from 'react';
import { formatDate } from '../../domain/date';
import { acceptOrder, findJob, markSent } from '../../domain/jobs';
import { lineAmount, totalsOf } from '../../domain/money';
import { deliveryNo } from '../../domain/numbering';
import { overdueText } from '../../domain/overview';
import {
  STATUS_LABELS,
  lockedReasonOf,
  nextActionOf,
  statusOf,
  type NextAction,
} from '../../domain/status';
import type { AppData, FieldError, IsoDate, Job, Result } from '../../domain/types';
import { useApp } from '../context';
import { focusProblem, messageFor } from '../parts/Field';
import { Icon } from '../parts/Icon';
import { OverdueTag } from '../parts/JobRow';
import { Stamps } from '../parts/Marks';
import { Note } from '../parts/Note';
import { PageHead } from '../parts/Page';
import { Slip } from '../parts/Slip';
import { TotalList, Yen, amountClassOf } from '../parts/Yen';
import {
  CompletionDialog,
  DeleteDialog,
  InvoiceDialog,
  PaymentDialog,
  ScheduleDialog,
  UndoDialog,
} from './JobDialogs';
import { NotFoundPage } from './NotFoundPage';
import { scheduleText, undoOf, type Undo } from './undo';

const ACTION_LABELS: Record<NextAction, string> = {
  markSent: 'お客様に見積を伝えた',
  order: '受注にする',
  schedule: '予定を決める',
  complete: '作業済みにする',
  invoice: '請求書を作る',
  pay: '入金済みにする',
};
const EDIT_SCHEDULE = '予定を直す';
const DELETE = 'この案件を消す';

type OpenDialog =
  | { kind: 'schedule' | 'complete' | 'invoice' | 'pay' | 'delete'; label: string; job: Job }
  | { kind: 'undo'; undo: Undo; job: Job };

function hintOf(action: NextAction, job: Job, today: IsoDate): ReactNode {
  switch (action) {
    case 'markSent':
      return 'このデモでは見積書の印刷は省いています';
    case 'order':
      return 'お客様の返事を待っています';
    case 'schedule':
      return '作業の日と担当者を決めましょう';
    case 'complete':
      return scheduleText(job, today);
    case 'invoice':
      return 'まだ請求していません';
    case 'pay': {
      const overdue = overdueText(job, today);
      return (
        <>
          支払期限は{formatDate(job.invoice!.dueOn, today)}です
          {overdue && (
            <>
              <br />
              <OverdueTag text={overdue} />
            </>
          )}
        </>
      );
    }
  }
}

export function JobDetailPage({ jobId }: { jobId: string }) {
  const { snapshot } = useApp();
  const job = findJob(snapshot.data, jobId);
  return job ? <JobDetail job={job} /> : <NotFoundPage />;
}

function JobDetail({ job }: { job: Job }) {
  const { store, router, snapshot, pressGuard, announceSaved, showFlash } = useApp();
  const { data, today } = snapshot;
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [justAdvanced, setJustAdvanced] = useState(false);
  const [operationCount, setOperationCount] = useState(0);

  const customer = data.customers.find((other) => other.id === job.customerId);
  const billTo = job.completion?.billTo ?? customer;
  const isBillToOutdated =
    billTo?.name !== customer?.name || billTo?.honorific !== customer?.honorific;
  const action = nextActionOf(job);
  const undo = undoOf(job, today);
  const totals = totalsOf(job);

  // 押したボタンが消えると、フォーカスが行き場をなくす。見出しに戻して続けられるようにする。
  useEffect(() => {
    if (operationCount > 0 && document.activeElement === document.body) {
      document.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    }
  }, [operationCount]);

  const finish = (isAdvance: boolean) => {
    if (isAdvance) pressGuard.hold();
    setDialog(null);
    setErrors([]);
    setJustAdvanced(isAdvance);
    setOperationCount((count) => count + 1);
    const changed = findJob(store.getSnapshot().data, job.id);
    if (changed) announceSaved(`${STATUS_LABELS[statusOf(changed)]}。変更を保存しました`);
  };

  const advance = (operation: (data: AppData, jobId: string, today: IsoDate) => Result<AppData>) => {
    const result = store.apply((latest, now) => operation(latest, job.id, now));
    if (result.kind === 'done') {
      finish(true);
      return;
    }
    const found = result.kind === 'refused' ? result.errors : [];
    setErrors(found);
    focusProblem(found);
  };

  const start = (next: NextAction) => {
    if (pressGuard.isHeld) return;
    if (next === 'markSent') advance(markSent);
    else if (next === 'order') advance(acceptOrder);
    else setDialog({ kind: next, label: ACTION_LABELS[next], job });
  };

  // 段が進むと「受注にする」の場所に「見積中に戻す」が出る。2度押しで窓を開かない。
  const open = (next: OpenDialog) => {
    if (!pressGuard.isHeld) setDialog(next);
  };

  const error = messageFor(errors, 'form');
  return (
    <>
      <PageHead
        title={job.title}
        documentTitle={`${job.no} ${job.title}`}
        back={{ href: '#/jobs', label: '案件' }}
        lead={
          <>
            <span className="num">{job.no}</span>　{billTo?.name}{' '}
            <span className="nb">{billTo?.honorific}</span>
          </>
        }
        notices={error && <Note kind="bad">{error}</Note>}
      />
      <Stamps job={job} today={today} justAdvanced={justAdvanced} />
      <div className="detail">
        <div>
          {action ? (
            <section className="next-do">
              <h2>次にすること</h2>
              <p className={`big ${amountClassOf(totals.total) ?? ''}`.trim()}>
                <Yen amount={totals.total} />
              </p>
              <p>{hintOf(action, job, today)}</p>
              <button type="button" className="btn main wide" onClick={() => start(action)}>
                {ACTION_LABELS[action]}
              </button>
              <LatestDocumentLink job={job} />
            </section>
          ) : (
            <section className="next-do fin" aria-label="次にすること">
              <Icon name="check" size={28} />
              <p>入金まで完了しました</p>
              <LatestDocumentLink job={job} />
            </section>
          )}
          <Slip title="金額">
            <div className="pad">
              <ul className="read">
                {job.lines.map((line) => (
                  <li key={line.id}>
                    <span>{line.name}</span>
                    <span className="q">
                      <span className="num">{line.quantity}</span> ×{' '}
                      <Yen amount={line.unitPrice} />
                    </span>
                    <span className="a">
                      <Yen amount={lineAmount(line)} />
                    </span>
                  </li>
                ))}
              </ul>
              <TotalList totals={totals} />
            </div>
          </Slip>
        </div>
        <div>
          <Slip title="予定">
            <div className="pad">
              <p>{scheduleText(job, today) ?? 'まだ決まっていません'}</p>
            </div>
          </Slip>
          <Slip title="書類">
            <div className="pad">
              <DocumentLink
                name="納品書"
                no={job.completion && deliveryNo(job.no)}
                href={`#/jobs/${job.id}/delivery`}
              />
              <DocumentLink
                name="請求書"
                no={job.invoice && job.invoice.no}
                href={`#/jobs/${job.id}/invoice`}
              />
              {customer && isBillToOutdated && (
                <p className="sub">
                  書類の宛名は、作業済みにしたときの名前です（いまの取引先名: {customer.name}{' '}
                  {customer.honorific}）
                </p>
              )}
            </div>
          </Slip>
          <Slip title="ほかの操作">
            <OtherActions
              job={job}
              undo={undo}
              onOrder={() => start('order')}
              onOpen={open}
            />
          </Slip>
        </div>
      </div>
      {dialog && (
        <JobDialog
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDone={() => {
            if (dialog.kind !== 'delete') {
              finish(['complete', 'invoice', 'pay'].includes(dialog.kind));
              return;
            }
            showFlash(`${job.no}「${job.title}」を消しました`, '/jobs');
            router.navigate('/jobs', { replace: true });
          }}
        />
      )}
    </>
  );
}

/** 作ったばかりの書類を、画面を送らずに開けるようにする。 */
function LatestDocumentLink({ job }: { job: Job }) {
  if (!job.completion) return null;
  const [name, kind] = job.invoice ? ['請求書', 'invoice'] : ['納品書', 'delivery'];
  return (
    <a className="btn wide" href={`#/jobs/${job.id}/${kind}`}>
      {name}を見る
    </a>
  );
}

function DocumentLink({ name, no, href }: { name: string; no: string | null; href: string }) {
  return (
    <div className="pair">
      {no ? (
        <>
          <span>
            {name}　<span className="sub num">{no}</span>
          </span>
          <a className="btn" href={href}>
            {name}を見る
          </a>
        </>
      ) : (
        <>
          <span>{name}</span>
          <span className="sub">まだ{name}は作られていません</span>
        </>
      )}
    </div>
  );
}

function OtherActions({
  job,
  undo,
  onOrder,
  onOpen,
}: {
  job: Job;
  undo: Undo | null;
  onOrder: () => void;
  onOpen: (dialog: OpenDialog) => void;
}) {
  const lockedReason = lockedReasonOf(job);
  const undoButton = undo && (
    <button
      type="button"
      key={undo.label}
      className="btn"
      onClick={() => onOpen({ kind: 'undo', undo, job })}
    >
      {undo.label}
    </button>
  );
  if (lockedReason) {
    return (
      <div className="pad">
        <p className="lock">
          <Icon name="lock" />
          {lockedReason}
        </p>
        <div className="acts">{undoButton}</div>
      </div>
    );
  }
  return (
    <div className="pad acts">
      {job.schedule && (
        <button
          type="button"
          className="btn"
          onClick={() => onOpen({ kind: 'schedule', label: EDIT_SCHEDULE, job })}
        >
          {EDIT_SCHEDULE}
        </button>
      )}
      <a className="btn" href={`#/jobs/${job.id}/edit`}>
        見積を直す
      </a>
      {nextActionOf(job) === 'markSent' && (
        <button type="button" className="btn" onClick={onOrder}>
          {ACTION_LABELS.order}
        </button>
      )}
      {undoButton}
      <button
        type="button"
        className="btn warn"
        onClick={() => onOpen({ kind: 'delete', label: DELETE, job })}
      >
        {DELETE}
      </button>
    </div>
  );
}

function JobDialog({
  dialog,
  onClose,
  onDone,
}: {
  dialog: OpenDialog;
  onClose: () => void;
  onDone: () => void;
}) {
  const handlers = { job: dialog.job, onClose, onDone };
  switch (dialog.kind) {
    case 'schedule':
      return <ScheduleDialog {...handlers} label={dialog.label} />;
    case 'complete':
      return <CompletionDialog {...handlers} label={dialog.label} />;
    case 'invoice':
      return <InvoiceDialog {...handlers} label={dialog.label} />;
    case 'pay':
      return <PaymentDialog {...handlers} label={dialog.label} />;
    case 'delete':
      return <DeleteDialog {...handlers} label={dialog.label} />;
    case 'undo':
      return <UndoDialog {...handlers} undo={dialog.undo} />;
  }
}
