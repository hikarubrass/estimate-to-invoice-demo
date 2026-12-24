import { STATUSES, STATUS_LABELS, statusOf } from '../../domain/status';
import type { IsoDate, Job } from '../../domain/types';
import { Icon } from './Icon';

/** 一覧で使う、5つの小さな印。色が見えなくても、空いたマスと文字で分かる。 */
export function Marks({ job }: { job: Job }) {
  const status = statusOf(job);
  const current = STATUSES.indexOf(status);
  const waitingFor = status === 'done' || status === 'invoiced' ? current + 1 : -1;

  const styleOf = (index: number) => {
    if (index <= current) return 'on';
    if (index !== waitingFor) return undefined;
    return status === 'done' ? 'wait todo' : 'wait';
  };
  return (
    <span className="marks">
      <i aria-hidden="true">
        {STATUSES.map((name, index) => (
          <b key={name} className={styleOf(index)}>
            {STATUS_LABELS[name][0]}
          </b>
        ))}
      </i>
      {STATUS_LABELS[status]}
    </span>
  );
}

function StampDate({ date }: { date: IsoDate }) {
  const [, month, day] = date.split('-').map(Number);
  return (
    <>
      <span>{month}月</span>
      <span>{day}日</span>
    </>
  );
}

interface StampsProps {
  job: Job;
  today: IsoDate;
  /** 進めたばかりのとき、いまの印を押す動きを付ける。 */
  justAdvanced: boolean;
}

/** 案件の詳細で使う、日付印を押す欄 */
export function Stamps({ job, today, justAdvanced }: StampsProps) {
  const current = STATUSES.indexOf(statusOf(job));
  const isUnsent = current === 0 && !job.sentOn;
  const nextIndex = isUnsent ? 0 : current + 1;
  const dates = [
    job.sentOn,
    job.orderedOn,
    job.completion?.on,
    job.invoice?.issuedOn,
    job.paidOn,
  ];

  return (
    <ol className="stamps" aria-label="案件の状態">
      {STATUSES.map((name, index) => {
        const isCurrent = index === current;
        const isNext = index === nextIndex;
        const isDone = index <= current && !isNext;
        const date = isDone ? dates[index] : null;
        const classNames = [
          isNext ? 'next' : isDone ? 'done' : 'rest',
          isCurrent && 'now',
          isCurrent && justAdvanced && 'just',
        ];
        return (
          <li
            key={name}
            className={classNames.filter(Boolean).join(' ')}
            aria-current={isCurrent ? 'step' : undefined}
          >
            <span className="l">{STATUS_LABELS[name]}</span>
            <span className="s num">
              {date ? <StampDate date={date} /> : isDone && <Icon name="check" size={22} />}
            </span>
            {date && date.slice(0, 4) !== today.slice(0, 4) && (
              <span className="yr">{Number(date.slice(0, 4))}年</span>
            )}
            <span className="n">
              {isCurrent ? (isUnsent ? '未提示' : 'いま') : isNext ? '次' : ''}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
