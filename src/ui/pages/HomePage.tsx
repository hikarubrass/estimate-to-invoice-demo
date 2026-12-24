import { useState } from 'react';
import { formatDate, formatDateWithWeekday } from '../../domain/date';
import { overdueText, overviewOf, type JobGroup } from '../../domain/overview';
import type { Job } from '../../domain/types';
import { useApp } from '../context';
import { Icon } from '../parts/Icon';
import { JobRow, WorkRow } from '../parts/JobRow';
import { Note } from '../parts/Note';
import { PageHead } from '../parts/Page';
import { RESET_LABEL, ResetDialog } from '../parts/ResetDialog';
import { Slip } from '../parts/Slip';

const WORK = 'today-work';
const REPLY = 'awaiting-reply';
const NOT_INVOICED = 'not-invoiced';
const PAYMENT = 'awaiting-payment';

function Glance({
  label,
  count,
  target,
  todo,
  overdue = 0,
}: {
  label: string;
  count: number;
  target: string;
  todo?: boolean;
  overdue?: number;
}) {
  // URL の `#` は画面の切り替えに使うので、リンクではなくボタンで動かす。
  const showSlip = () => {
    const heading = document.getElementById(target);
    heading?.scrollIntoView();
    heading?.focus({ preventScroll: true });
  };
  return (
    <li className={todo ? 'todo' : undefined}>
      <button type="button" onClick={showSlip}>
        <span>{label}</span>
        <span className="num">
          {count}
          <small>件</small>
        </span>
        {overdue > 0 && <em>期限切れ{overdue}</em>}
      </button>
    </li>
  );
}

function GroupSlip({
  title,
  id,
  group,
  empty,
  className,
  dateText,
  showMarks,
}: {
  title: string;
  id: string;
  group: JobGroup;
  empty: string;
  className?: string;
  dateText: (job: Job) => string;
  showMarks?: boolean;
}) {
  const { snapshot } = useApp();
  return (
    <Slip
      title={title}
      headingId={id}
      count={group.jobs.length}
      total={group.total}
      className={className}
    >
      {group.jobs.length === 0 ? (
        <p className="none">{empty}</p>
      ) : (
        <ul>
          {group.jobs.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              today={snapshot.today}
              dateText={dateText(job)}
              showMarks={showMarks}
            />
          ))}
        </ul>
      )}
    </Slip>
  );
}

export function HomePage() {
  const { snapshot } = useApp();
  const { data, today } = snapshot;
  const [isResetting, setIsResetting] = useState(false);
  const { todaysWork, awaitingReply, notInvoiced, awaitingPayment } = overviewOf(data, today);
  const hasTodo = notInvoiced.jobs.length > 0;
  const overdueCount = awaitingPayment.jobs.filter((job) => overdueText(job, today)).length;
  const dateOf = (label: string, date: string | null | undefined) =>
    date ? `${label} ${formatDate(date, today)}` : '';

  return (
    <>
      <PageHead
        title="ホーム"
        lead={formatDateWithWeekday(today, today)}
        action={
          <a className="btn main" href="#/jobs/new">
            <Icon name="plus" />
            見積を作る
          </a>
        }
        notices={
          data.touched &&
          data.baseDate !== today && (
            <Note>
              見本の日付は{formatDate(data.baseDate, today)}のものです。［{RESET_LABEL}
              ］で今日に合わせられます
              <button type="button" onClick={() => setIsResetting(true)}>
                {RESET_LABEL}
              </button>
            </Note>
          )
        }
      />
      <ul className="peek" aria-label="今やること">
        <Glance label="今日の作業" count={todaysWork.length} target={WORK} />
        <Glance label="返事待ち" count={awaitingReply.jobs.length} target={REPLY} />
        <Glance
          label="未請求"
          count={notInvoiced.jobs.length}
          target={NOT_INVOICED}
          todo={hasTodo}
        />
        <Glance
          label="入金待ち"
          count={awaitingPayment.jobs.length}
          target={PAYMENT}
          overdue={overdueCount}
        />
      </ul>
      <div className="home">
        <div>
          <Slip title="今日の作業" headingId={WORK} count={todaysWork.length}>
            {todaysWork.length === 0 ? (
              <p className="none">今日の作業はありません</p>
            ) : (
              <ul>
                {todaysWork.map((job) => (
                  <WorkRow key={job.id} job={job} />
                ))}
              </ul>
            )}
          </Slip>
          <GroupSlip
            title="返事待ちの見積"
            id={REPLY}
            group={awaitingReply}
            empty="返事待ちの見積はありません"
            dateText={(job) => dateOf('提示', job.sentOn)}
          />
        </div>
        <div>
          <GroupSlip
            title="まだ請求していない案件"
            id={NOT_INVOICED}
            group={notInvoiced}
            empty="請求もれはありません"
            className={hasTodo ? 'todo' : undefined}
            dateText={(job) => dateOf('作業完了', job.completion?.on)}
            showMarks
          />
          <GroupSlip
            title="入金待ち"
            id={PAYMENT}
            group={awaitingPayment}
            empty="入金待ちはありません"
            dateText={(job) => dateOf('支払期限', job.invoice?.dueOn)}
            showMarks
          />
        </div>
      </div>
      {isResetting && <ResetDialog onClose={() => setIsResetting(false)} />}
    </>
  );
}
