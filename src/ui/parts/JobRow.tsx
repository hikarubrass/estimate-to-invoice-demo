import { staffName } from '../../domain/constants';
import { formatTimeRange } from '../../domain/date';
import { totalsOf } from '../../domain/money';
import { overdueText } from '../../domain/overview';
import type { ScheduledJob } from '../../domain/schedule';
import { statusOf } from '../../domain/status';
import type { AppData, IsoDate, Job } from '../../domain/types';
import { useApp } from '../context';
import { Icon } from './Icon';
import { Marks } from './Marks';
import { Yen } from './Yen';

export function customerNameOf(data: AppData, job: Job): string {
  return data.customers.find((customer) => customer.id === job.customerId)?.name ?? '';
}

export function OverdueTag({ text }: { text: string }) {
  return (
    <span className="late-tag">
      <Icon name="warn" size={18} />
      {text}
    </span>
  );
}

interface JobRowProps {
  job: Job;
  today: IsoDate;
  /** 「提示 12月12日」のような、その枠で大事な日付 */
  dateText?: string;
  showNo?: boolean;
  showMarks?: boolean;
}

/** 案件1件の行。行の全体が、詳細へのリンクになる。 */
export function JobRow({ job, today, dateText, showNo, showMarks }: JobRowProps) {
  const { snapshot } = useApp();
  const overdue = overdueText(job, today);
  const customerName = customerNameOf(snapshot.data, job);
  return (
    <li className={overdue ? 'row late' : 'row'}>
      <a href={`#/jobs/${job.id}`}>
        <span className="h">
          <span className="t">{job.title}</span>
          <span className="y">
            <Yen amount={totalsOf(job).total} />
          </span>
        </span>
        <span className="c">
          {showNo && <span className="num">{job.no}　</span>}
          {customerName}
        </span>
        <span className="m">
          {dateText && <span className="d">{dateText}</span>}
          {overdue && <OverdueTag text={overdue} />}
          {showMarks && <Marks job={job} />}
        </span>
      </a>
    </li>
  );
}

/** 作業の予定の行。時刻と担当者を先に見せる。 */
export function WorkRow({ job }: { job: ScheduledJob }) {
  const { snapshot } = useApp();
  const { start, end, staffId } = job.schedule;
  return (
    <li className="row">
      <a href={`#/jobs/${job.id}`}>
        <span className="when">
          <span className="num">{formatTimeRange(start, end)}</span>
          <span className="who">{staffName(staffId)}</span>
        </span>
        <span className="t">{job.title}</span>
        <span className="c">{customerNameOf(snapshot.data, job)}</span>
        {statusOf(job) !== 'ordered' && (
          <span className="m">
            <Marks job={job} />
          </span>
        )}
      </a>
    </li>
  );
}
